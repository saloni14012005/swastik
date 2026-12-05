'use strict';
/* Repro for: PUT /api/admin/projects/:id -> 500 (dev helper) */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const BASE = process.env.BASE_URL || 'http://localhost:3010';
const ADMIN = {
  email: process.env.SEED_ADMIN_EMAIL || 'swastik14@gmail.com',
  password: process.env.SEED_ADMIN_PASSWORD || 'Swastik@123'
};

async function login() {
  const r = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ADMIN)
  });
  const cookie = (r.headers.getSetCookie()[0] || '').split(';')[0];
  if (!r.ok) throw new Error(`login ${r.status}`);
  return cookie;
}

(async () => {
  const cookie = await login();

  const create = await fetch(`${BASE}/api/admin/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      client_id: (await (await fetch(`${BASE}/api/admin/clients?limit=1`, { headers: { Cookie: cookie } })).json()).data.items[0].id,
      project_name: 'Repro Project',
      project_type: 'Residential Villa',
      location: 'Repro City'
    })
  });
  const created = await create.json();
  console.log('CREATE', create.status, JSON.stringify(created));
  const id = created?.data?.id;

  const put = await fetch(`${BASE}/api/admin/projects/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ status: 'Design', progress: 25 })
  });
  console.log('PUT   ', put.status, await put.text());

  const del = await fetch(`${BASE}/api/admin/projects/${id}`, {
    method: 'DELETE',
    headers: { Cookie: cookie }
  });
  console.log('DELETE', del.status, await del.text());
})().catch((e) => {
  console.error('REPRO FAILED:', e.message);
  process.exit(1);
});
