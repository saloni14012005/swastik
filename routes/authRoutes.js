'use strict';

/**
 * /api/auth — public authentication endpoints + the session probe (/me).
 *
 * Validation chains are passed ONLY to `validate(...)`, which runs them and
 * short-circuits with a 400 JSON response when anything fails.
 */

const router = require('express').Router();
const { body } = require('express-validator');

const { validate, PASSWORD_REGEX } = require('../middleware/validationMiddleware');
const { requireGuest, requireAuth } = require('../middleware/authMiddleware');
const ctrl = require('../controllers/authController');

router.post(
  '/register',
  requireGuest,
  validate(
    body('name')
      .trim()
      .notEmpty().withMessage('Please enter your full name.')
      .isLength({ max: 255 }).withMessage('Name is too long.'),
    body('email')
      .trim()
      .notEmpty().withMessage('Please enter your email address.')
      .isEmail().withMessage('Please enter a valid email address.')
      .normalizeEmail(),
    body('phone')
      .optional({ values: 'falsy' })
      .trim()
      .isLength({ max: 50 }).withMessage('Phone number is too long.'),
    body('password')
      .notEmpty().withMessage('Please choose a password.')
      .matches(PASSWORD_REGEX)
      .withMessage(
        'Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number and a special character.'
      ),
    body('address').optional({ values: 'falsy' }).trim(),
    body('city').optional({ values: 'falsy' }).trim().isLength({ max: 100 }),
    body('state').optional({ values: 'falsy' }).trim().isLength({ max: 100 })
  ),
  ctrl.register
);

router.post(
  '/login',
  requireGuest,
  validate(
    body('email').trim().notEmpty().withMessage('Please enter your email address.').normalizeEmail(),
    body('password').notEmpty().withMessage('Please enter your password.')
  ),
  ctrl.login
);

router.post('/logout', requireAuth, ctrl.logout);

router.get('/me', ctrl.me);

router.post(
  '/forgot-password',
  requireGuest,
  validate(
    body('email')
      .trim()
      .notEmpty().withMessage('Please enter your email address.')
      .isEmail().withMessage('Please enter a valid email address.')
  ),
  ctrl.forgotPassword
);

router.post(
  '/reset-password',
  requireGuest,
  validate(
    body('token').trim().notEmpty().withMessage('This password reset link is invalid or has expired.'),
    body('password')
      .notEmpty().withMessage('Please choose a password.')
      .matches(PASSWORD_REGEX)
      .withMessage(
        'Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number and a special character.'
      )
  ),
  ctrl.resetPassword
);

module.exports = router;
