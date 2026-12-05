'use strict';

/**
 * Screenshot helper (dev only) — drives headless Chrome over the DevTools
 * protocol so the shots are taken from a REAL signed-in session, not a
 * doctored page.
 *
 *   node scripts/screenshot-admin.js [path ...]
 *
 * Requires Chrome started with:
 *   chrome.exe --headless=new --remote-debugging-port=9222 --user-data-dir=<unique>
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const BASE = 'http://localhost:3000';
const DEBUG = 'http://127.0.0.1:9222';
const OUT = path.join(os.tmpdir(), 'sa-shots');

const args = process.argv.slice(2);
const pages = args.length ? args : ['/admin/dashboard', '/admin/clients', '/admin/projects', '/admin/settings'];

/* --------------------------------------------------------------- cdp ----- */
let nextId = 0;
const pending = new Map();

function cdp(ws) {
  return new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve({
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
    }));
    ws.addEventListener('error', reject);
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? rej(new Error(`${msg.error.message}`)) : res(msg.result);
      }
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  /* --- login so we have a live auth cookie ------------------------------- */
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: process.env.SEED_ADMIN_EMAIL || 'swastik14@gmail.com',
      password: process.env.SEED_ADMIN_PASSWORD || 'Swastik@123'
    })
  });
  if (!login.ok) throw new Error(`login failed: ${login.status}`);
  const setCookies = login.headers.getSetCookie(); // every cookie the server issued

  /* --- attach to the running Chrome ------------------------------------- */
  const targets = await (await fetch(`${DEBUG}/json/list`)).json();
  let target = targets.find((t) => t.type === 'page');
  if (!target) {
    target = await (await fetch(`${DEBUG}/json/new?about:blank`, { method: 'PUT' })).json();
  }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const c = await cdp(ws);

  await c.send('Network.enable');
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  // Install EVERY cookie the login response issued. The auth cookie name has
  // changed before (session store → JWT), so never hard-code it, and keep each
  // value byte-for-byte as the server percent-encoded it.
  if (!setCookies.length) throw new Error('login issued no cookie');
  for (const raw of setCookies) {
    const pair = raw.split(';')[0];
    const eq = pair.indexOf('=');
    const set = await c.send('Network.setCookie', {
      url: BASE,
      name: pair.slice(0, eq).trim(),
      value: pair.slice(eq + 1),
      httpOnly: true,
      path: '/',
      sameSite: 'Lax'
    });
    if (!set.success) throw new Error(`could not install cookie ${pair.slice(0, eq)}`);
  }

  const files = [];

  for (const page of pages) {
    await c.send('Page.navigate', { url: `${BASE}${page}` });
    await sleep(2200);

    const { result } = await c.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const side = document.querySelector('.admin-sidebar');
        const sheets = [...document.querySelectorAll('link[rel="stylesheet"]')].map(l => ({
          href: l.getAttribute('href'),
          loaded: !!l.sheet
        }));
        const stat = document.querySelector('.admin-stat .stat-value');
        const table = document.querySelector('.data-table');
        return {
          title: document.title,
          bodyPage: document.body.dataset.page,
          sidebarBg: side ? getComputedStyle(side).backgroundColor : null,
          sidebarWidth: side ? getComputedStyle(side).width : null,
          fontHeading: getComputedStyle(document.querySelector('h1') || document.body).fontFamily,
          headingColor: getComputedStyle(document.querySelector('h1') || document.body).color,
          statValue: stat ? stat.textContent : null,
          tableRows: table ? table.querySelectorAll('tbody tr').length : 0,
          adminCssApplied: side ? getComputedStyle(side).display === 'flex' : false,
          sheets,
          leftovers: document.body.innerText.includes('{{') ? 'UNRESOLVED TOKENS' : 'ok'
        };
      })()`
    });

    const info = result.value || {};
    const badSheets = (info.sheets || []).filter((s) => !s.loaded).map((s) => s.href);

    const shot = await c.send('Page.captureScreenshot', { format: 'png' });
    const safe = page.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
    const file = path.join(OUT, `${safe}.png`);
    fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
    files.push(file);

    console.log(`\n${page}`);
    console.log(`  title          : ${info.title}`);
    console.log(`  data-page      : ${info.bodyPage}`);
    console.log(`  sidebar        : ${info.sidebarBg} / ${info.sidebarWidth} / applied=${info.adminCssApplied}`);
    console.log(`  h1 font        : ${info.fontHeading}`);
    console.log(`  h1 color       : ${info.headingColor}`);
    console.log(`  first stat     : ${info.statValue}`);
    console.log(`  table rows     : ${info.tableRows}`);
    console.log(`  failed sheets  : ${badSheets.length ? badSheets.join(', ') : 'none'}`);
    console.log(`  template tokens: ${info.leftovers}`);
    console.log(`  saved          : ${file}`);
  }

  c.close();
  console.log(`\nOUT_DIR=${OUT}`);
}

main().catch((err) => {
  console.error('SHOT FAILED:', err.message);
  process.exit(1);
});
