'use strict';

/** /api/bookings — create (client) + list own (client). */

const router = require('express').Router();
const { body } = require('express-validator');

const { validate } = require('../middleware/validationMiddleware');
const { requireAuth } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const ctrl = require('../controllers/bookingController');

router.post(
  '/',
  requireAuth,
  requireRole('client'),
  validate(
    body('project_type').trim().notEmpty().withMessage('Please choose a project type.').isLength({ max: 100 }),
    body('project_location').trim().notEmpty().withMessage('Please enter the project location.').isLength({ max: 255 }),
    body('preferred_date')
      .notEmpty().withMessage('Please choose a preferred date.')
      .isISO8601().withMessage('Please choose a valid date.'),
    body('preferred_time')
      .notEmpty().withMessage('Please choose a preferred time.')
      .matches(/^\d{2}:\d{2}$/).withMessage('Please choose a valid time.'),
    body('budget').optional({ values: 'falsy' }).trim().isLength({ max: 100 }),
    body('description').optional({ values: 'falsy' }).trim().isLength({ max: 5000 }),
    body('additional_requirements').optional({ values: 'falsy' }).trim().isLength({ max: 5000 })
  ),
  ctrl.createBooking
);

module.exports = router;
