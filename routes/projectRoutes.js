'use strict';

/**
 * /api/documents · /api/designs — protected file endpoints.
 *
 * The uploads directory is NOT served statically. Every read goes through
 * these handlers, which verify that the requester owns the project the file
 * belongs to (admins may read all files).
 */

const router = require('express').Router();
const { requireAuth } = require('../middleware/authMiddleware');
const ctrl = require('../controllers/projectController');

// Scoped to the two file prefixes ONLY. This router is mounted on the bare
// `/api` path, so a plain `router.use(requireAuth)` would also guard every
// public endpoint mounted after it (/api/projects, /api/contact, …).
router.use(['/documents', '/designs'], requireAuth);

router.get('/documents/:id/download', ctrl.downloadDocument);
router.get('/designs/:id/file', ctrl.viewDesign);

module.exports = router;
