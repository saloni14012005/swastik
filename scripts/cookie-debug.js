'use strict';

/* Dev helper: why does the screenshot helper land on /login?
 *   node scripts/cookie-debug.js
 */

const BASE = 'http://localhost:3000';
const DEBUG = 'http://127.0.0.1:9222';

let nextId = 0;
const pending = new Map();

function attach(ws) {
  return new Promise((resolve, reject) => {
    ws.addEventListener('open', () =>
      resolve({
        send(method, params = {}) {
          const id = ++nextId;
          ws.send(JSON.stringify({ id, method, params }));
          return new Promise((res, rej) => {
            pending.set(id, { res, rej });
            setTimeout(() => {
              if (pending.has(id)) {
                pending.delete(id);
                rej(new Error(`timeout: ${method}`));
              }
            }, 20000);
          });
        },
        close: () => ws.close()
      })
    );
    ws.addEventListener('error', reject);
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
      }
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: process.env.SEED_ADMIN_EMAIL || 'swastik14@gmail.com',
      password: process.env.SEED_ADMIN_PASSWORD || 'Swastik@123'
    })
  });
  console.log('login status:', login.status);
  const raw = login.headers.getSetCookie()[0];
  const header = raw.split(';')[0];
  const encoded = header.slice(header.indexOf('=') + 1);
  console.log('set-cookie header:', header);
  console.log('encoded value    :', encoded);
  console.log('decoded value    :', decodeURIComponent(encoded));

  const targets = await (await fetch(`${DEBUG}/json/list`)).json();
  const target = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const c = await attach(ws);
  await c.send('Network.enable');
  await c.send('Page.enable');

  // 1) server-side check with the exact browser-style (encoded) value
  const head = await fetch(`${BASE}/api/auth/me`, { headers: { Cookie: header } });
  console.log('server /api/auth/me with encoded header:', head.status);

  const head2 = await fetch(`${BASE}/api/auth/me`, {
    headers: { Cookie: `swastik_sid=${decodeURIComponent(encoded)}` }
  });
  console.log('server /api/auth/me with decoded value :', head2.status);

  // 2) set it in the browser exactly as the browser would send it
  const setResult = await c.send('Network.setCookie', {
    url: BASE,
    name: 'swastik_sid',
    value: encoded,
    httpOnly: true,
    path: '/',
    sameSite: 'Lax'
  });
  console.log('Network.setCookie:', JSON.stringify(setResult));

  const { cookies } = await c.send('Network.getCookies', { urls: [BASE] });
  console.log('cookies in browser:', cookies.map((x) => `${x.name}=${String(x.value).slice(0, 24)}…`));

  await c.send('Page.navigate', { url: `${BASE}/api/auth/me` });
  await sleep(2000);
  const { result } = await c.send('Runtime.evaluate', { returnByValue: true, expression: 'document.body.innerText.slice(0, 200)' });
  console.log('browser /api/auth/me body:', result.value);

  await c.send('Page.navigate', { url: `${BASE}/admin/dashboard` });
  await sleep(2500);
  const r2 = await c.send('Runtime.evaluate', { returnByValue: true, expression: 'document.title + " | data-page=" + document.body.dataset.page' });
  console.log('browser /admin/dashboard:', r2.result.value);

  c.close();
})().catch((e) => {
  console.error('DEBUG FAILED:', e.message);
  process.exit(1);
});
