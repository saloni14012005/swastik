'use strict';

/**
 * /api/client — endpoints available ONLY to the authenticated client.
 * Every handler filters by session identity (never by a client-supplied id).
 */

const router = require('express').Router();
const { body } = require('express-validator');

const { validate } = require('../middleware/validationMiddleware');
const { requireAuth } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

const clientCtrl = require('../controllers/clientController');
const projectCtrl = require('../controllers/projectController');
const bookingCtrl = require('../controllers/bookingController');
const appointmentCtrl = require('../controllers/appointmentController');
const feedbackCtrl = require('../controllers/feedbackController');
const queryCtrl = require('../controllers/queryController');

router.use(requireAuth, requireRole('client'));

/* profile ------------------------------------------------------------- */
router.get('/profile', clientCtrl.getProfile);
router.put(
  '/profile',
  validate(
    body('name').trim().notEmpty().withMessage('Please enter your name.').isLength({ max: 255 }),
    body('phone').optional({ values: 'falsy' }).trim().isLength({ max: 50 }),
    body('address').optional({ values: 'falsy' }).trim(),
    body('city').optional({ values: 'falsy' }).trim().isLength({ max: 100 }),
    body('state').optional({ values: 'falsy' }).trim().isLength({ max: 100 })
  ),
  clientCtrl.updateProfile
);

/* projects ------------------------------------------------------------- */
router.get('/projects', projectCtrl.listProjects);
router.get('/projects/:id', projectCtrl.getProject);
router.get('/updates', projectCtrl.listUpdates);
router.get('/designs', projectCtrl.listDesigns);
router.get('/documents', projectCtrl.listDocuments);

/* bookings ------------------------------------------------------------- */
router.get('/bookings', bookingCtrl.listOwnBookings);

/* appointments --------------------------------------------------------- */
router.get('/appointments', appointmentCtrl.listOwnAppointments);

/* feedback ------------------------------------------------------------- */
router.get('/feedback', feedbackCtrl.listOwnFeedback);
router.post(
  '/feedback',
  validate(
    body('project_id').isInt({ min: 1 }).withMessage('Please choose a project.'),
    body('rating').isInt({ min: 1, max: 5 }).withMessage('Please choose a rating between 1 and 5.'),
    body('message').trim().notEmpty().withMessage('Please share a few words.').isLength({ max: 5000 })
  ),
  feedbackCtrl.createFeedback
);

/* queries -------------------------------------------------------------- */
router.get('/queries', queryCtrl.listOwnQueries);
router.get('/queries/:id', queryCtrl.getOwnQuery);
router.post(
  '/queries',
  validate(
    body('subject').trim().notEmpty().withMessage('Please enter a subject.').isLength({ max: 255 }),
    body('message').trim().notEmpty().withMessage('Please enter your message.').isLength({ max: 5000 })
  ),
  queryCtrl.createQuery
);

module.exports = router;
