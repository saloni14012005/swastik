'use strict';

/**
 * Notification controller — shared inbox for clients and admins.
 * Every endpoint only ever touches `user_id = session user id`.
 */

const { query, execute, get } = require('../config/database');
const { asyncHandler, ApiError } = require('../middleware/errorMiddleware');

/* GET /api/notifications -------------------------------------------------- */
const list = asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 40, 1), 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const only = req.query.filter === 'unread' ? 'AND is_read = 0' : '';

  const items = await query(
    `SELECT id, title, message, type, is_read, link, created_at
     FROM notifications
     WHERE user_id = ? ${only}
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    [req.user.id, limit, offset]
  );

  const counts = await get(
    'SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE is_read = 0) AS unread FROM notifications WHERE user_id = ?',
    [req.user.id]
  );

  res.json({
    success: true,
    data: {
      notifications: items,
      total: Number(counts.total),
      unread: Number(counts.unread)
    }
  });
});

/* GET /api/notifications/unread-count ------------------------------------- */
const unreadCount = asyncHandler(async (req, res) => {
  const row = await get(
    'SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0',
    [req.user.id]
  );
  res.json({ success: true, data: { count: Number(row.c) } });
});

/* POST /api/notifications/:id/read ---------------------------------------- */
const markRead = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(404, 'Notification not found.');

  const result = await execute(
    'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
    [id, req.user.id]
  );
  if (!result.affectedRows) throw new ApiError(404, 'Notification not found.');

  res.json({ success: true, message: 'Marked as read.', data: {} });
});

/* POST /api/notifications/read-all ---------------------------------------- */
const markAllRead = asyncHandler(async (req, res) => {
  const result = await execute(
    'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0',
    [req.user.id]
  );
  res.json({
    success: true,
    message: `${result.affectedRows} notification(s) marked as read.`,
    data: { updated: result.affectedRows }
  });
});

module.exports = { list, unreadCount, markRead, markAllRead };
