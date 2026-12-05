'use strict';

/** Feedback — clients submit ratings for projects they actually own. */

const { query, execute, get } = require('../config/database');
const { asyncHandler, ApiError } = require('../middleware/errorMiddleware');
const { notifyAdmins } = require('../services/notificationService');

/* GET /api/client/feedback ------------------------------------------------ */
const listOwnFeedback = asyncHandler(async (req, res) => {
  const feedback = await query(
    `SELECT f.id, f.rating, f.message, f.status, f.created_at,
            p.id AS project_id, p.project_name
     FROM feedback f
     LEFT JOIN projects p ON p.id = f.project_id
     WHERE f.client_id = ?
     ORDER BY f.created_at DESC, f.id DESC`,
    [req.user.id]
  );

  res.json({ success: true, data: { feedback } });
});

/* POST /api/client/feedback ---------------------------------------------- */
const createFeedback = asyncHandler(async (req, res) => {
  const { project_id, rating, message } = req.body;

  const ratingNum = Number(rating);
  if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    throw new ApiError(400, 'Please choose a rating between 1 and 5.');
  }
  if (!message || !String(message).trim()) {
    throw new ApiError(400, 'Please share a few words about your experience.');
  }

  const projectId = Number(project_id);
  if (!Number.isInteger(projectId) || projectId <= 0) {
    throw new ApiError(400, 'Please choose a project.');
  }

  // Ownership: the project must belong to THIS client.
  const project = await get('SELECT id, project_name FROM projects WHERE id = ? AND client_id = ?', [
    projectId,
    req.user.id
  ]);
  if (!project) throw new ApiError(404, 'The requested project could not be found.');

  const result = await execute(
    'INSERT INTO feedback (client_id, project_id, rating, message, status) VALUES (?,?,?,?,?)',
    [req.user.id, projectId, ratingNum, String(message).trim(), 'Reviewed']
  );

  await notifyAdmins({
    title: 'New feedback received',
    message: `${req.user.name} submitted feedback for "${project.project_name || 'a project'}" (${ratingNum}/5).`,
    type: 'feedback',
    link: '/admin/feedback'
  });

  res.status(201).json({
    success: true,
    message: 'Thank you — your feedback has been submitted.',
    data: { id: result.insertId, status: 'Reviewed' }
  });
});

module.exports = { listOwnFeedback, createFeedback };
