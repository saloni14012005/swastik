'use strict';

/**
 * Booking controller — consultation/design booking requests.
 *   POST /api/bookings          (client)
 *   GET  /api/client/bookings   (client — own records only)
 *
 * Admin actions (confirm/reject/reschedule/…) live in adminController.js.
 */

const { query, execute, get } = require('../config/database');
const { asyncHandler, ApiError } = require('../middleware/errorMiddleware');
const { notifyAdmins } = require('../services/notificationService');
const emailService = require('../services/emailService');

/** A booking date must be today or later (server-side check). */
function isFutureDate(dateString) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return false;
  const d = new Date(`${dateString}T23:59:59`);
  if (Number.isNaN(d.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d.getTime() >= today.getTime();
}

/* POST /api/bookings ------------------------------------------------------ */
const createBooking = asyncHandler(async (req, res) => {
  const {
    project_type,
    project_location,
    preferred_date,
    preferred_time,
    budget,
    description,
    additional_requirements
  } = req.body;

  if (!project_type || !String(project_type).trim()) {
    throw new ApiError(400, 'Please choose a project type.');
  }
  if (!project_location || !String(project_location).trim()) {
    throw new ApiError(400, 'Please enter the project location.');
  }
  if (!preferred_date || !isFutureDate(preferred_date)) {
    throw new ApiError(400, 'Please choose a valid date — bookings cannot be in the past.');
  }
  if (!preferred_time || !/^\d{2}:\d{2}$/.test(preferred_time)) {
    throw new ApiError(400, 'Please choose a preferred time.');
  }

  // Duplicate protection: one pending request per client/day/time.
  const duplicate = await get(
    `SELECT id FROM bookings
     WHERE client_id = ? AND preferred_date = ? AND preferred_time = ? AND status = 'Pending'
     LIMIT 1`,
    [req.user.id, preferred_date, preferred_time]
  );
  if (duplicate) {
    throw new ApiError(409, 'You already have a pending booking for that date and time.');
  }

  const result = await execute(
    `INSERT INTO bookings
       (client_id, client_name, client_email, client_phone, project_type, project_location,
        preferred_date, preferred_time, budget, description, additional_requirements, status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?, 'Pending')`,
    [
      req.user.id,
      req.user.name,
      req.user.email,
      req.user.phone || null,
      String(project_type).trim(),
      String(project_location).trim(),
      preferred_date,
      preferred_time,
      budget || null,
      description || null,
      additional_requirements || null
    ]
  );

  await notifyAdmins({
    title: 'New booking received',
    message: `${req.user.name} requested a ${project_type} consultation on ${preferred_date} at ${preferred_time}.`,
    type: 'booking',
    link: '/admin/bookings'
  });

  // Fire-and-forget — SMTP must never delay or fail the booking itself.
  emailService.sendBookingReceived({
    to: req.user.email,
    name: req.user.name,
    booking: {
      project_type: String(project_type).trim(),
      project_location: String(project_location).trim(),
      preferred_date,
      preferred_time,
      budget
    }
  });

  res.status(201).json({
    success: true,
    message: 'Your booking request has been submitted successfully.',
    data: { id: result.insertId, status: 'Pending' }
  });
});

/* GET /api/client/bookings ------------------------------------------------ */
const listOwnBookings = asyncHandler(async (req, res) => {
  const bookings = await query(
    `SELECT id, project_type, project_location, preferred_date, preferred_time, budget,
            description, additional_requirements, status, admin_notes, created_at, updated_at
     FROM bookings WHERE client_id = ? ORDER BY preferred_date DESC, id DESC`,
    [req.user.id]
  );

  res.json({ success: true, data: { bookings } });
});

module.exports = { createBooking, listOwnBookings, isFutureDate };
