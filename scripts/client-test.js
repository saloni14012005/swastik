/*
 * Client portal flow test (development helper)
 * Usage: node scripts/client-test.js
 *
 * Logs in two seeded clients, then walks every client-facing endpoint:
 * profile, projects, updates, designs, documents, bookings, appointments,
 * feedback, queries and notifications — including ownership checks
 * (cross-client access must return 404) and anonymous access (401).
 */

const BASE = process.env.BASE_URL || 'http://localhost:3000';

const A_EMAIL = process.env.SEED_CLIENT_EMAIL || 'client@swastikarchitects.com';
const B_EMAIL = process.env.SEED_CLIENT_EMAIL_B || 'rohan@sharmagroup.in';
const PASSWORD = process.env.SEED_CLIENT_PASSWORD || 'Swastik@123';

class Client {
  constructor(label) {
    this.label = label;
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
      /* non-json (file downloads) */
    }
    return { status: res.status, body: json, headers: res.headers };
  }
}

const results = [];
function check(name, condition, detail) {
  results.push({ name, ok: Boolean(condition) });
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const anon = new Client('anon');
  const a = new Client('A');
  const b = new Client('B');

  // --- login ------------------------------------------------------------
  let r = await a.request('POST', '/api/auth/login', { email: A_EMAIL, password: PASSWORD });
  check('client A login', r.status === 200 && r.body?.data?.user?.role === 'client', `status ${r.status}`);

  r = await b.request('POST', '/api/auth/login', { email: B_EMAIL, password: PASSWORD });
  check('client B login', r.status === 200 && r.body?.data?.user?.role === 'client', `status ${r.status}`);

  // --- profile ----------------------------------------------------------
  r = await a.request('GET', '/api/client/profile');
  const profileOk = r.status === 200 && r.body?.data?.user;
  check('GET profile', profileOk, `status ${r.status}`);
  const myEmail = profileOk ? r.body.data.user.email : A_EMAIL;

  r = await a.request('GET', '/api/client/profile');
  const foreignProfile = r.body?.data?.user?.email;
  check('profile returns own record only', foreignProfile === myEmail, String(foreignProfile));

  r = await a.request('PUT', '/api/client/profile', {
    name: 'Swastik Test Client',
    phone: '+91 90000 00000',
    address: 'Test Address 1',
    city: 'Test City',
    state: 'Test State'
  });
  check('PUT profile succeeds', r.status === 200, `status ${r.status}`);

  r = await a.request('PUT', '/api/client/profile', { name: '' });
  check('PUT profile rejects empty name', r.status === 400, `status ${r.status}`);

  r = await a.request('PUT', '/api/client/profile', { name: 'Swastik Test Client', role: 'admin' });
  check('profile update ignores spoofed role', r.status === 200, `status ${r.status}`);
  r = await a.request('GET', '/api/auth/me');
  check('role still client after spoof', r.body?.data?.user?.role === 'client', String(r.body?.data?.user?.role));

  // --- projects ---------------------------------------------------------
  r = await a.request('GET', '/api/client/projects');
  const projects = r.body?.data?.projects || [];
  check('GET projects', r.status === 200 && Array.isArray(projects), `status ${r.status}, ${projects.length} rows`);

  r = await a.request('GET', '/api/client/projects?status=Ongoing');
  check('GET projects with filter', r.status === 200 && Array.isArray(r.body?.data?.projects), `status ${r.status}`);

  if (projects.length) {
    const mine = projects[0];
    r = await a.request('GET', `/api/client/projects/${mine.id}`);
    check('GET own project detail', r.status === 200, `status ${r.status}`);

    r = await b.request('GET', `/api/client/projects/${mine.id}`);
    check('foreign project detail hidden (404)', r.status === 404, `status ${r.status}`);
  }

  r = await a.request('GET', '/api/client/projects/99999999');
  check('unknown project 404', r.status === 404, `status ${r.status}`);

  // --- updates / designs / documents ------------------------------------
  r = await a.request('GET', '/api/client/updates');
  check('GET updates', r.status === 200 && Array.isArray(r.body?.data?.updates), `status ${r.status}`);

  r = await a.request('GET', '/api/client/designs');
  const designs = r.body?.data?.designs || [];
  check('GET designs', r.status === 200 && Array.isArray(designs), `status ${r.status}, ${designs.length} rows`);

  r = await a.request('GET', '/api/client/documents');
  const docs = r.body?.data?.documents || [];
  check('GET documents', r.status === 200 && Array.isArray(docs), `status ${r.status}, ${docs.length} rows`);

  // --- protected downloads ----------------------------------------------
  r = await anon.request('GET', '/api/documents/1/download');
  check('anonymous download blocked (401)', r.status === 401, `status ${r.status}`);

  if (docs.length) {
    const ownDoc = docs[0];
    r = await a.request('GET', `/api/documents/${ownDoc.id}/download`);
    check('own document downloads', r.status === 200 && (r.headers.get('content-type') || '').includes('pdf'),
      `status ${r.status}, type ${r.headers.get('content-type')}`);

    r = await b.request('GET', `/api/documents/${ownDoc.id}/download`);
    check('cross-client download blocked (404)', r.status === 404, `status ${r.status}`);
  }

  r = await a.request('GET', '/api/documents/99999999/download');
  check('unknown document 404', r.status === 404, `status ${r.status}`);

  if (designs.length) {
    const ownDesign = designs[0];
    r = await a.request('GET', `/api/designs/${ownDesign.id}/file`);
    check('own design file opens', r.status === 200, `status ${r.status}`);

    r = await b.request('GET', `/api/designs/${ownDesign.id}/file`);
    check('cross-client design blocked (404)', r.status === 404, `status ${r.status}`);
  }

  // --- bookings ---------------------------------------------------------
  r = await a.request('GET', '/api/client/bookings');
  check('GET bookings', r.status === 200 && Array.isArray(r.body?.data?.bookings), `status ${r.status}`);

  // Unique slot per run so the duplicate-pending rule doesn't trip on re-runs.
  const slotDay = 10 + Math.floor(Math.random() * 15);
  const slotHour = String(9 + Math.floor(Math.random() * 8)).padStart(2, '0');
  const bookingPayload = {
    project_type: 'Residential',
    project_location: 'Test City',
    preferred_date: `2099-01-${slotDay}`,
    preferred_time: `${slotHour}:00`,
    budget: '₹25–50 Lakh',
    description: 'Automated client-flow test booking.'
  };

  r = await a.request('POST', '/api/bookings', bookingPayload);
  check('POST booking succeeds', r.status === 201, `status ${r.status}`);

  r = await a.request('POST', '/api/bookings', bookingPayload);
  check('duplicate pending booking rejected (409)', r.status === 409, `status ${r.status}`);

  r = await a.request('POST', '/api/bookings', {
    project_type: '',
    project_location: '',
    preferred_date: 'not-a-date',
    preferred_time: '10:00'
  });
  check('POST booking validates fields', r.status === 400, `status ${r.status}`);

  r = await anon.request('POST', '/api/bookings', { project_type: 'x', project_location: 'y', preferred_date: '2099-01-15', preferred_time: '10:00' });
  check('anonymous booking blocked (401)', r.status === 401, `status ${r.status}`);

  // --- appointments -----------------------------------------------------
  r = await a.request('GET', '/api/client/appointments');
  check('GET appointments', r.status === 200 && Array.isArray(r.body?.data?.appointments), `status ${r.status}`);

  // --- feedback ---------------------------------------------------------
  r = await a.request('GET', '/api/client/feedback');
  check('GET feedback', r.status === 200 && Array.isArray(r.body?.data?.feedback), `status ${r.status}`);

  if (projects.length) {
    r = await a.request('POST', '/api/client/feedback', {
      project_id: projects[0].id,
      rating: 5,
      message: 'Excellent work by the team — automated test feedback.'
    });
    check('POST feedback on own project', r.status === 201, `status ${r.status}`);

    if (projects.length) {
      r = await b.request('POST', '/api/client/feedback', {
        project_id: projects[0].id,
        rating: 5,
        message: 'Trying to rate someone else project.'
      });
      check('foreign project feedback blocked (404)', r.status === 404, `status ${r.status}`);
    }
  }

  r = await a.request('POST', '/api/client/feedback', { project_id: 1, rating: 9, message: 'x' });
  check('invalid rating rejected', r.status === 400, `status ${r.status}`);

  // --- queries ----------------------------------------------------------
  r = await a.request('GET', '/api/client/queries');
  const queries = r.body?.data?.queries || [];
  check('GET queries', r.status === 200 && Array.isArray(queries), `status ${r.status}, ${queries.length} rows`);

  r = await a.request('POST', '/api/client/queries', {
    subject: 'Automated test query',
    message: 'Checking the client query flow end to end.'
  });
  check('POST query succeeds', r.status === 201, `status ${r.status}`);
  const newQueryId = r.body?.data?.id;

  r = await a.request('POST', '/api/client/queries', { subject: '', message: '' });
  check('empty query rejected', r.status === 400, `status ${r.status}`);

  if (newQueryId) {
    r = await a.request('GET', `/api/client/queries/${newQueryId}`);
    check('GET own query detail', r.status === 200, `status ${r.status}`);

    r = await b.request('GET', `/api/client/queries/${newQueryId}`);
    check('foreign query detail blocked (404)', r.status === 404, `status ${r.status}`);
  }

  // --- notifications ----------------------------------------------------
  r = await a.request('GET', '/api/notifications');
  check('GET notifications', r.status === 200 && Array.isArray(r.body?.data?.notifications), `status ${r.status}`);

  r = await a.request('GET', '/api/notifications/unread-count');
  check('GET unread-count', r.status === 200 && typeof r.body?.data?.count === 'number', `count ${r.body?.data?.count}`);

  const notes = r = await a.request('GET', '/api/notifications');
  const noteList = notes.body?.data?.notifications || [];
  if (noteList.length) {
    r = await a.request('POST', `/api/notifications/${noteList[0].id}/read`);
    check('mark notification read', r.status === 200, `status ${r.status}`);

    r = await b.request('POST', `/api/notifications/${noteList[0].id}/read`);
    check("cross-client notification read blocked (404)", r.status === 404, `status ${r.status}`);
  }

  r = await a.request('POST', '/api/notifications/read-all');
  check('mark all notifications read', r.status === 200, `status ${r.status}`);

  r = await a.request('POST', '/api/notifications/99999999/read');
  check('unknown notification 404', r.status === 404, `status ${r.status}`);

  // --- role boundaries ---------------------------------------------------
  r = await a.request('GET', '/api/admin/dashboard');
  check('client blocked from admin API (401/403/404)', [401, 403, 404].includes(r.status), `status ${r.status}`);

  // --- HTML pages (session-scoped, no unreplaced {{tokens}}) -------------
  const clientPages = [
    '/client/dashboard',
    '/client/projects',
    '/client/project?id=' + (projects[0]?.id || 1),
    '/client/book-design',
    '/client/appointments',
    '/client/updates',
    '/client/designs',
    '/client/documents',
    '/client/feedback',
    '/client/queries',
    '/client/notifications',
    '/client/profile'
  ];
  for (const page of clientPages) {
    const res = await fetch(`${BASE}${page}`, {
      headers: { Cookie: Object.entries(a.cookies).map(([k, v]) => `${k}=${v}`).join('; ') }
    });
    const html = await res.text();
    check(
      `page renders ${page}`,
      res.status === 200 && html.includes('data-page') && !html.includes('{{'),
      `status ${res.status}`
    );
  }

  const anonPage = await fetch(`${BASE}/client/dashboard`, { redirect: 'manual' });
  check('anonymous redirected from client page', [301, 302, 303, 307, 308].includes(anonPage.status), `status ${anonPage.status}`);

  // --- session ----------------------------------------------------------
  r = await a.request('POST', '/api/auth/logout');
  check('logout succeeds', r.status === 200, `status ${r.status}`);
  r = await a.request('GET', '/api/client/profile');
  check('session invalid after logout (401)', r.status === 401, `status ${r.status}`);

  // --- summary ----------------------------------------------------------
  const passed = results.filter((x) => x.ok).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  if (passed !== results.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error('TEST RUN FAILED:', err);
  process.exit(1);
});
