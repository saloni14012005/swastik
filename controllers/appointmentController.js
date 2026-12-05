'use strict';

/**
 * Appointment controller — shared by both portals.
 *   GET  /api/client/appointments  (client — own appointments)
 *   Admin CRUD lives in adminController.js but reuses `findConflict()`.
 */

const { query, execute, get } = require('../config/database');
const { asyncHandler, ApiError } = require('../middleware/errorMiddleware');

/* GET /api/client/appointments ------------------------------------------- */
const listOwnAppointments = asyncHandler(async (req, res) => {
  const appointments = await query(
    `SELECT a.id, a.date, a.time, a.purpose, a.meeting_type, a.status, a.created_at, a.updated_at,
            b.project_type AS booking_project_type
     FROM appointments a
     LEFT JOIN bookings b ON b.id = a.booking_id
     WHERE a.client_id = ?
     ORDER BY a.date DESC, a.time DESC, a.id DESC`,
    [req.user.id]
  );

  const upcoming = appointments
    .filter((a) => ['Pending', 'Confirmed', 'Rescheduled'].includes(a.status))
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  res.json({ success: true, data: { appointments, upcoming: upcoming[0] || null } });
});

/**
 * Conflict detection: same date + same time already booked by ANOTHER
 * appointment (excluding the row being edited).
 */
async function findConflict({ date, time, excludeId = null }) {
  const params = [date, time];
  let sql = 'SELECT id FROM appointments WHERE date = ? AND time = ? AND status IN (?, ?, ?)';
  params.push('Pending', 'Confirmed', 'Rescheduled');

  if (excludeId) {
    sql += ' AND id != ?';
    params.push(excludeId);
  }
  sql += ' LIMIT 1';

  return get(sql, params);
}

async function assertNoConflict({ date, time, excludeId = null }) {
  const clash = await findConflict({ date, time, excludeId });
  if (clash) {
    throw new ApiError(409, 'That date and time already has an appointment scheduled.');
  }
}

module.exports = { listOwnAppointments, findConflict, assertNoConflict };
