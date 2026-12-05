'use strict';

/**
 * Notification service — every business event that a user should know about
 * goes through here so notifications stay consistent (one table, one shape).
 *
 * `type` values: booking | appointment | project | update | design |
 *                document | query | feedback | account | system
 */

const { execute } = require('../config/database');

async function notify(userId, { title, message, type = 'system', link = '#' }) {
  if (!userId) return null;
  const result = await execute(
    'INSERT INTO notifications (user_id, title, message, type, link) VALUES (?, ?, ?, ?, ?)',
    [userId, title, message || '', type, link || '#']
  );
  return result.insertId;
}

/** Notify every admin account (new booking, new query, new feedback, …). */
async function notifyAdmins(payload) {
  const admins = await require('../config/database').query(
    "SELECT id FROM users WHERE role = 'admin' AND is_active = 1"
  );
  await Promise.all(admins.map((a) => notify(a.id, payload)));
}

module.exports = { notify, notifyAdmins };
