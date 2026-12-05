'use strict';

/**
 * Public controller — content the anonymous website needs.
 *
 * Only non-sensitive columns are returned: the public gallery never exposes
 * client identities, budgets or internal notes.
 */

const { query, execute } = require('../config/database');
const { asyncHandler } = require('../middleware/errorMiddleware');
const emailService = require('../services/emailService');

/**
 * Privacy helper — public testimonials never expose a full client name.
 * "Rahul Sharma" → "Rahul S." ; a single word stays as-is.
 */
function publicDisplayName(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Client';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

/* GET /api/projects?category=Residential ---------------------------------- */
const listProjects = asyncHandler(async (req, res) => {
  const category = String(req.query.category || '').trim();

  const params = [];
  let sql =
    'SELECT id, project_name, project_type, location, description, cover_image, status, progress ' +
    'FROM projects';

  if (category && category !== 'All') {
    sql += ' WHERE project_type = ?';
    params.push(category);
  }
  sql += ' ORDER BY id DESC LIMIT 24';

  const projects = await query(sql, params);
  res.json({ success: true, data: { projects } });
});

/* GET /api/testimonials ---------------------------------------------------- */
/**
 * Client feedback that an admin has explicitly published (status = 'Published').
 * Only the rating, message, date, a masked first name and the project type
 * leave the server — no emails, no client ids, no project names or budgets.
 */
const listTestimonials = asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 9, 1), 24);

  const rows = await query(
    `SELECT f.id, f.rating, f.message, f.created_at,
            u.name AS client_name, p.project_type
     FROM feedback f
     JOIN users u ON u.id = f.client_id
     LEFT JOIN projects p ON p.id = f.project_id
     WHERE f.status = 'Published'
     ORDER BY f.created_at DESC, f.id DESC
     LIMIT ?`,
    [limit]
  );

  const testimonials = rows.map((row) => ({
    id: row.id,
    rating: Number(row.rating),
    message: String(row.message || '').trim(),
    client_name: publicDisplayName(row.client_name),
    project_type: row.project_type || null,
    created_at: row.created_at
  }));

  res.json({ success: true, data: { testimonials } });
});

/* POST /api/contact ------------------------------------------------------- */
const submitContact = asyncHandler(async (req, res) => {
  const { name, email, phone, subject, message } = req.body;

  await execute(
    'INSERT INTO contact_messages (name, email, phone, subject, message) VALUES (?,?,?,?,?)',
    [name, email, phone || null, subject, message]
  );

  // Fire-and-forget: an SMTP problem must never fail the enquiry itself.
  emailService.sendContactAcknowledgement({ to: email, name, subject });

  res.status(201).json({
    success: true,
    message: 'Thank you — your message has been received. We will get back to you shortly.',
    data: {}
  });
});

module.exports = { listProjects, listTestimonials, submitContact };
