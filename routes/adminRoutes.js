'use strict';

/**
 * /api/admin — the administration API.
 *
 * EVERY route in this file sits behind requireAuth + requireRole('admin'),
 * so a client session can never reach them (401 unauthenticated, 403 when a
 * signed-in client tries).
 *
 * File uploads use the shared multer gates from middleware/uploadMiddleware
 * (extension + MIME whitelist, size limit, generated filenames).
 */

const router = require('express').Router();
const { body } = require('express-validator');

const { validate } = require('../middleware/validationMiddleware');
const { requireAuth } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { uploadDesign, uploadDocument } = require('../middleware/uploadMiddleware');

const ctrl = require('../controllers/adminController');

/* Everything below is admin-only. */
router.use(requireAuth, requireRole('admin'));

/* dashboard / reports ---------------------------------------------------- */
router.get('/dashboard', ctrl.dashboard);
router.get('/reports', ctrl.reports);

/* clients ---------------------------------------------------------------- */
router.get('/clients', ctrl.listClients);
router.get('/clients/:id', ctrl.getClient);
router.put(
  '/clients/:id',
  validate(
    body('name').optional({ values: 'falsy' }).trim().notEmpty().withMessage('Please enter a name.').isLength({ max: 255 }),
    body('phone').optional({ values: 'falsy' }).trim().isLength({ max: 50 }),
    body('city').optional({ values: 'falsy' }).trim().isLength({ max: 100 }),
    body('state').optional({ values: 'falsy' }).trim().isLength({ max: 100 })
  ),
  ctrl.updateClient
);

/* projects --------------------------------------------------------------- */
router.get('/projects', ctrl.listProjects);
router.post(
  '/projects',
  validate(
    body('project_name').trim().notEmpty().withMessage('Please enter a project name.').isLength({ max: 255 }),
    body('project_type').trim().notEmpty().withMessage('Please enter a project type.').isLength({ max: 100 }),
    body('location').trim().notEmpty().withMessage('Please enter the project location.').isLength({ max: 255 }),
    body('progress').optional({ values: 'falsy' }).isInt({ min: 0, max: 100 }).withMessage('Progress must be between 0 and 100.')
  ),
  ctrl.createProject
);
router.get('/projects/:id', ctrl.getProject);
router.put('/projects/:id', ctrl.updateProject);
router.delete('/projects/:id', ctrl.deleteProject);

/* bookings --------------------------------------------------------------- */
router.get('/bookings', ctrl.listBookings);
router.put('/bookings/:id/action', ctrl.actOnBooking);

/* appointments ----------------------------------------------------------- */
router.get('/appointments', ctrl.listAppointments);
router.post(
  '/appointments',
  validate(
    body('date').notEmpty().withMessage('Please choose a date.').isISO8601().withMessage('Please choose a valid date.'),
    body('time').notEmpty().withMessage('Please choose a time.').matches(/^\d{2}:\d{2}$/).withMessage('Please choose a valid time.'),
    body('purpose').trim().notEmpty().withMessage('Please enter the purpose.').isLength({ max: 255 })
  ),
  ctrl.createAppointment
);
router.put('/appointments/:id', ctrl.updateAppointment);
router.delete('/appointments/:id', ctrl.deleteAppointment);

/* project updates -------------------------------------------------------- */
router.get('/updates', ctrl.listUpdates);
router.post(
  '/updates',
  validate(
    body('title').trim().notEmpty().withMessage('Please enter a title.').isLength({ max: 255 }),
    body('description').trim().notEmpty().withMessage('Please describe the update.'),
    body('progress').optional({ values: 'falsy' }).isInt({ min: 0, max: 100 }).withMessage('Progress must be between 0 and 100.')
  ),
  ctrl.createUpdate
);
router.put('/updates/:id', ctrl.updateUpdate);
router.delete('/updates/:id', ctrl.deleteUpdate);

/* designs / documents (protected uploads) -------------------------------- */
router.get('/designs', ctrl.listDesigns);
router.post('/designs', uploadDesign.single('file'), ctrl.uploadDesign);
router.delete('/designs/:id', ctrl.deleteDesign);

router.get('/documents', ctrl.listDocuments);
router.post('/documents', uploadDocument.single('file'), ctrl.uploadDocument);
router.delete('/documents/:id', ctrl.deleteDocument);

/* feedback --------------------------------------------------------------- */
router.get('/feedback', ctrl.listFeedback);
router.put('/feedback/:id', ctrl.updateFeedback);

/* client queries --------------------------------------------------------- */
router.get('/queries', ctrl.listQueries);
router.get('/queries/:id', ctrl.getQuery);
router.put(
  '/queries/:id/respond',
  validate(body('response').trim().notEmpty().withMessage('Please write a response before sending.')),
  ctrl.respondToQuery
);

/* contact messages ------------------------------------------------------- */
router.get('/contact-messages', ctrl.listContactMessages);
router.put('/contact-messages/:id', ctrl.updateContactMessage);
router.delete('/contact-messages/:id', ctrl.deleteContactMessage);

/* notifications ---------------------------------------------------------- */
router.get('/notifications', ctrl.listNotifications);
router.post(
  '/notifications',
  validate(
    body('title').trim().notEmpty().withMessage('Please enter a title.').isLength({ max: 255 }),
    body('message').trim().notEmpty().withMessage('Please enter a message.').isLength({ max: 2000 })
  ),
  ctrl.createNotification
);
router.delete('/notifications/:id', ctrl.deleteNotification);

/* settings --------------------------------------------------------------- */
router.get('/settings', ctrl.getSettings);
router.put('/settings', ctrl.updateSettings);
router.put(
  '/settings/password',
  validate(
    body('new_password').notEmpty().withMessage('Please choose a new password.'),
    body('current_password').notEmpty().withMessage('Please enter your current password.')
  ),
  ctrl.changePassword
);

module.exports = router;
