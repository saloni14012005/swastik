'use strict';

/**
 * Validation middleware built on express-validator.
 *
 * `validate(...chains)` runs the chains, reports the FIRST readable error
 * as a 400 JSON response and otherwise calls `next()`. Values are also
 * normalised (trimmed) so the database stores clean data.
 */

const { validationResult } = require('express-validator');

function validate(...chains) {
  return async (req, res, next) => {
    await Promise.all(chains.map((chain) => chain.run(req)));

    const result = validationResult(req);
    if (result.isEmpty()) return next();

    const first = result.array()[0];
    return res.status(400).json({
      success: false,
      message: first.msg || 'Please check the form and try again.',
      errors: result.array().map((e) => ({ field: e.path, message: e.msg }))
    });
  };
}

/** Shared password policy: 8+ chars, upper, lower, digit, special char. */
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

module.exports = { validate, PASSWORD_REGEX };
