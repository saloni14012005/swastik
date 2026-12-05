'use strict';
/* Quick JWT verification: Bearer header works, cookie works, tampered
   token rejected, expired-style garbage rejected. */
const BASE = process.env.BASE_URL || 'http://localhost:3010';

let pass = 0;
let fail = 0;
function check(label, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  ok ? pass++ : fail++;
}

(async () => {
  // 1. login → token from JSON body (no cookie jar)
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.SEED_ADMIN_EMAIL || 'swastik14@gmail.com', password: 'Swastik@123' })
  });
  const lj = await login.json();
  check('login returns JWT in body', login.status === 200 && typeof lj.data?.token === 'string' && lj.data.token.split('.').length === 3, `status ${login.status}`);
  const token = lj.data.token;

  // cookie was set httpOnly
  const setCookie = (login.headers.getSetCookie?.() || [login.headers.get('set-cookie')]).filter(Boolean).join('; ');
  check('login sets swastik_jwt httpOnly cookie', /swastik_jwt=/.test(setCookie) && /HttpOnly/i.test(setCookie), setCookie.split(';')[0]);

  // 2. /api/auth/me with ONLY the Bearer header (no cookie)
  const me = await fetch(`${BASE}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
  const mj = await me.json();
  check('Bearer header authenticates /me', me.status === 200 && mj.data?.user?.role === 'admin', `status ${me.status}`);

  // 3. Bearer on a page-adjacent API (admin route + role check)
  const dash = await fetch(`${BASE}/api/admin/dashboard`, { headers: { Authorization: `Bearer ${token}` } });
  check('Bearer authenticates admin API', dash.status === 200, `status ${dash.status}`);

  // 4. tampered token rejected
  const bad = token.slice(0, -3) + 'abc';
  const tampered = await fetch(`${BASE}/api/auth/me`, { headers: { Authorization: `Bearer ${bad}` } });
  check('tampered token rejected', tampered.status === 401, `status ${tampered.status}`);

  // 5. garbage token rejected
  const garbage = await fetch(`${BASE}/api/auth/me`, { headers: { Authorization: 'Bearer not.a.jwt' } });
  check('garbage token rejected', garbage.status === 401, `status ${garbage.status}`);

  // 6. anonymous still blocked
  const anon = await fetch(`${BASE}/api/auth/me`);
  check('anonymous blocked', anon.status === 401, `status ${anon.status}`);

  // 7. cookie flow still works (login again, reuse cookie)
  const login2 = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.SEED_ADMIN_EMAIL || 'swastik14@gmail.com', password: 'Swastik@123' })
  });
  const cookie = (login2.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  const me2 = await fetch(`${BASE}/api/auth/me`, { headers: { Cookie: cookie } });
  check('cookie flow authenticates /me', me2.status === 200, `status ${me2.status}`);

  // 8. logout clears the cookie
  const out = await fetch(`${BASE}/api/auth/logout`, { method: 'POST', headers: { Cookie: cookie } });
  const clear = (out.headers.getSetCookie?.() || []).join('; ');
  check('logout clears swastik_jwt cookie', out.status === 200 && /swastik_jwt=;/.test(clear), clear.split(';')[0] || 'no set-cookie');

  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
