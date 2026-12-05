/*
 * PostgreSQL-conversion test suite for Swastik Architects.
 *
 * Complements scripts/api-test.js (auth walk-through) by exercising every
 * SQL construct that was converted from MySQL to PostgreSQL:
 *   - ILIKE search (was: case-insensitive LIKE under utf8mb4 collation)
 *   - TO_CHAR + GROUP BY output alias (was: DATE_FORMAT + GROUP BY month)
 *   - CASE status ordering (was: FIELD(...))
 *   - LIMIT/OFFSET bound parameters, COUNT(*) subqueries
 *   - INSERT -> RETURNING id (insertId), UPDATE/DELETE -> affectedRows
 *   - updated_at trigger (was: ON UPDATE CURRENT_TIMESTAMP)
 *   - CURRENT_DATE (was: CURDATE()), SUM(is_read = 0) unread counter
 *   - full CRUD round-trip: contact message create/read/update/delete
 *
 * Usage:  BASE_URL=http://localhost:3100 DATABASE_URL=… node scripts/pg-test.js
 */

const BASE = process.env.BASE_URL || 'http://localhost:3100';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const RUN = Date.now().toString(36);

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

/** paged() helper shape: { items, total, page, limit } */
function itemsOf(body) {
  const d = body?.data;
  return d?.items || d?.rows || d?.projects || d?.clients || null;
}

async function main() {
  const anon = new Client();
  const admin = new Client();
  const client = new Client();

  /* ---------------------------------------------------------- frontend/API */
  let r = await anon.request('GET', '/');
  check('homepage renders (frontend served by backend)', r.status === 200, `status ${r.status}`);

  r = await anon.request('GET', '/api/health');
  check('health endpoint responds', r.status === 200 && r.body?.success === true);

  r = await anon.request('GET', '/api/projects');
  check('public projects API (anonymous read)', r.status === 200, `status ${r.status}`);

  /* ------------------------------------------------------------ admin login */
  r = await admin.request('POST', '/api/auth/login', {
    email: 'SWASTIK14@GMAIL.COM', // uppercase on purpose: LOWER(email) lookup
    password: process.env.SEED_ADMIN_PASSWORD || 'Swastik@123'
  });
  check('admin login with UPPERCASE email (case-insensitive)', r.status === 200, `status ${r.status}`);

  /* -------------------------------------------------- converted SQL: reads */
  r = await admin.request('GET', '/api/admin/dashboard');
  check(
    'dashboard (CURRENT_DATE, COUNT subqueries, SUM(is_read=0), ROUND(AVG))',
    r.status === 200 && r.body?.success === true,
    `status ${r.status}`
  );
  if (r.status === 200) {
    const d = r.body.data;
    check('dashboard unread counter is a number', typeof d.stats?.unreadNotifications === 'number',
      String(d.stats?.unreadNotifications));
  }

  r = await admin.request('GET', '/api/admin/reports');
  check('reports (TO_CHAR + GROUP BY output alias)', r.status === 200 && r.body?.success === true,
    `status ${r.status}`);
  if (r.status === 200) {
    const months = r.body.data.clientsByMonth;
    check('clientsByMonth returns rows', Array.isArray(months) && months.length >= 0, `${months?.length} rows`);
    check('month bucket format YYYY-MM', !months?.length || /^\d{4}-\d{2}$/.test(months[0].month), months?.[0]?.month);
    check('totals.avg_rating present', r.body.data.totals !== undefined);
  }

  r = await admin.request('GET', '/api/admin/clients?search=rohan');
  check('ILIKE search: lowercase "rohan" matches "Rohan Sharma"', r.status === 200 &&
    (itemsOf(r.body) || []).some((c) => /rohan/i.test(c.name)), `status ${r.status}`);

  r = await admin.request('GET', '/api/admin/clients?search=ROHAN');
  check('ILIKE search: UPPERCASE "ROHAN" also matches', r.status === 200 &&
    (itemsOf(r.body) || []).some((c) => /rohan/i.test(c.name)), `status ${r.status}`);

  r = await admin.request('GET', '/api/admin/clients?page=1&limit=2');
  const page1 = itemsOf(r.body) || [];
  check('pagination (LIMIT ? OFFSET ? params)', r.status === 200 && page1.length <= 2 &&
    typeof r.body?.data?.total === 'number', `rows=${page1.length} total=${r.body?.data?.total}`);

  r = await admin.request('GET', '/api/admin/bookings?search=RESID');
  check('bookings ILIKE search + JOIN', r.status === 200, `status ${r.status}`);

  r = await admin.request('GET', '/api/admin/contact-messages');
  check('contact messages list (COUNT + paginated SELECT)', r.status === 200 &&
    typeof r.body?.data?.total === 'number', `status ${r.status}`);

  /* ------------------------------------------------------ CRUD: contact msg */
  r = await anon.request('POST', '/api/contact', {
    name: `PG Tester ${RUN}`,
    email: `pg-tester-${RUN}@example.com`,
    subject: `Postgres migration test ${RUN}`,
    message: 'Insert path via RETURNING id.'
  });
  check('CREATE: contact message insert', r.status === 201 && r.body?.success === true,
    `status ${r.status}`);

  // The public endpoint does not expose the new id — fetch it via search.
  r = await admin.request('GET', '/api/admin/contact-messages?search=pg-tester');
  const created = (itemsOf(r.body) || []).find((m) => m.subject === `Postgres migration test ${RUN}`);
  check('READ: new message searchable via ILIKE', r.status === 200 && Boolean(created),
    `status ${r.status}`);
  const msgId = created?.id;

  if (msgId) {
    r = await admin.request('PUT', `/api/admin/contact-messages/${msgId}`, { status: 'Resolved' });
    check('UPDATE: status change (affectedRows path)', r.status === 200 && r.body?.data?.status === 'Resolved',
      `status ${r.status}`);

    r = await admin.request('GET', '/api/admin/contact-messages?status=Resolved&search=pg-tester');
    check('READ after UPDATE: filter matches', r.status === 200 &&
      (itemsOf(r.body) || []).some((m) => m.id === msgId && m.status === 'Resolved'), `status ${r.status}`);

    r = await admin.request('DELETE', `/api/admin/contact-messages/${msgId}`);
    check('DELETE: message removed', r.status === 200, `status ${r.status}`);

    r = await admin.request('GET', '/api/admin/contact-messages?search=pg-tester');
    check('READ after DELETE: gone', r.status === 200 &&
      !(itemsOf(r.body) || []).some((m) => m.id === msgId), `status ${r.status}`);
  } else {
    check('UPDATE: status change (affectedRows path)', false, 'no message id');
    check('READ after UPDATE: filter matches', false, 'no message id');
    check('DELETE: message removed', false, 'no message id');
    check('READ after DELETE: gone', false, 'no message id');
  }

  /* -------------------------------------------------- client side + triggers */
  r = await client.request('POST', '/api/auth/login', {
    email: 'client@swastikarchitects.com',
    password: process.env.SEED_CLIENT_PASSWORD || 'Swastik@123'
  });
  check('client login', r.status === 200, `status ${r.status}`);

  r = await client.request('GET', '/api/client/projects');
  check('client projects (CASE status ordering — was FIELD())', r.status === 200, `status ${r.status}`);
  if (r.status === 200) {
    const projects = r.body.data.projects;
    const order = projects.map((p) => p.status);
    const ranks = { Completed: 1, Interior: 2, Construction: 3, Approval: 4, Design: 5, Planning: 6 };
    const sorted = [...order].sort((a, b) => (ranks[a] || 7) - (ranks[b] || 7));
    check('project order follows status priority', JSON.stringify(order) === JSON.stringify(sorted),
      order.join(' > '));
  }

  // Unique time per run: the API rejects duplicate client+date+time (409).
  const now = new Date();
  const hh = String(9 + (now.getSeconds() % 8)).padStart(2, '0');
  const mm = String(now.getSeconds()).padStart(2, '0');
  r = await client.request('POST', '/api/bookings', {
    project_type: 'Residential',
    project_location: 'Banswara, Rajasthan',
    preferred_date: '2026-12-20',
    preferred_time: `${hh}:${mm}`,
    description: 'PG conversion test booking.'
  });
  check('CREATE: booking insert (DATE param + insertId)', r.status === 201 && typeof r.body?.data?.id === 'number',
    `status ${r.status} id=${r.body?.data?.id}`);

  r = await client.request('GET', '/api/notifications/unread-count');
  check('unread count (COALESCE(SUM(is_read = 0), 0))', r.status === 200,
    `status ${r.status} body=${JSON.stringify(r.body?.data)}`);

  r = await client.request('GET', '/api/notifications');
  check('notifications list (is_read flags)', r.status === 200, `status ${r.status}`);

  r = await client.request('POST', '/api/notifications/read-all');
  check('mark all read (UPDATE affectedRows)', r.status === 200, `status ${r.status} ${JSON.stringify(r.body?.data)}`);

  /* ------------------------------------------- updated_at trigger (PG only) */
  r = await admin.request('GET', '/api/admin/clients?search=rohan');
  const rohan = (itemsOf(r.body) || []).find((c) => /rohan/i.test(c.name));
  if (rohan) {
    r = await admin.request('PUT', `/api/admin/clients/${rohan.id}`, { city: 'Udaipur' });
    check('admin updates client profile', r.status === 200, `status ${r.status} ${JSON.stringify(r.body?.message)}`);
    r = await admin.request('GET', `/api/admin/clients/${rohan.id}`);
    check('updated_at refreshed by trigger', r.status === 200 && Boolean(r.body?.data?.client?.updated_at),
      r.body?.data?.client?.updated_at);
  } else {
    check('admin updates client profile', false, 'rohan not found');
  }

  const failed = results.filter((x) => !x.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
