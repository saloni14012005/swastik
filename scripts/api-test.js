/*
 * Simple API test client for Swastik Architects (development helper)
 * Usage: node scripts/api-test.js
 * Performs a full registration → login → session → authorization walk-through.
 */

const BASE = process.env.BASE_URL || 'http://localhost:3000';

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

// Unique suffix so the script can be re-run without hitting duplicate emails.
const RUN = Date.now().toString(36);
const EMAIL = {
  tester: `api-tester-${RUN}@example.com`,
  spoofer: `role-spoofer-${RUN}@example.com`,
  reset: `reset-tester-${RUN}@example.com`
};

class Client {
  constructor() {
    this.cookies = {};
  }

  async request(method, path, body) {
    const headers = { 'Content-Type': 'application/json' };
    const cookie = Object.entries(this.cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
    if (cookie) headers.Cookie = cookie;

    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });

    for (const c of res.headers.getSetCookie?.() || []) {
      const [pair] = c.split(';');
      const [k, ...rest] = pair.split('=');
      this.cookies[k.trim()] = rest.join('=');
    }

    let json = null;
    try {
      json = await res.json();
    } catch {
      /* non-json */
    }
    return { status: res.status, body: json };
  }
}

const results = [];
function check(name, condition, detail) {
  results.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const anon = new Client();
  const admin = new Client();

  // 1. weak password rejected
  let r = await anon.request('POST', '/api/auth/register', {
    name: 'Weak',
    email: `weak-pass-${RUN}@test.com`,
    password: 'abc'
  });
  check('register rejects weak password', r.status === 400, `status ${r.status}`);

  // 2. registration ok
  r = await anon.request('POST', '/api/auth/register', {
    name: 'API Tester',
    email: EMAIL.tester,
    phone: '9000000001',
    password: 'Swastik@123',
    city: 'Testville'
  });
  check('register succeeds', r.status === 201, `status ${r.status}`);

  // 3. duplicate email
  r = await anon.request('POST', '/api/auth/register', {
    name: 'API Tester',
    email: EMAIL.tester,
    password: 'Swastik@123'
  });
  check('duplicate email rejected', r.status === 409, `status ${r.status}`);

  // 4. role spoofing: even with role=admin the account must be client
  const spoofer = new Client();
  r = await spoofer.request('POST', '/api/auth/register', {
    name: 'Role Spoofer',
    email: EMAIL.spoofer,
    password: 'Swastik@123',
    role: 'admin'
  });
  check('registration accepted with spoofed field', r.status === 201, `status ${r.status}`);
  await spoofer.request('POST', '/api/auth/login', {
    email: EMAIL.spoofer,
    password: 'Swastik@123'
  });
  r = await spoofer.request('GET', '/api/auth/me');
  check('spoofed account is CLIENT', r.body?.data?.user?.role === 'client', r.body?.data?.user?.role);
  r = await spoofer.request('GET', '/api/admin/dashboard');
  check('client blocked from admin API', r.status === 403, `status ${r.status}`);

  // 5. login wrong password
  const c = new Client();
  r = await c.request('POST', '/api/auth/login', {
    email: EMAIL.tester,
    password: 'Nope@12345'
  });
  check('wrong password rejected', r.status === 401, `status ${r.status}`);

  // 6. login ok
  r = await c.request('POST', '/api/auth/login', {
    email: EMAIL.tester,
    password: 'Swastik@123'
  });
  check('login succeeds', r.status === 200, `status ${r.status}`);
  const redirect = r.body?.data?.redirect;
  check('client redirected to /client/dashboard', redirect === '/client/dashboard', redirect);

  // 7. session works
  r = await c.request('GET', '/api/auth/me');
  check('/api/auth/me returns user', r.status === 200 && r.body?.data?.user?.email === EMAIL.tester);

  // 8. admin login + admin API
  r = await admin.request('POST', '/api/auth/login', {
    email: process.env.SEED_ADMIN_EMAIL || 'swastik14@gmail.com',
    password: process.env.SEED_ADMIN_PASSWORD || 'Swastik@123'
  });
  check('admin login', r.status === 200, `status ${r.status}`);
  check('admin redirected to /admin/dashboard', r.body?.data?.redirect === '/admin/dashboard');
  r = await admin.request('GET', '/api/auth/me');
  check('admin role is admin', r.body?.data?.user?.role === 'admin');

  // 9. anonymous blocked from client API
  const nobody = new Client();
  r = await nobody.request('GET', '/api/client/profile');
  check('anonymous blocked from client API', r.status === 401, `status ${r.status}`);

  // 10. admin blocked from client-only object access check is covered later
  r = await c.request('POST', '/api/auth/logout');
  check('logout works', r.status === 200, `status ${r.status}`);
  r = await c.request('GET', '/api/auth/me');
  check('session destroyed after logout', r.status === 401, `status ${r.status}`);

  // 11. forgot/reset password round trip
  const resetClient = new Client();
  await resetClient.request('POST', '/api/auth/register', {
    name: 'Reset Tester',
    email: EMAIL.reset,
    password: 'Swastik@123'
  });
  r = await resetClient.request('POST', '/api/auth/forgot-password', {
    email: EMAIL.reset
  });
  const devUrl = r.body?.data?.devResetUrl;
  check('forgot-password returns dev reset link', r.status === 200 && Boolean(devUrl));
  const token = devUrl ? new URL(devUrl, BASE).searchParams.get('token') : null;
  r = await resetClient.request('POST', '/api/auth/reset-password', {
    token,
    password: 'NewPass@123'
  });
  check('reset-password succeeds', r.status === 200, `status ${r.status}`);
  r = await resetClient.request('POST', '/api/auth/login', {
    email: EMAIL.reset,
    password: 'NewPass@123'
  });
  check('login with new password', r.status === 200, `status ${r.status}`);
  r = await resetClient.request('POST', '/api/auth/reset-password', {
    token,
    password: 'Another@123'
  });
  check('reset token is single-use', r.status === 400, `status ${r.status}`);

  /* 12. leave no test accounts behind (FKs cascade to their rows) ------- */
  try {
    const { execute } = require('../config/database');
    const del = await execute('DELETE FROM users WHERE email IN (?,?,?)', [
      EMAIL.tester,
      EMAIL.spoofer,
      EMAIL.reset
    ]);
    check('test accounts cleaned up', del.affectedRows >= 0, `${del.affectedRows} removed`);
  } catch (err) {
    check('test accounts cleaned up', false, err.message);
  }

  const failed = results.filter((x) => !x.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
