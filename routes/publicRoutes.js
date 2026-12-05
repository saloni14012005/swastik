'use strict';

/**
 * Public API — project gallery + contact enquiries + published testimonials.
 */

const router = require('express').Router();
const { body } = require('express-validator');

const { validate } = require('../middleware/validationMiddleware');
const ctrl = require('../controllers/publicController');

router.get('/projects', ctrl.listProjects);
router.get('/testimonials', ctrl.listTestimonials);

router.post(
  '/contact',
  validate(
    body('name').trim().notEmpty().withMessage('Please enter your name.').isLength({ max: 255 }),
    body('email')
      .trim()
      .notEmpty().withMessage('Please enter your email address.')
      .isEmail().withMessage('Please enter a valid email address.')
      .normalizeEmail(),
    body('phone').optional({ values: 'falsy' }).trim().isLength({ max: 50 }),
    body('subject').trim().notEmpty().withMessage('Please enter a subject.').isLength({ max: 255 }),
    body('message').trim().notEmpty().withMessage('Please enter a message.').isLength({ max: 5000 })
  ),
  ctrl.submitContact
);

module.exports = router;
