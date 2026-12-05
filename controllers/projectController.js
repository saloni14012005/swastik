'use strict';

/**
 * Project-facing endpoints used by the CLIENT portal:
 *   projects, project detail, updates, designs, documents (+ protected files)
 *
 * Object-level authorisation happens here: every query filters by
 * `client_id = session user id`, so one client can never read another
 * client's project — even by guessing ids.
 *
 * The admin counterparts (CRUD) live in adminController.js.
 */

const { query, get } = require('../config/database');
const { asyncHandler, ApiError } = require('../middleware/errorMiddleware');
const { resolveStoredFile, mimeTypeFor } = require('../services/fileService');

/** Returns the project only when it belongs to the signed-in client. */
async function ownProject(projectId, userId) {
  const project = await get(
    'SELECT * FROM projects WHERE id = ? AND client_id = ?',
    [projectId, userId]
  );
  if (!project) throw new ApiError(404, 'The requested project could not be found.');
  return project;
}

/* GET /api/client/projects ------------------------------------------------ */
const listProjects = asyncHandler(async (req, res) => {
  const projects = await query(
    `SELECT id, project_name, project_type, location, architect, start_date, expected_completion,
            status, progress, budget, description, cover_image, created_at, updated_at
     FROM projects WHERE client_id = ? ORDER BY CASE status
              WHEN 'Completed' THEN 1 WHEN 'Interior' THEN 2 WHEN 'Construction' THEN 3
              WHEN 'Approval' THEN 4 WHEN 'Design' THEN 5 WHEN 'Planning' THEN 6 ELSE 7
            END, id DESC`,
    [req.user.id]
  );

  const active = projects.filter((p) => p.status !== 'Completed').length;
  const completed = projects.filter((p) => p.status === 'Completed').length;

  res.json({ success: true, data: { projects, summary: { active, completed, total: projects.length } } });
});

/* GET /api/client/projects/:id ------------------------------------------- */
const getProject = asyncHandler(async (req, res) => {
  const projectId = Number(req.params.id);
  if (!Number.isInteger(projectId) || projectId <= 0) {
    throw new ApiError(404, 'The requested project could not be found.');
  }

  const project = await ownProject(projectId, req.user.id);

  const [updates, designs, documents] = await Promise.all([
    query(
      'SELECT id, title, description, progress, status, image, created_at FROM project_updates WHERE project_id = ? ORDER BY created_at DESC, id DESC',
      [projectId]
    ),
    query(
      'SELECT id, title, description, file_path, file_type, file_size, uploaded_at FROM designs WHERE project_id = ? ORDER BY uploaded_at DESC, id DESC',
      [projectId]
    ),
    query(
      'SELECT id, title, description, file_path, file_type, file_size, uploaded_at FROM documents WHERE project_id = ? ORDER BY uploaded_at DESC, id DESC',
      [projectId]
    )
  ]);

  res.json({ success: true, data: { project, updates, designs, documents } });
});

/* GET /api/client/updates ------------------------------------------------- */
const listUpdates = asyncHandler(async (req, res) => {
  const updates = await query(
    `SELECT pu.id, pu.title, pu.description, pu.progress, pu.status, pu.image, pu.created_at,
            p.id AS project_id, p.project_name
     FROM project_updates pu
     JOIN projects p ON p.id = pu.project_id
     WHERE p.client_id = ?
     ORDER BY pu.created_at DESC, pu.id DESC
     LIMIT 60`,
    [req.user.id]
  );

  res.json({ success: true, data: { updates } });
});

/* GET /api/client/designs ------------------------------------------------- */
const listDesigns = asyncHandler(async (req, res) => {
  const designs = await query(
    `SELECT d.id, d.title, d.description, d.file_path, d.file_type, d.file_size, d.uploaded_at,
            p.id AS project_id, p.project_name
     FROM designs d
     JOIN projects p ON p.id = d.project_id
     WHERE p.client_id = ?
     ORDER BY d.uploaded_at DESC, d.id DESC`,
    [req.user.id]
  );

  res.json({ success: true, data: { designs } });
});

/* GET /api/client/documents ---------------------------------------------- */
const listDocuments = asyncHandler(async (req, res) => {
  const documents = await query(
    `SELECT d.id, d.title, d.description, d.file_path, d.file_type, d.file_size, d.uploaded_at,
            p.id AS project_id, p.project_name
     FROM documents d
     JOIN projects p ON p.id = d.project_id
     WHERE p.client_id = ?
     ORDER BY d.uploaded_at DESC, d.id DESC`,
    [req.user.id]
  );

  res.json({ success: true, data: { documents } });
});

/* GET /api/documents/:id/download  (protected) ---------------------------- */
const downloadDocument = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const doc = await get(
    `SELECT d.*, p.client_id, p.project_name FROM documents d
     JOIN projects p ON p.id = d.project_id WHERE d.id = ?`,
    [id]
  );
  if (!doc) throw new ApiError(404, 'The requested document could not be found.');

  // Admin can read everything; a client only their own project's documents.
  if (req.user.role !== 'admin' && doc.client_id !== req.user.id) {
    throw new ApiError(404, 'The requested document could not be found.'); // 404, not 403: existence stays unknown
  }

  const abs = resolveStoredFile(doc.file_path);
  res.download(abs, sanitizeFilename(doc.title, doc.file_path), (err) => {
    if (err && !res.headersSent) throw new ApiError(500, 'Unable to download this document.');
  });
});

/* GET /api/designs/:id/file  (protected) ---------------------------------- */
const viewDesign = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const design = await get(
    `SELECT d.*, p.client_id FROM designs d
     JOIN projects p ON p.id = d.project_id WHERE d.id = ?`,
    [id]
  );
  if (!design) throw new ApiError(404, 'The requested design could not be found.');

  if (req.user.role !== 'admin' && design.client_id !== req.user.id) {
    throw new ApiError(404, 'The requested design could not be found.');
  }

  const abs = resolveStoredFile(design.file_path);
  res.setHeader('Content-Type', mimeTypeFor(abs));
  res.setHeader('Content-Disposition', `inline; filename="${sanitizeFilename(design.title, design.file_path)}"`);
  res.sendFile(abs);
});

/** Safe download filename derived from the DB title, never the raw path. */
function sanitizeFilename(title, storedPath) {
  const ext = require('path')
    .extname(String(storedPath).replace(/[?#].*$/, ''))
    .replace(/[^.a-z0-9]/gi, '');
  const base = String(title || 'file')
    .replace(/[^a-z0-9 _.-]/gi, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);
  return `${base || 'file'}${ext}`;
}

module.exports = {
  listProjects,
  getProject,
  listUpdates,
  listDesigns,
  listDocuments,
  downloadDocument,
  viewDesign,
  ownProject
};
