'use strict';

/** Queries — clients ask, admins respond; the thread stays on record. */

const { query, execute, get } = require('../config/database');
const { asyncHandler, ApiError } = require('../middleware/errorMiddleware');
const { notifyAdmins } = require('../services/notificationService');

/* GET /api/client/queries ------------------------------------------------- */
const listOwnQueries = asyncHandler(async (req, res) => {
  const queries = await query(
    `SELECT id, subject, message, status, admin_response, responded_at, created_at, updated_at
     FROM queries WHERE client_id = ? ORDER BY created_at DESC, id DESC`,
    [req.user.id]
  );

  res.json({ success: true, data: { queries } });
});

/* POST /api/client/queries ------------------------------------------------ */
const createQuery = asyncHandler(async (req, res) => {
  const { subject, message } = req.body;

  if (!subject || !String(subject).trim()) {
    throw new ApiError(400, 'Please enter a subject.');
  }
  if (!message || !String(message).trim()) {
    throw new ApiError(400, 'Please enter your message.');
  }

  const result = await execute(
    'INSERT INTO queries (client_id, name, email, phone, subject, message, status) VALUES (?,?,?,?,?,?,?)',
    [
      req.user.id,
      req.user.name,
      req.user.email,
      req.user.phone || null,
      String(subject).trim().slice(0, 255),
      String(message).trim(),
      'New'
    ]
  );

  await notifyAdmins({
    title: 'New client query',
    message: `${req.user.name} asked: "${String(subject).trim().slice(0, 80)}"`,
    type: 'query',
    link: '/admin/queries'
  });

  res.status(201).json({
    success: true,
    message: 'Your query has been sent. We will respond as soon as possible.',
    data: { id: result.insertId, status: 'New' }
  });
});

/* GET /api/client/queries/:id — verify ownership -------------------------- */
const getOwnQuery = asyncHandler(async (req, res) => {
  const item = await get('SELECT * FROM queries WHERE id = ? AND client_id = ?', [
    Number(req.params.id),
    req.user.id
  ]);
  if (!item) throw new ApiError(404, 'The requested query could not be found.');
  res.json({ success: true, data: { query: item } });
});

module.exports = { listOwnQueries, createQuery, getOwnQuery };
