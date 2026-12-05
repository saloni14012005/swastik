'use strict';

/**
 * Admin controller — the whole administration surface.
 *
 * Rules that apply to EVERY handler in this file:
 *   · routes are behind requireAuth + requireRole('admin')
 *   · every statement is parameterised (no string concatenation of user input)
 *   · records are addressed by THEIR OWN id — never by a client-supplied
 *     "client_id" pretending to be an identity (identity comes from the row)
 *   · destructive actions notify the affected user instead of failing silently
 */

const { query, execute, get } = require('../config/database');
const { asyncHandler, ApiError } = require('../middleware/errorMiddleware');
const { notify, notifyAdmins } = require('../services/notificationService');
const { assertNoConflict } = require('./appointmentController');
const { formatSize, removeStoredFile } = require('../services/fileService');
const authService = require('../services/authService');
const emailService = require('../services/emailService');
const company = require('../config/company');

/* ------------------------------------------------------------ helpers --- */

function paging(req, { defaultLimit = 10, maxLimit = 100 } = {}) {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(req.query.limit, 10) || defaultLimit));
  return { page, limit, offset: (page - 1) * limit };
}

function paged(items, total, page, limit) {
  return { items, page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) };
}

async function mustGet(sql, params, message) {
  const row = await get(sql, params);
  if (!row) throw new ApiError(404, message);
  return row;
}

function str(value, max = 5000) {
  return value === undefined || value === null ? null : String(value).trim().slice(0, max);
}

function intOrNull(value, min, max) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function assertEnum(value, allowed, message) {
  if (!allowed.includes(value)) throw new ApiError(400, message);
  return value;
}

/** Empty → NULL, otherwise a strict YYYY-MM-DD check (never a SQL error). */
function optionalDate(value) {
  const v = str(value, 10);
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    throw new ApiError(400, 'Please enter a valid date.');
  }
  return v;
}

function has(form, key) {
  return Object.prototype.hasOwnProperty.call(form, key);
}

/* ==================================================== dashboard ========= */

/* GET /api/admin/dashboard ------------------------------------------------ */
const dashboard = asyncHandler(async (req, res) => {
  const [clients, projects, activeProjects, pendingBookings, upcomingAppointments, newQueries, newMessages, avgRating, unread] =
    await Promise.all([
      get("SELECT COUNT(*) c FROM users WHERE role = 'client'"),
      get('SELECT COUNT(*) c FROM projects'),
      get("SELECT COUNT(*) c FROM projects WHERE status != 'Completed'"),
      get("SELECT COUNT(*) c FROM bookings WHERE status = 'Pending'"),
      get("SELECT COUNT(*) c FROM appointments WHERE date >= CURRENT_DATE AND status IN ('Pending','Confirmed','Rescheduled')"),
      get("SELECT COUNT(*) c FROM queries WHERE status = 'New'"),
      get("SELECT COUNT(*) c FROM contact_messages WHERE status = 'New'"),
      get('SELECT ROUND(AVG(rating),1) avg, COUNT(*) c FROM feedback'),
      get('SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND is_read = 0', [req.user.id])
    ]);

  const projectStatus = await query(
    'SELECT status, COUNT(*) count FROM projects GROUP BY status ORDER BY count DESC'
  );
  const bookingStatus = await query(
    'SELECT status, COUNT(*) count FROM bookings GROUP BY status ORDER BY count DESC'
  );

  // Recent activity across the tables an administrator actually watches.
  const [recentBookings, recentQueries, recentMessages, recentUpdates] = await Promise.all([
    query(`SELECT id, client_name, project_type, preferred_date, preferred_time, status, created_at
           FROM bookings ORDER BY created_at DESC LIMIT 5`),
    query(`SELECT id, subject, name, status, created_at FROM queries ORDER BY created_at DESC LIMIT 5`),
    query(`SELECT id, name, subject, status, created_at FROM contact_messages ORDER BY created_at DESC LIMIT 5`),
    query(`SELECT u.id, u.title, u.created_at, p.project_name
           FROM project_updates u LEFT JOIN projects p ON p.id = u.project_id
           ORDER BY u.created_at DESC LIMIT 5`)
  ]);

  const activity = [
    ...recentBookings.map((b) => ({
      type: 'booking',
      icon: 'fa-calendar-check',
      title: `Booking — ${b.client_name || 'Client'}`,
      detail: `${b.project_type} · ${b.preferred_date} ${b.preferred_time}`,
      status: b.status,
      link: '/admin/bookings',
      created_at: b.created_at
    })),
    ...recentQueries.map((q) => ({
      type: 'query',
      icon: 'fa-comments',
      title: `Query — ${q.subject}`,
      detail: q.name || 'Website visitor',
      status: q.status,
      link: '/admin/queries',
      created_at: q.created_at
    })),
    ...recentMessages.map((m) => ({
      type: 'contact',
      icon: 'fa-envelope',
      title: `Contact — ${m.subject}`,
      detail: `${m.name}`,
      status: m.status,
      link: '/admin/contact-messages',
      created_at: m.created_at
    })),
    ...recentUpdates.map((u) => ({
      type: 'update',
      icon: 'fa-chart-line',
      title: `Update — ${u.title}`,
      detail: u.project_name || 'Project',
      status: null,
      link: '/admin/updates',
      created_at: u.created_at
    }))
  ]
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, 10);

  res.json({
    success: true,
    data: {
      stats: {
        clients: Number(clients.c),
        projects: Number(projects.c),
        activeProjects: Number(activeProjects.c),
        pendingBookings: Number(pendingBookings.c),
        upcomingAppointments: Number(upcomingAppointments.c),
        newQueries: Number(newQueries.c),
        newMessages: Number(newMessages.c),
        avgRating: avgRating.avg ? Number(avgRating.avg) : null,
        feedbackCount: Number(avgRating.c),
        unreadNotifications: Number(unread.c)
      },
      projectStatus,
      bookingStatus,
      activity
    }
  });
});

/* ======================================================== clients ======== */

/* GET /api/admin/clients -------------------------------------------------- */
const listClients = asyncHandler(async (req, res) => {
  const { page, limit, offset } = paging(req);
  const search = str(req.query.search, 100);
  const where = ["role = 'client'"];
  const params = [];

  if (search) {
    where.push('(name LIKE ? OR email LIKE ? OR phone LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  if (req.query.status === 'active') where.push('is_active = 1');
  if (req.query.status === 'inactive') where.push('is_active = 0');

  const clause = `WHERE ${where.join(' AND ')}`;
  const totalRow = await get(`SELECT COUNT(*) c FROM users ${clause}`, params);

  const rows = await query(
    `SELECT u.id, u.name, u.email, u.phone, u.city, u.state, u.is_active, u.created_at,
            (SELECT COUNT(*) FROM projects p WHERE p.client_id = u.id) AS project_count,
            (SELECT COUNT(*) FROM bookings b WHERE b.client_id = u.id) AS booking_count
     FROM users u ${clause}
     ORDER BY u.created_at DESC, u.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({ success: true, data: paged(rows, Number(totalRow.c), page, limit) });
});

/* GET /api/admin/clients/:id --------------------------------------------- */
const getClient = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(404, 'The requested client could not be found.');

  const client = await mustGet(
    `SELECT id, name, email, phone, address, city, state, profile_image, is_active, created_at, updated_at
     FROM users WHERE id = ? AND role = 'client'`,
    [id],
    'The requested client could not be found.'
  );

  const [projects, bookings, appointments, feedback, queries] = await Promise.all([
    query('SELECT id, project_name, project_type, status, progress, start_date, location FROM projects WHERE client_id = ? ORDER BY id DESC', [id]),
    query('SELECT id, project_type, preferred_date, preferred_time, status, created_at FROM bookings WHERE client_id = ? ORDER BY preferred_date DESC, id DESC', [id]),
    query('SELECT id, date, time, purpose, meeting_type, status FROM appointments WHERE client_id = ? ORDER BY date DESC, id DESC', [id]),
    query(`SELECT f.id, f.rating, f.message, f.status, f.created_at, p.project_name
           FROM feedback f LEFT JOIN projects p ON p.id = f.project_id
           WHERE f.client_id = ? ORDER BY f.created_at DESC`, [id]),
    query('SELECT id, subject, status, admin_response, created_at FROM queries WHERE client_id = ? ORDER BY created_at DESC', [id])
  ]);

  res.json({ success: true, data: { client, projects, bookings, appointments, feedback, queries } });
});

/* PUT /api/admin/clients/:id --------------------------------------------- */
const updateClient = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const existing = await mustGet(
    'SELECT id, name, phone, address, city, state, is_active FROM users WHERE id = ? AND role = ?',
    [id, 'client'],
    'The requested client could not be found.'
  );

  // Never allow an admin to lock themselves out or silently escalate a client.
  if (id === req.user.id) throw new ApiError(400, 'You cannot edit your own account from here.');

  // Partial update: only the fields present in the request are written, and
  // the account status is never flipped by a payload that omits it.
  const sets = [];
  const params = [];
  const apply = (column, value) => {
    sets.push(`${column} = ?`);
    params.push(value);
  };

  const name = has(req.body, 'name') ? str(req.body.name, 255) : existing.name;
  if (!name) throw new ApiError(400, 'Please enter a name.');
  apply('name', name);

  if (has(req.body, 'phone')) apply('phone', str(req.body.phone, 50));
  if (has(req.body, 'address')) apply('address', str(req.body.address));
  if (has(req.body, 'city')) apply('city', str(req.body.city, 100));
  if (has(req.body, 'state')) apply('state', str(req.body.state, 100));
  if (has(req.body, 'is_active') && req.body.is_active !== null) {
    apply('is_active', req.body.is_active ? 1 : 0);
  }

  if (!sets.length) throw new ApiError(400, 'Nothing to update.');

  params.push(id);
  await execute(`UPDATE users SET ${sets.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params);

  const client = await get(
    'SELECT id, name, email, phone, address, city, state, is_active FROM users WHERE id = ?',
    [id]
  );

  res.json({ success: true, message: 'Client updated.', data: { client } });
});

/* ======================================================= projects ======== */

/* GET /api/admin/projects ------------------------------------------------- */
const listProjects = asyncHandler(async (req, res) => {
  const { page, limit, offset } = paging(req);
  const where = [];
  const params = [];

  const search = str(req.query.search, 100);
  if (search) {
    where.push('(p.project_name LIKE ? OR p.location LIKE ? OR p.project_type LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  if (req.query.status) {
    where.push('p.status = ?');
    params.push(req.query.status);
  }
  if (req.query.client_id) {
    where.push('p.client_id = ?');
    params.push(Number(req.query.client_id));
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await get(`SELECT COUNT(*) c FROM projects p ${clause}`, params);

  const rows = await query(
    `SELECT p.id, p.project_name, p.project_type, p.location, p.architect, p.status, p.progress,
            p.start_date, p.expected_completion, p.budget, p.created_at,
            u.id AS client_id, u.name AS client_name, u.email AS client_email
     FROM projects p LEFT JOIN users u ON u.id = p.client_id
     ${clause}
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({ success: true, data: paged(rows, Number(totalRow.c), page, limit) });
});

/* GET /api/admin/projects/:id -------------------------------------------- */
const getProject = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const project = await mustGet(
    `SELECT p.*, u.name AS client_name, u.email AS client_email, u.phone AS client_phone
     FROM projects p LEFT JOIN users u ON u.id = p.client_id WHERE p.id = ?`,
    [id],
    'The requested project could not be found.'
  );

  const [updates, designs, documents] = await Promise.all([
    query('SELECT id, title, description, progress, status, image, created_at FROM project_updates WHERE project_id = ? ORDER BY created_at DESC', [id]),
    query('SELECT id, title, description, file_path, file_type, file_size, uploaded_at FROM designs WHERE project_id = ? ORDER BY uploaded_at DESC', [id]),
    query('SELECT id, title, description, file_path, file_type, file_size, uploaded_at FROM documents WHERE project_id = ? ORDER BY uploaded_at DESC', [id])
  ]);

  res.json({ success: true, data: { project, updates, designs, documents } });
});

/* POST /api/admin/projects ------------------------------------------------ */
const createProject = asyncHandler(async (req, res) => {
  const clientId = intOrNull(req.body.client_id, 1, 10_000_000);
  if (!clientId) throw new ApiError(400, 'Please choose a client.');

  const owner = await mustGet("SELECT id, name FROM users WHERE id = ? AND role = 'client'", [clientId], 'The selected client could not be found.');

  const name = str(req.body.project_name, 255);
  const type = str(req.body.project_type, 100);
  const location = str(req.body.location, 255);
  if (!name) throw new ApiError(400, 'Please enter a project name.');
  if (!type) throw new ApiError(400, 'Please enter a project type.');
  if (!location) throw new ApiError(400, 'Please enter the project location.');

  const status = assertEnum(
    req.body.status || 'Planning',
    ['Planning', 'Design', 'Approval', 'Construction', 'Interior', 'Completed'],
    'Please choose a valid project status.'
  );

  const result = await execute(
    `INSERT INTO projects (client_id, project_name, project_type, location, architect, start_date,
       expected_completion, status, progress, budget, description)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [
      clientId,
      name,
      type,
      location,
      str(req.body.architect, 255),
      optionalDate(req.body.start_date),
      optionalDate(req.body.expected_completion),
      status,
      intOrNull(req.body.progress, 0, 100) ?? 0,
      str(req.body.budget, 100),
      str(req.body.description)
    ]
  );

  await notify(clientId, {
    title: 'New project added',
    message: `"${name}" has been added to your account.`,
    type: 'project',
    link: '/client/projects'
  });

  res.status(201).json({
    success: true,
    message: `Project created for ${owner.name}.`,
    data: { id: result.insertId, status: 'Planning' }
  });
});

/* PUT /api/admin/projects/:id -------------------------------------------- */
const updateProject = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const project = await mustGet('SELECT id, client_id, project_name FROM projects WHERE id = ?', [id], 'The requested project could not be found.');

  const name = str(req.body.project_name, 255) || project.project_name;
  if (!name) throw new ApiError(400, 'Please enter a project name.');

  /**
   * Partial update: ONLY the columns present in the request are written.
   * A payload of `{status, progress}` must never blank out project_type /
   * location — those columns are NOT NULL and the statement would throw 500.
   */
  const sets = [];
  const params = [];
  const apply = (column, value) => {
    sets.push(`${column} = ?`);
    params.push(value);
  };

  if (has(req.body, 'project_name')) apply('project_name', name);
  if (has(req.body, 'project_type')) {
    const t = str(req.body.project_type, 100);
    if (!t) throw new ApiError(400, 'Please enter a project type.');
    apply('project_type', t);
  }
  if (has(req.body, 'location')) {
    const l = str(req.body.location, 255);
    if (!l) throw new ApiError(400, 'Please enter the project location.');
    apply('location', l);
  }
  if (has(req.body, 'architect')) apply('architect', str(req.body.architect, 255));
  if (has(req.body, 'budget')) apply('budget', str(req.body.budget, 100));
  if (has(req.body, 'description')) apply('description', str(req.body.description));
  if (has(req.body, 'start_date')) apply('start_date', optionalDate(req.body.start_date));
  if (has(req.body, 'expected_completion')) apply('expected_completion', optionalDate(req.body.expected_completion));

  let status;
  if (has(req.body, 'status')) {
    status = assertEnum(
      req.body.status || 'Planning',
      ['Planning', 'Design', 'Approval', 'Construction', 'Interior', 'Completed'],
      'Please choose a valid project status.'
    );
    apply('status', status);
  }

  let progress = null;
  if (has(req.body, 'progress')) {
    progress = intOrNull(req.body.progress, 0, 100);
    if (progress === null) throw new ApiError(400, 'Progress must be between 0 and 100.');
    apply('progress', progress);
  }

  if (!sets.length) throw new ApiError(400, 'Nothing to update.');

  params.push(id);
  await execute(`UPDATE projects SET ${sets.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params);

  if (project.client_id && (status !== undefined || progress !== null)) {
    await notify(project.client_id, {
      title: 'Project updated',
      message: `"${name}"${status !== undefined ? ` is now ${status}` : ''}${progress !== null ? ` (${progress}% complete)` : ''}.`,
      type: 'update',
      link: '/client/projects'
    });
  }

  res.json({ success: true, message: 'Project updated.' });
});

/* DELETE /api/admin/projects/:id ----------------------------------------- */
const deleteProject = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const project = await mustGet('SELECT id, client_id, project_name FROM projects WHERE id = ?', [id], 'The requested project could not be found.');

  // Files belong to the project — remove them from disk too (never orphan bytes).
  const files = await query('SELECT file_path FROM designs WHERE project_id = ? UNION ALL SELECT file_path FROM documents WHERE project_id = ?', [id, id]);
  files.forEach((f) => removeStoredFile(f.file_path));

  await execute('DELETE FROM projects WHERE id = ?', [id]);

  if (project.client_id) {
    await notify(project.client_id, {
      title: 'Project removed',
      message: `"${project.project_name}" was removed from your account. Contact us if you think this is a mistake.`,
      type: 'project',
      link: '/client/projects'
    });
  }

  res.json({ success: true, message: 'Project deleted.' });
});

/* ======================================================= bookings ======== */

/* GET /api/admin/bookings ------------------------------------------------- */
const listBookings = asyncHandler(async (req, res) => {
  const { page, limit, offset } = paging(req);
  const where = [];
  const params = [];

  const search = str(req.query.search, 100);
  if (search) {
    where.push('(b.client_name LIKE ? OR b.client_email LIKE ? OR b.project_type LIKE ? OR b.project_location LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }
  if (req.query.status) {
    where.push('b.status = ?');
    params.push(req.query.status);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await get(`SELECT COUNT(*) c FROM bookings b ${clause}`, params);

  const rows = await query(
    `SELECT b.*, u.name AS account_name, u.email AS account_email
     FROM bookings b LEFT JOIN users u ON u.id = b.client_id
     ${clause}
     ORDER BY b.created_at DESC, b.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({ success: true, data: paged(rows, Number(totalRow.c), page, limit) });
});

/* PUT /api/admin/bookings/:id/action -------------------------------------- */
const BOOKING_ACTIONS = ['confirm', 'reject', 'reschedule', 'complete', 'cancel'];

const actOnBooking = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const booking = await mustGet('SELECT * FROM bookings WHERE id = ?', [id], 'The requested booking could not be found.');

  const action = String(req.body.action || '').toLowerCase();
  assertEnum(action, BOOKING_ACTIONS, 'Please choose a valid action.');

  const notes = str(req.body.admin_notes, 2000);
  const nextStatus = {
    confirm: 'Confirmed',
    reject: 'Rejected',
    reschedule: 'Rescheduled',
    complete: 'Completed',
    cancel: 'Cancelled'
  }[action];

  let newDate = booking.preferred_date;
  let newTime = booking.preferred_time;

  if (action === 'reschedule') {
    newDate = str(req.body.preferred_date, 10);
    newTime = str(req.body.preferred_time, 8);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate || '')) throw new ApiError(400, 'Please choose a valid new date.');
    if (!/^\d{2}:\d{2}$/.test(newTime || '')) throw new ApiError(400, 'Please choose a valid new time.');
    await assertNoConflict({ date: newDate, time: newTime });
  }

  await execute(
    'UPDATE bookings SET status = ?, admin_notes = ?, preferred_date = ?, preferred_time = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [nextStatus, notes, newDate, newTime, id]
  );

  // Keep the linked appointment in step with the booking decision.
  const appointment = await get('SELECT id FROM appointments WHERE booking_id = ?', [id]);
  if (appointment) {
    const apptStatus = action === 'confirm' ? 'Confirmed' : action === 'complete' ? 'Completed' : 'Cancelled';
    await execute('UPDATE appointments SET status = ?, date = ?, time = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
      apptStatus,
      newDate,
      newTime,
      appointment.id
    ]);
  } else if (action === 'confirm' && booking.client_id) {
    // Confirmed bookings become a real appointment on the calendar.
    await execute(
      'INSERT INTO appointments (client_id, booking_id, date, time, purpose, meeting_type, status) VALUES (?,?,?,?,?,?,?)',
      [
        booking.client_id,
        id,
        newDate,
        newTime,
        `Design consultation — ${booking.project_type}`,
        'In-Person (Office)',
        'Confirmed'
      ]
    );
  }

  if (booking.client_id) {
    const messages = {
      confirm: `Your ${booking.project_type} consultation on ${newDate} at ${newTime} is confirmed.`,
      reject: `Your booking request for ${booking.project_type} was not accepted.${notes ? ` Reason: ${notes}` : ''}`,
      reschedule: `Your consultation was rescheduled to ${newDate} at ${newTime}.`,
      complete: `Your ${booking.project_type} consultation is marked complete.`,
      cancel: `Your ${booking.project_type} booking was cancelled.${notes ? ` Note: ${notes}` : ''}`
    };
    await notify(booking.client_id, {
      title: `Booking ${nextStatus}`,
      message: messages[action],
      type: 'booking',
      link: '/client/appointments'
    });

    // Fire-and-forget — the admin action must not wait on SMTP.
    emailService.sendBookingUpdate({
      to: booking.client_email,
      name: booking.client_name,
      status: nextStatus,
      message: messages[action],
      detail: { project_type: booking.project_type, date: newDate, time: newTime }
    });
  }

  res.json({ success: true, message: `Booking marked ${nextStatus}.`, data: { status: nextStatus } });
});

/* ================================================== appointments ========= */

/* GET /api/admin/appointments -------------------------------------------- */
const listAppointments = asyncHandler(async (req, res) => {
  const { page, limit, offset } = paging(req);
  const where = [];
  const params = [];

  if (req.query.status) {
    where.push('a.status = ?');
    params.push(req.query.status);
  }
  const search = str(req.query.search, 100);
  if (search) {
    where.push('(u.name LIKE ? OR a.purpose LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await get(`SELECT COUNT(*) c FROM appointments a LEFT JOIN users u ON u.id = a.client_id ${clause}`, params);

  const rows = await query(
    `SELECT a.*, u.name AS client_name, u.email AS client_email, b.project_type AS booking_project_type
     FROM appointments a
     LEFT JOIN users u ON u.id = a.client_id
     LEFT JOIN bookings b ON b.id = a.booking_id
     ${clause}
     ORDER BY a.date ASC, a.time ASC, a.id ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({ success: true, data: paged(rows, Number(totalRow.c), page, limit) });
});

/* POST /api/admin/appointments ------------------------------------------- */
const createAppointment = asyncHandler(async (req, res) => {
  const clientId = intOrNull(req.body.client_id, 1, 10_000_000);
  if (!clientId) throw new ApiError(400, 'Please choose a client.');
  await mustGet('SELECT id FROM users WHERE id = ? AND role = ?', [clientId, 'client'], 'The selected client could not be found.');

  const date = str(req.body.date, 10);
  const time = str(req.body.time, 8);
  const purpose = str(req.body.purpose, 255);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new ApiError(400, 'Please choose a valid date.');
  if (!/^\d{2}:\d{2}$/.test(time || '')) throw new ApiError(400, 'Please choose a valid time.');
  if (!purpose) throw new ApiError(400, 'Please enter the purpose of the appointment.');

  const meetingType = req.body.meeting_type ? str(req.body.meeting_type, 50) : 'In-Person (Office)';
  await assertNoConflict({ date, time });

  const result = await execute(
    'INSERT INTO appointments (client_id, date, time, purpose, meeting_type, status) VALUES (?,?,?,?,?,?)',
    [clientId, date, time, purpose, meetingType, 'Confirmed']
  );

  await notify(clientId, {
    title: 'Appointment scheduled',
    message: `${purpose} — ${date} at ${time}.`,
    type: 'appointment',
    link: '/client/appointments'
  });

  res.status(201).json({ success: true, message: 'Appointment scheduled.', data: { id: result.insertId, status: 'Confirmed' } });
});

/* PUT /api/admin/appointments/:id ---------------------------------------- */
const updateAppointment = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const appt = await mustGet('SELECT * FROM appointments WHERE id = ?', [id], 'The requested appointment could not be found.');

  const date = str(req.body.date, 10) || appt.date;
  const time = str(req.body.time, 8) || appt.time;
  const purpose = str(req.body.purpose, 255) || appt.purpose;
  const meetingType = str(req.body.meeting_type, 50) || appt.meeting_type;
  const status = req.body.status
    ? assertEnum(req.body.status, ['Pending', 'Confirmed', 'Completed', 'Cancelled', 'Rescheduled'], 'Please choose a valid status.')
    : appt.status;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiError(400, 'Please choose a valid date.');
  if (!/^\d{2}:\d{2}$/.test(time)) throw new ApiError(400, 'Please choose a valid time.');

  if ((date !== appt.date || time !== appt.time) && !['Cancelled', 'Completed'].includes(status)) {
    await assertNoConflict({ date, time, excludeId: id });
  }

  await execute(
    'UPDATE appointments SET date = ?, time = ?, purpose = ?, meeting_type = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [date, time, purpose, meetingType, status, id]
  );

  await notify(appt.client_id, {
    title: `Appointment ${status}`,
    message: `${purpose} — ${date} at ${time}.`,
    type: 'appointment',
    link: '/client/appointments'
  });

  res.json({ success: true, message: 'Appointment updated.' });
});

/* DELETE /api/admin/appointments/:id ------------------------------------- */
const deleteAppointment = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const appt = await mustGet('SELECT * FROM appointments WHERE id = ?', [id], 'The requested appointment could not be found.');

  await execute('DELETE FROM appointments WHERE id = ?', [id]);

  await notify(appt.client_id, {
    title: 'Appointment removed',
    message: `${appt.purpose} on ${appt.date} was removed from the schedule.`,
    type: 'appointment',
    link: '/client/appointments'
  });

  res.json({ success: true, message: 'Appointment deleted.' });
});

/* ================================================ project updates ======== */

/* GET /api/admin/updates -------------------------------------------------- */
const listUpdates = asyncHandler(async (req, res) => {
  const { page, limit, offset } = paging(req);
  const where = [];
  const params = [];

  if (req.query.project_id) {
    where.push('u.project_id = ?');
    params.push(Number(req.query.project_id));
  }
  const search = str(req.query.search, 100);
  if (search) {
    where.push('(u.title LIKE ? OR p.project_name LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await get(`SELECT COUNT(*) c FROM project_updates u LEFT JOIN projects p ON p.id = u.project_id ${clause}`, params);

  const rows = await query(
    `SELECT u.*, p.project_name, p.client_id, u.created_at
     FROM project_updates u LEFT JOIN projects p ON p.id = u.project_id
     ${clause}
     ORDER BY u.created_at DESC, u.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({ success: true, data: paged(rows, Number(totalRow.c), page, limit) });
});

/* POST /api/admin/updates ------------------------------------------------- */
const createUpdate = asyncHandler(async (req, res) => {
  const projectId = intOrNull(req.body.project_id, 1, 10_000_000);
  if (!projectId) throw new ApiError(400, 'Please choose a project.');

  const project = await mustGet('SELECT id, client_id, project_name FROM projects WHERE id = ?', [projectId], 'The selected project could not be found.');

  const title = str(req.body.title, 255);
  const description = str(req.body.description);
  if (!title) throw new ApiError(400, 'Please enter a title for the update.');
  if (!description) throw new ApiError(400, 'Please describe the update.');

  const progress = intOrNull(req.body.progress, 0, 100) ?? 0;

  const result = await execute(
    'INSERT INTO project_updates (project_id, title, description, progress, status, image) VALUES (?,?,?,?,?,?)',
    [projectId, title, description, progress, str(req.body.status, 50), str(req.body.image, 255)]
  );

  // Keep the project's headline progress in step with the newest update.
  await execute('UPDATE projects SET progress = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [progress, projectId]);

  if (project.client_id) {
    await notify(project.client_id, {
      title: 'New project update',
      message: `${project.project_name}: ${title} (${progress}%).`,
      type: 'update',
      link: '/client/updates'
    });
  }

  res.status(201).json({ success: true, message: 'Update published.', data: { id: result.insertId } });
});

/* PUT /api/admin/updates/:id ---------------------------------------------- */
const updateUpdate = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const row = await mustGet(
    'SELECT u.*, p.client_id, p.project_name FROM project_updates u LEFT JOIN projects p ON p.id = u.project_id WHERE u.id = ?',
    [id],
    'The requested update could not be found.'
  );

  const title = str(req.body.title, 255) || row.title;
  const description = str(req.body.description) || row.description;
  if (!title || !description) throw new ApiError(400, 'Title and description are required.');
  const progress = intOrNull(req.body.progress, 0, 100) ?? row.progress;

  await execute('UPDATE project_updates SET title = ?, description = ?, progress = ?, status = ? WHERE id = ?', [
    title,
    description,
    progress,
    str(req.body.status, 50) || row.status,
    id
  ]);

  await execute('UPDATE projects SET progress = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [progress, row.project_id]);

  res.json({ success: true, message: 'Update saved.' });
});

/* DELETE /api/admin/updates/:id ------------------------------------------- */
const deleteUpdate = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  await mustGet('SELECT id FROM project_updates WHERE id = ?', [id], 'The requested update could not be found.');
  await execute('DELETE FROM project_updates WHERE id = ?', [id]);
  res.json({ success: true, message: 'Update deleted.' });
});

/* ========================================== designs & documents ========== */

async function listFiles(req, res, table) {
  const { page, limit, offset } = paging(req);
  const where = [];
  const params = [];

  if (req.query.project_id) {
    where.push('f.project_id = ?');
    params.push(Number(req.query.project_id));
  }
  const search = str(req.query.search, 100);
  if (search) {
    where.push('(f.title LIKE ? OR p.project_name LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await get(`SELECT COUNT(*) c FROM ${table} f LEFT JOIN projects p ON p.id = f.project_id ${clause}`, params);

  const rows = await query(
    `SELECT f.*, p.project_name, p.client_id, (p.client_id IS NOT NULL)::int AS has_owner
     FROM ${table} f LEFT JOIN projects p ON p.id = f.project_id
     ${clause}
     ORDER BY f.uploaded_at DESC, f.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({ success: true, data: paged(rows, Number(totalRow.c), page, limit) });
}

const listDesigns = asyncHandler(async (req, res) => listFiles(req, res, 'designs'));
const listDocuments = asyncHandler(async (req, res) => listFiles(req, res, 'documents'));

/** POST /api/admin/designs | /api/admin/documents (multipart, file required). */
function makeUploadHandler(table, subfolder, linkPath) {
  return asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, 'Please choose a file to upload.');

    const projectId = intOrNull(req.body.project_id, 1, 10_000_000);
    if (!projectId) {
      removeStoredFile(`/uploads/${subfolder}/${req.file.filename}`);
      throw new ApiError(400, 'Please choose a project.');
    }

    const project = await mustGet('SELECT id, client_id, project_name FROM projects WHERE id = ?', [projectId], 'The selected project could not be found.');

    const title = str(req.body.title, 255) || req.file.originalname;
    const storedPath = `/uploads/${subfolder}/${req.file.filename}`;
    const fallbackType = table === 'designs' ? 'Drawing' : 'PDF';

    const result = await execute(
      `INSERT INTO ${table} (project_id, title, description, file_path, file_type, file_size) VALUES (?,?,?,?,?,?)`,
      [
        projectId,
        title,
        str(req.body.description),
        storedPath,
        str(req.body.file_type, 50) || fallbackType,
        formatSize(req.file.size)
      ]
    );

    if (project.client_id) {
      await notify(project.client_id, {
        title: table === 'designs' ? 'New design available' : 'New document available',
        message: `"${title}" was added to ${project.project_name}.`,
        type: table === 'designs' ? 'design' : 'document',
        link: linkPath
      });
    }

    res.status(201).json({
      success: true,
      message: table === 'designs' ? 'Design uploaded.' : 'Document uploaded.',
      data: { id: result.insertId, file_path: storedPath, file_size: formatSize(req.file.size) }
    });
  });
}

const uploadDesign = makeUploadHandler('designs', 'designs', '/client/designs');
const uploadDocument = makeUploadHandler('documents', 'documents', '/client/documents');

function makeDeleteFileHandler(table) {
  return asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await mustGet(`SELECT id, title, file_path FROM ${table} WHERE id = ?`, [id], 'The requested file could not be found.');

    removeStoredFile(row.file_path);
    await execute(`DELETE FROM ${table} WHERE id = ?`, [id]);

    res.json({ success: true, message: 'File deleted.' });
  });
}

const deleteDesign = makeDeleteFileHandler('designs');
const deleteDocument = makeDeleteFileHandler('documents');

/* ======================================================== feedback ======= */

/* GET /api/admin/feedback ------------------------------------------------- */
const listFeedback = asyncHandler(async (req, res) => {
  const { page, limit, offset } = paging(req);
  const where = [];
  const params = [];

  if (req.query.status) {
    where.push('f.status = ?');
    params.push(req.query.status);
  }
  const search = str(req.query.search, 100);
  if (search) {
    where.push('(u.name LIKE ? OR p.project_name LIKE ? OR f.message LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await get(`SELECT COUNT(*) c FROM feedback f LEFT JOIN users u ON u.id = f.client_id LEFT JOIN projects p ON p.id = f.project_id ${clause}`, params);

  const rows = await query(
    `SELECT f.*, u.name AS client_name, u.email AS client_email, p.project_name
     FROM feedback f
     LEFT JOIN users u ON u.id = f.client_id
     LEFT JOIN projects p ON p.id = f.project_id
     ${clause}
     ORDER BY f.created_at DESC, f.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const summary = await get('SELECT ROUND(AVG(rating),1) avg, COUNT(*) total FROM feedback');

  res.json({ success: true, data: { ...paged(rows, Number(totalRow.c), page, limit), summary } });
});

/* PUT /api/admin/feedback/:id -------------------------------------------- */
const updateFeedback = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const row = await mustGet('SELECT id, client_id FROM feedback WHERE id = ?', [id], 'The requested feedback could not be found.');

  const status = assertEnum(
    req.body.status,
    ['Reviewed', 'Published', 'Hidden'],
    'Please choose a valid feedback status.'
  );

  await execute('UPDATE feedback SET status = ? WHERE id = ?', [status, id]);

  if (status === 'Published') {
    await notify(row.client_id, {
      title: 'Feedback published',
      message: 'Thank you — your feedback is now shown on our website.',
      type: 'feedback',
      link: '/client/feedback'
    });
  }

  res.json({ success: true, message: `Feedback marked ${status}.`, data: { status } });
});

/* ========================================================= queries ======= */

/* GET /api/admin/queries -------------------------------------------------- */
const listQueries = asyncHandler(async (req, res) => {
  const { page, limit, offset } = paging(req);
  const where = [];
  const params = [];

  if (req.query.status) {
    where.push('q.status = ?');
    params.push(req.query.status);
  }
  const search = str(req.query.search, 100);
  if (search) {
    where.push('(q.subject LIKE ? OR q.name LIKE ? OR q.message LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await get(`SELECT COUNT(*) c FROM queries q ${clause}`, params);

  const rows = await query(
    `SELECT q.*, u.name AS account_name, u.profile_image
     FROM queries q LEFT JOIN users u ON u.id = q.client_id
     ${clause}
     ORDER BY q.created_at DESC, q.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({ success: true, data: paged(rows, Number(totalRow.c), page, limit) });
});

/* GET /api/admin/queries/:id --------------------------------------------- */
const getQuery = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const item = await mustGet('SELECT * FROM queries WHERE id = ?', [id], 'The requested query could not be found.');
  res.json({ success: true, data: { query: item } });
});

/* PUT /api/admin/queries/:id/respond -------------------------------------- */
const respondToQuery = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const item = await mustGet('SELECT * FROM queries WHERE id = ?', [id], 'The requested query could not be found.');

  const response = str(req.body.response, 5000);
  if (!response) throw new ApiError(400, 'Please write a response before sending.');

  const status = req.body.status
    ? assertEnum(req.body.status, ['New', 'In Progress', 'Resolved'], 'Please choose a valid status.')
    : 'Resolved';

  await execute('UPDATE queries SET admin_response = ?, status = ?, responded_at = NOW(), updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
    response,
    status,
    id
  ]);

  if (item.client_id) {
    await notify(item.client_id, {
      title: 'Response to your query',
      message: `${item.subject} — ${response.slice(0, 140)}`,
      type: 'query',
      link: '/client/queries'
    });
  }

  // Fire-and-forget — falls back to the email stored on the query, which also
  // covers guest queries submitted without an account.
  emailService.sendQueryResponse({
    to: item.email,
    name: item.name,
    subject: item.subject,
    response
  });

  res.json({ success: true, message: 'Response sent to the client.', data: { status } });
});

/* ============================================== contact messages ========= */

/* GET /api/admin/contact-messages ---------------------------------------- */
const listContactMessages = asyncHandler(async (req, res) => {
  const { page, limit, offset } = paging(req);
  const where = [];
  const params = [];

  if (req.query.status) {
    where.push('status = ?');
    params.push(req.query.status);
  }
  const search = str(req.query.search, 100);
  if (search) {
    where.push('(name LIKE ? OR email LIKE ? OR subject LIKE ? OR message LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await get(`SELECT COUNT(*) c FROM contact_messages ${clause}`, params);

  const rows = await query(
    `SELECT * FROM contact_messages ${clause} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({ success: true, data: paged(rows, Number(totalRow.c), page, limit) });
});

/* PUT /api/admin/contact-messages/:id ------------------------------------ */
const updateContactMessage = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  await mustGet('SELECT id FROM contact_messages WHERE id = ?', [id], 'The requested message could not be found.');

  const status = assertEnum(req.body.status, ['New', 'In Progress', 'Resolved', 'Closed'], 'Please choose a valid status.');
  await execute('UPDATE contact_messages SET status = ? WHERE id = ?', [status, id]);

  res.json({ success: true, message: `Marked ${status}.`, data: { status } });
});

/* DELETE /api/admin/contact-messages/:id --------------------------------- */
const deleteContactMessage = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  await mustGet('SELECT id FROM contact_messages WHERE id = ?', [id], 'The requested message could not be found.');
  await execute('DELETE FROM contact_messages WHERE id = ?', [id]);
  res.json({ success: true, message: 'Message deleted.' });
});

/* ============================================== notifications ============ */

/* GET /api/admin/notifications ------------------------------------------- */
const listNotifications = asyncHandler(async (req, res) => {
  const { page, limit, offset } = paging(req);
  const totalRow = await get('SELECT COUNT(*) c FROM notifications WHERE user_id = ?', [req.user.id]);
  const rows = await query(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?',
    [req.user.id, limit, offset]
  );
  const unread = await get('SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND is_read = 0', [req.user.id]);

  res.json({
    success: true,
    data: { ...paged(rows, Number(totalRow.c), page, limit), unread: Number(unread.c) }
  });
});

/* POST /api/admin/notifications ------------------------------------------ */
const createNotification = asyncHandler(async (req, res) => {
  const title = str(req.body.title, 255);
  const message = str(req.body.message, 2000);
  if (!title) throw new ApiError(400, 'Please enter a title.');
  if (!message) throw new ApiError(400, 'Please enter a message.');

  const target = String(req.body.target || 'admins');
  assertEnum(target, ['admins', 'clients', 'user'], 'Please choose who should receive this.');

  let count = 0;
  if (target === 'user') {
    const userId = intOrNull(req.body.user_id, 1, 10_000_000);
    if (!userId) throw new ApiError(400, 'Please choose a recipient.');
    await mustGet('SELECT id FROM users WHERE id = ?', [userId], 'The selected recipient could not be found.');
    await notify(userId, { title, message, type: 'system', link: '#' });
    count = 1;
  } else {
    const role = target === 'admins' ? 'admin' : 'client';
    const recipients = await query('SELECT id FROM users WHERE role = ? AND is_active = 1', [role]);
    await Promise.all(recipients.map((r) => notify(r.id, { title, message, type: 'system', link: '#' })));
    count = recipients.length;
  }

  res.status(201).json({ success: true, message: `Notification sent to ${count} account${count === 1 ? '' : 's'}.`, data: { count } });
});

/* DELETE /api/admin/notifications/:id ------------------------------------ */
const deleteNotification = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const result = await execute('DELETE FROM notifications WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (!result.affectedRows) throw new ApiError(404, 'Notification not found.');
  res.json({ success: true, message: 'Notification deleted.' });
});

/* ========================================================= reports ======= */

/* GET /api/admin/reports -------------------------------------------------- */
const reports = asyncHandler(async (req, res) => {
  const [clientsByMonth, projectsByType, projectStatus, bookingStatus, ratingBuckets, topClients, totals] = await Promise.all([
    query(`SELECT TO_CHAR(created_at, 'YYYY-MM') AS month, COUNT(*) count
           FROM users WHERE role = 'client'
           GROUP BY month ORDER BY month ASC LIMIT 12`),
    query('SELECT project_type, COUNT(*) count FROM projects GROUP BY project_type ORDER BY count DESC LIMIT 8'),
    query('SELECT status, COUNT(*) count FROM projects GROUP BY status ORDER BY count DESC'),
    query('SELECT status, COUNT(*) count FROM bookings GROUP BY status ORDER BY count DESC'),
    query('SELECT rating, COUNT(*) count FROM feedback GROUP BY rating ORDER BY rating ASC'),
    query(`SELECT u.id, u.name, u.email, COUNT(p.id) project_count
           FROM users u LEFT JOIN projects p ON p.client_id = u.id
           WHERE u.role = 'client'
           GROUP BY u.id, u.name, u.email
           ORDER BY project_count DESC, u.id DESC LIMIT 10`),
    get(`SELECT
           (SELECT COUNT(*) FROM users WHERE role='client') AS clients,
           (SELECT COUNT(*) FROM projects) AS projects,
           (SELECT COUNT(*) FROM projects WHERE status='Completed') AS completed,
           (SELECT COUNT(*) FROM bookings) AS bookings,
           (SELECT COUNT(*) FROM appointments) AS appointments,
           (SELECT COUNT(*) FROM documents) AS documents,
           (SELECT COUNT(*) FROM designs) AS designs,
           (SELECT COUNT(*) FROM queries) AS queries,
           (SELECT COUNT(*) FROM contact_messages) AS messages,
           (SELECT COUNT(*) FROM feedback) AS feedback,
           (SELECT ROUND(AVG(rating),1) FROM feedback) AS avg_rating`)
  ]);

  res.json({
    success: true,
    data: { clientsByMonth, projectsByType, projectStatus, bookingStatus, ratingBuckets, topClients, totals }
  });
});

/* ======================================================== settings ======= */

/* GET /api/admin/settings ------------------------------------------------- */
const getSettings = asyncHandler(async (req, res) => {
  const admin = await get(
    'SELECT id, name, email, phone, address, city, state, profile_image, created_at FROM users WHERE id = ?',
    [req.user.id]
  );

  res.json({
    success: true,
    data: {
      admin,
      // Company details come from config/company.js (.env) — read-only here so
      // no one can hard-code a phone number into the database by accident.
      company: {
        companyName: company.companyName,
        tagline: company.tagline,
        phone: company.phone,
        email: company.email,
        address: company.address,
        mapUrl: company.mapUrl,
        workingHours: company.workingHours
      },
      isProd: process.env.NODE_ENV === 'production'
    }
  });
});

/* PUT /api/admin/settings ------------------------------------------------- */
const updateSettings = asyncHandler(async (req, res) => {
  const name = str(req.body.name, 255);
  if (!name) throw new ApiError(400, 'Please enter your name.');

  await execute(
    'UPDATE users SET name = ?, phone = ?, address = ?, city = ?, state = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [name, str(req.body.phone, 50), str(req.body.address), str(req.body.city, 100), str(req.body.state, 100), req.user.id]
  );

  res.json({ success: true, message: 'Settings saved.' });
});

/* PUT /api/admin/settings/password ---------------------------------------- */
const changePassword = asyncHandler(async (req, res) => {
  const current = req.body.current_password;
  const next = req.body.new_password;

  if (!current) throw new ApiError(400, 'Please enter your current password.');

  const row = await get('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  const ok = await authService.verifyPassword(current, row.password_hash);
  if (!ok) throw new ApiError(400, 'Your current password is incorrect.');

  authService.assertPasswordStrength(next); // throws 400 with the policy message
  const hash = await authService.hashPassword(next);
  await execute('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [hash, req.user.id]);

  await notify(req.user.id, {
    title: 'Password changed',
    message: 'Your administrator password was updated.',
    type: 'account',
    link: '/admin/settings'
  });

  res.json({ success: true, message: 'Password updated.' });
});

module.exports = {
  dashboard,
  listClients,
  getClient,
  updateClient,
  listProjects,
  getProject,
  createProject,
  updateProject,
  deleteProject,
  listBookings,
  actOnBooking,
  listAppointments,
  createAppointment,
  updateAppointment,
  deleteAppointment,
  listUpdates,
  createUpdate,
  updateUpdate,
  deleteUpdate,
  listDesigns,
  listDocuments,
  uploadDesign,
  uploadDocument,
  deleteDesign,
  deleteDocument,
  listFeedback,
  updateFeedback,
  listQueries,
  getQuery,
  respondToQuery,
  listContactMessages,
  updateContactMessage,
  deleteContactMessage,
  listNotifications,
  createNotification,
  deleteNotification,
  reports,
  getSettings,
  updateSettings,
  changePassword
};
