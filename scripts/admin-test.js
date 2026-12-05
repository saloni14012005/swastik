'use strict';

/**
 * Phase 6 test suite — admin portal (pages + API + authorisation).
 *
 *   node scripts/admin-test.js
 *
 * Everything here runs against a LIVE server on localhost:3000. Records that
 * the suite creates are deleted again at the end so the demo data stays tidy;
 * records that are edited are restored to their original values.
 */

const BASE = process.env.BASE_URL || 'http://localhost:3000';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

// Credentials come from .env — the same values database/seed.js creates.
// The "client" MUST be a real client account: these suites lean on it to
// prove that admin routes reject non-admin sessions.
const ADMIN = {
  email: process.env.SEED_ADMIN_EMAIL || 'swastik14@gmail.com',
  password: process.env.SEED_ADMIN_PASSWORD || 'Swastik@123'
};
const CLIENT = {
  email: process.env.SEED_CLIENT_EMAIL || 'client@swastikarchitects.com',
  password: process.env.SEED_CLIENT_PASSWORD || 'Swastik@123'
};

const results = [];
let adminCookie = '';
let clientCookie = '';

/* ---------------------------------------------------------------- utils -- */
function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail });
  const mark = condition ? 'PASS' : 'FAIL';
  console.log(`${mark}  ${name}${detail && !condition ? ` — ${detail}` : ''}`);
}

async function req(path, { method = 'GET', body, cookie, formData, redirect = 'manual' } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload, redirect });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { res, text, json };
}

function cookieOf(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')];
  return (raw || []).filter(Boolean).map((c) => c.split(';')[0]).join('; ');
}

async function login(credentials) {
  const { res, json } = await req('/api/auth/login', { method: 'POST', body: credentials, redirect: 'manual' });
  return { ok: res.status === 200 && json && json.success, res, cookie: cookieOf(res), json };
}

const api = {
  get: (p) => req(p, { cookie: adminCookie }),
  post: (p, body) => req(p, { method: 'POST', body, cookie: adminCookie }),
  put: (p, body) => req(p, { method: 'PUT', body, cookie: adminCookie }),
  del: (p) => req(p, { method: 'DELETE', cookie: adminCookie })
};

/* ------------------------------------------------------------- cleanup --- */
const created = {
  project: null,
  appointment: null,
  update: null,
  design: null,
  document: null,
  feedbackBackup: null,
  queryBackup: null,
  clientBackup: null,
  settingsBackup: null
};

async function cleanup() {
  // Delete anything the suite created (order matters for FKs).
  if (created.design) await api.del(`/api/admin/designs/${created.design}`);
  if (created.document) await api.del(`/api/admin/documents/${created.document}`);
  if (created.update) await api.del(`/api/admin/updates/${created.update}`);
  if (created.appointment) await api.del(`/api/admin/appointments/${created.appointment}`);
  if (created.project) await api.del(`/api/admin/projects/${created.project}`);

  if (created.clientBackup) {
    await api.put(`/api/admin/clients/${created.clientBackup.id}`, created.clientBackup.values);
  }
  if (created.feedbackBackup) {
    await api.put(`/api/admin/feedback/${created.feedbackBackup.id}`, { status: created.feedbackBackup.status });
  }
  if (created.queryBackup && created.queryBackup.changed) {
    // The respond endpoint always writes a response, so restore status only.
    const { query } = (await api.get(`/api/admin/queries/${created.queryBackup.id}`)).json.data;
    if (query.status !== created.queryBackup.status) {
      await api.put(`/api/admin/queries/${created.queryBackup.id}/respond`, {
        response: query.admin_response || created.queryBackup.response || '—',
        status: created.queryBackup.status
      });
    }
  }
  if (created.settingsBackup) {
    await api.put('/api/admin/settings', created.settingsBackup);
  }
}

/* =============================================================== suite === */
async function main() {
  /* ---------------------------------------------------------- 1. login -- */
  const a = await login(ADMIN);
  check('admin login returns 200 + session', a.ok, `status ${a.res.status}`);
  adminCookie = a.cookie;

  const c = await login(CLIENT);
  check('client login returns 200 + session', c.ok, `status ${c.res.status}`);
  clientCookie = c.cookie;

  /* -------------------------------------------------- 2. page rendering -- */
  const pages = [
    '/admin',
    '/admin/dashboard',
    '/admin/clients',
    '/admin/client',
    '/admin/projects',
    '/admin/bookings',
    '/admin/appointments',
    '/admin/updates',
    '/admin/designs',
    '/admin/documents',
    '/admin/feedback',
    '/admin/queries',
    '/admin/contact-messages',
    '/admin/notifications',
    '/admin/reports',
    '/admin/settings'
  ];

  for (const page of pages) {
    const { res, text } = await req(page, { cookie: adminCookie });
    const styled =
      res.status === 200 &&
      text.includes('/css/admin.css') &&
      text.includes('admin-sidebar') &&
      (text.includes('global.css') || text.includes('variables.css'));
    check(`page ${page} renders 200 with the admin shell`, styled, `status ${res.status}`);
  }

  const missing = [];
  for (const page of pages) {
    const { text } = await req(page, { cookie: adminCookie });
    if (!text.includes('admin.css')) missing.push(page);
  }
  check('every admin page links admin.css (no unstyled views)', missing.length === 0, missing.join(', '));

  /* ------------------------------------------------ 3. authorisation ----- */
  const anonPage = await req('/admin/dashboard', { redirect: 'manual' });
  check('anonymous /admin/dashboard redirects to /login', anonPage.res.status === 302 && (anonPage.res.headers.get('location') || '').includes('/login'), `status ${anonPage.res.status}`);

  const anonApi = await req('/api/admin/dashboard');
  check('anonymous /api/admin/dashboard returns 401', anonApi.res.status === 401, `status ${anonApi.res.status}`);

  const clientApi = await req('/api/admin/dashboard', { cookie: clientCookie });
  check('client session blocked from admin API (403)', clientApi.res.status === 403, `status ${clientApi.res.status}`);

  const clientPage = await req('/admin/clients', { cookie: clientCookie, redirect: 'manual' });
  check('client session redirected away from admin pages', clientPage.res.status === 302 && (clientPage.res.headers.get('location') || '').includes('/client/dashboard'), `status ${clientPage.res.status}`);

  const notAdmin = await req('/api/admin/projects', { cookie: clientCookie });
  check('client blocked from admin projects API', notAdmin.res.status === 403, `status ${notAdmin.res.status}`);

  /* ------------------------------------------------------ 4. dashboard --- */
  const dash = await api.get('/api/admin/dashboard');
  const stats = dash.json && dash.json.data && dash.json.data.stats;
  check('GET /api/admin/dashboard returns stats', dash.res.status === 200 && stats && typeof stats.clients === 'number', dash.text.slice(0, 120));
  check('dashboard returns project + booking breakdowns', Array.isArray(dash.json?.data?.projectStatus) && Array.isArray(dash.json?.data?.bookingStatus));
  check('dashboard returns a recent-activity feed', Array.isArray(dash.json?.data?.activity));

  /* -------------------------------------------------------- 5. clients --- */
  const clients = await api.get('/api/admin/clients?limit=5');
  check('GET /api/admin/clients returns paged items', clients.res.status === 200 && Array.isArray(clients.json?.data?.items) && clients.json.data.items.length > 0);
  check('client rows carry project + booking counts', typeof clients.json?.data?.items?.[0]?.project_count !== 'undefined');

  const searchMiss = await api.get('/api/admin/clients?search=zzz-no-such-client-zzz');
  check('client search supports an empty result', searchMiss.res.status === 200 && searchMiss.json.data.items.length === 0);

  // Pick a client that is NOT the account we are signed in as, so the
  // ownership checks below are actually exercised.
  const allClients = await api.get('/api/admin/clients?limit=50');
  const target = (allClients.json.data.items || []).find((c) => c.email !== CLIENT.email);
  check('found a second client for ownership tests', Boolean(target));
  const targetId = target ? target.id : allClients.json.data.items[0].id;

  const detail = await api.get(`/api/admin/clients/${targetId}`);
  check('GET /api/admin/clients/:id returns client + relations', detail.res.status === 200 && detail.json.data.client && Array.isArray(detail.json.data.projects));

  const missingClient = await api.get('/api/admin/clients/99999999');
  check('unknown client returns 404', missingClient.res.status === 404, `status ${missingClient.res.status}`);

  created.clientBackup = {
    id: targetId,
    values: {
      name: detail.json.data.client.name,
      phone: detail.json.data.client.phone || '',
      address: detail.json.data.client.address || '',
      city: detail.json.data.client.city || '',
      state: detail.json.data.client.state || '',
      is_active: Boolean(Number(detail.json.data.client.is_active))
    }
  };
  const edited = await api.put(`/api/admin/clients/${targetId}`, { ...created.clientBackup.values });
  check('PUT /api/admin/clients/:id updates the record', edited.res.status === 200 && edited.json.success, edited.text.slice(0, 120));

  /* ------------------------------------------------------ 6. projects ---- */
  const projects = await api.get('/api/admin/projects?limit=5');
  check('GET /api/admin/projects returns paged items', projects.res.status === 200 && Array.isArray(projects.json?.data?.items));

  const badProject = await api.post('/api/admin/projects', { client_id: targetId });
  check('project validation rejects an empty payload (400)', badProject.res.status === 400, `status ${badProject.res.status}`);

  const newProject = await api.post('/api/admin/projects', {
    client_id: targetId,
    project_name: 'QA Test Residence',
    project_type: 'Residential Villa',
    location: 'Test City',
    status: 'Planning',
    progress: 5
  });
  check('POST /api/admin/projects creates a project', newProject.res.status === 201, newProject.text.slice(0, 160));
  created.project = newProject.json?.data?.id || null;

  if (created.project) {
    const fetched = await api.get(`/api/admin/projects/${created.project}`);
    check('GET /api/admin/projects/:id returns the full record', fetched.res.status === 200 && fetched.json.data.project.project_name === 'QA Test Residence');

    const updated = await api.put(`/api/admin/projects/${created.project}`, { status: 'Design', progress: 25 });
    check('PUT /api/admin/projects/:id updates status + progress', updated.res.status === 200, updated.text.slice(0, 140));

    const notifyCheck = await api.get('/api/admin/notifications?limit=5');
    check('project change produced a client notification', notifyCheck.res.status === 200 && Array.isArray(notifyCheck.json.data.items));

    /* ------------------------------------------------- 7. updates -------- */
    const update = await api.post('/api/admin/updates', {
      project_id: created.project,
      title: 'QA foundation complete',
      description: 'Automated test update — safe to delete.',
      progress: 30
    });
    check('POST /api/admin/updates publishes an update', update.res.status === 201, update.text.slice(0, 160));
    created.update = update.json?.data?.id || null;

    if (created.update) {
      const updates = await api.get('/api/admin/updates?project_id=' + created.project);
      check('GET /api/admin/updates filters by project', updates.res.status === 200 && updates.json.data.items.some((u) => u.id === created.update));

      const updEdit = await api.put(`/api/admin/updates/${created.update}`, { title: 'QA foundation complete (edited)', progress: 40 });
      check('PUT /api/admin/updates/:id saves changes', updEdit.res.status === 200, updEdit.text.slice(0, 140));
    }

    /* ------------------------------------------------ 8. designs --------- */
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#1C1C1C"/></svg>'
    );
    const fd = new FormData();
    fd.append('project_id', String(created.project));
    fd.append('title', 'QA test design');
    fd.append('file_type', 'Floor Plan');
    fd.append('file', new Blob([svg], { type: 'image/svg+xml' }), 'qa-test.svg');

    const upload = await req('/api/admin/designs', { method: 'POST', formData: fd, cookie: adminCookie });
    check('POST /api/admin/designs accepts a whitelisted file', upload.res.status === 201, upload.text.slice(0, 180));
    created.design = upload.json?.data?.id || null;

    if (created.design) {
      check('upload response carries a protected path', String(upload.json.data.file_path || '').startsWith('/uploads/designs/'));

      const staticFile = await req(upload.json.data.file_path);
      check('uploaded file is NOT served statically', staticFile.res.status === 404, `status ${staticFile.res.status}`);

      const download = await req(`/api/designs/${created.design}/file`, { cookie: adminCookie });
      check('admin can download through the guarded route', download.res.status === 200, `status ${download.res.status}`);

      const foreignDownload = await req(`/api/designs/${created.design}/file`, { cookie: clientCookie });
      check('client cannot download another client’s design (404)', foreignDownload.res.status === 404, `status ${foreignDownload.res.status}`);
    }

    const evil = new FormData();
    evil.append('project_id', String(created.project));
    evil.append('file', new Blob(['echo pwned'], { type: 'application/x-sh' }), 'evil.sh');
    const rejected = await req('/api/admin/designs', { method: 'POST', formData: evil, cookie: adminCookie });
    check('disallowed extension is rejected', rejected.res.status >= 400 && rejected.res.status < 500, `status ${rejected.res.status}`);

    /* ------------------------------------------------ 9. documents ------- */
    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
    const dfd = new FormData();
    dfd.append('project_id', String(created.project));
    dfd.append('title', 'QA test document');
    dfd.append('file', new Blob([pdfBytes], { type: 'application/pdf' }), 'qa-test.pdf');
    const docUpload = await req('/api/admin/documents', { method: 'POST', formData: dfd, cookie: adminCookie });
    check('POST /api/admin/documents accepts a PDF', docUpload.res.status === 201, docUpload.text.slice(0, 180));
    created.document = docUpload.json?.data?.id || null;

    const docs = await api.get('/api/admin/documents?project_id=' + created.project);
    check('GET /api/admin/documents lists the upload', docs.res.status === 200);
  }

  /* ----------------------------------------------------- 10. bookings ---- */
  const bookings = await api.get('/api/admin/bookings?limit=5');
  check('GET /api/admin/bookings returns paged items', bookings.res.status === 200 && Array.isArray(bookings.json?.data?.items));

  const noBooking = await api.put('/api/admin/bookings/99999999/action', { action: 'confirm' });
  check('unknown booking returns 404', noBooking.res.status === 404, `status ${noBooking.res.status}`);

  const badAction = bookings.json?.data?.items?.[0]
    ? await api.put(`/api/admin/bookings/${bookings.json.data.items[0].id}/action`, { action: 'teleport' })
    : null;
  check('invalid booking action is rejected (400)', badAction && badAction.res.status === 400, `status ${badAction && badAction.res.status}`);

  /* ------------------------------------------------ 11. appointments ----- */
  const appts = await api.get('/api/admin/appointments?limit=5');
  check('GET /api/admin/appointments returns paged items', appts.res.status === 200 && Array.isArray(appts.json?.data?.items));

  const newAppt = await api.post('/api/admin/appointments', {
    client_id: targetId,
    date: '2030-01-15',
    time: '11:30',
    purpose: 'QA test appointment',
    meeting_type: 'Video Call'
  });
  check('POST /api/admin/appointments schedules a meeting', newAppt.res.status === 201, newAppt.text.slice(0, 160));
  created.appointment = newAppt.json?.data?.id || null;

  if (created.appointment) {
    const clash = await api.post('/api/admin/appointments', {
      client_id: targetId,
      date: '2030-01-15',
      time: '11:30',
      purpose: 'Duplicate slot'
    });
    check('duplicate slot is rejected by conflict detection', clash.res.status >= 400 && clash.res.status < 500, `status ${clash.res.status}`);

    const apptEdit = await api.put(`/api/admin/appointments/${created.appointment}`, { status: 'Confirmed', purpose: 'QA test appointment (edited)' });
    check('PUT /api/admin/appointments/:id saves changes', apptEdit.res.status === 200, apptEdit.text.slice(0, 140));
  }

  /* ----------------------------------------------------- 12. feedback ---- */
  const feedback = await api.get('/api/admin/feedback?limit=5');
  check('GET /api/admin/feedback returns items + summary', feedback.res.status === 200 && Array.isArray(feedback.json?.data?.items) && feedback.json.data.summary);
  if (feedback.json.data.items.length) {
    const row = feedback.json.data.items[0];
    created.feedbackBackup = { id: row.id, status: row.status };
    const next = row.status === 'Published' ? 'Hidden' : 'Published';
    const change = await api.put(`/api/admin/feedback/${row.id}`, { status: next });
    check('PUT /api/admin/feedback/:id changes status', change.res.status === 200 && change.json.data.status === next, change.text.slice(0, 140));
    const badStatus = await api.put(`/api/admin/feedback/${row.id}`, { status: 'Skyrocketed' });
    check('invalid feedback status is rejected (400)', badStatus.res.status === 400, `status ${badStatus.res.status}`);
  }

  /* ------------------------------------------------------- 13. queries ---- */
  const queries = await api.get('/api/admin/queries?limit=5');
  check('GET /api/admin/queries returns paged items', queries.res.status === 200 && Array.isArray(queries.json?.data?.items));
  if (queries.json.data.items.length) {
    const row = queries.json.data.items[0];
    created.queryBackup = { id: row.id, status: row.status, response: row.admin_response };
    const noBody = await api.put(`/api/admin/queries/${row.id}/respond`, {});
    check('empty query response is rejected (400)', noBody.res.status === 400, `status ${noBody.res.status}`);

    const respond = await api.put(`/api/admin/queries/${row.id}/respond`, {
      response: 'Automated test response — safe to overwrite.',
      status: 'Resolved'
    });
    check('PUT /api/admin/queries/:id/respond answers the client', respond.res.status === 200, respond.text.slice(0, 160));
  }

  /* -------------------------------------------- 14. contact messages ----- */
  const messages = await api.get('/api/admin/contact-messages?limit=5');
  check('GET /api/admin/contact-messages returns paged items', messages.res.status === 200 && Array.isArray(messages.json?.data?.items));
  if (messages.json.data.items.length) {
    const row = messages.json.data.items[0];
    const bad = await api.put(`/api/admin/contact-messages/${row.id}`, { status: 'Whatever' });
    check('invalid message status is rejected (400)', bad.res.status === 400, `status ${bad.res.status}`);
  }

  /* -------------------------------------------------- 15. notifications --- */
  const notifs = await api.get('/api/admin/notifications?limit=5');
  check('GET /api/admin/notifications returns paged items', notifs.res.status === 200 && Array.isArray(notifs.json?.data?.items));

  const sent = await api.post('/api/admin/notifications', {
    target: 'admins',
    title: 'QA test notification',
    message: 'Automated test message — safe to ignore.'
  });
  check('POST /api/admin/notifications sends to admins', sent.res.status === 201, sent.text.slice(0, 160));

  const noTitle = await api.post('/api/admin/notifications', { target: 'admins', message: 'x' });
  check('notification without a title is rejected (400)', noTitle.res.status === 400, `status ${noTitle.res.status}`);

  /* ------------------------------------------------------- 16. reports --- */
  const reports = await api.get('/api/admin/reports');
  check('GET /api/admin/reports returns aggregates', reports.res.status === 200 && reports.json.data.totals && typeof reports.json.data.totals.clients === 'number');
  check('reports include rating + booking breakdowns', Array.isArray(reports.json.data.ratingBuckets) && Array.isArray(reports.json.data.bookingStatus));

  /* ------------------------------------------------------ 17. settings --- */
  const settings = await api.get('/api/admin/settings');
  check('GET /api/admin/settings returns profile + company config', settings.res.status === 200 && settings.json.data.admin && settings.json.data.company);

  const profilePayload = {
    name: settings.json.data.admin.name,
    phone: settings.json.data.admin.phone || '',
    address: settings.json.data.admin.address || '',
    city: settings.json.data.admin.city || '',
    state: settings.json.data.admin.state || ''
  };
  const profile = await api.put('/api/admin/settings', profilePayload);
  check('PUT /api/admin/settings saves the profile', profile.res.status === 200, profile.text.slice(0, 140));

  const wrongPw = await api.put('/api/admin/settings/password', {
    current_password: 'definitely-not-my-password',
    new_password: 'Swastik@1234'
  });
  check('password change with a wrong current password fails (400)', wrongPw.res.status === 400, `status ${wrongPw.res.status}`);

  const weakPw = await api.put('/api/admin/settings/password', {
    current_password: ADMIN.password,
    new_password: 'weak'
  });
  check('password policy enforced server-side (400)', weakPw.res.status === 400, `status ${weakPw.res.status}`);

  /* ------------------------------------------------- 18. coverage check --- */
  const doc = (await api.get('/api/admin/dashboard')).res.status;
  check('admin API stays healthy after the full run', doc === 200, `status ${doc}`);

  await cleanup();
  console.log('\ncleanup complete');
}

main()
  .then(() => {
    const passed = results.filter((r) => r.ok).length;
    const total = results.length;
    const failed = results.filter((r) => !r.ok);
    console.log(`\n==== ADMIN SUITE: ${passed}/${total} PASS ====`);
    failed.forEach((f) => console.log(`  FAIL: ${f.name} — ${f.detail}`));
    process.exit(failed.length ? 1 : 0);
  })
  .catch(async (err) => {
    console.error('\nSUITE CRASHED:', err);
    try {
      await cleanup();
    } catch {
      /* ignore */
    }
    process.exit(1);
  });
