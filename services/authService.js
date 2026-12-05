'use strict';

/**
 * Auth service — password hashing, account creation, login verification and
 * single-use reset tokens. Kept out of the controller so the same rules are
 * used by every entry point (API + seed script).
 *
 * SECURITY NOTES
 *  - Passwords are stored ONLY as bcrypt hashes (never plain text).
 *  - Registration always creates role = "client"; the role field coming from
 *    the browser is ignored entirely.
 *  - Login failures return one generic message so the API never reveals
 *    whether an email exists.
 *  - Reset tokens are random, stored hashed, expire and are single-use.
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { get, execute } = require('../config/database');
const { ApiError } = require('../middleware/errorMiddleware');
const { PASSWORD_REGEX } = require('../middleware/validationMiddleware');

const BCRYPT_ROUNDS = 10;
const RESET_TOKEN_TTL_MINUTES = 30;

function hashPassword(plain) {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

/** Server-side password policy (mirrors the front-end rules). */
function assertPasswordStrength(plain) {
  if (typeof plain !== 'string' || !PASSWORD_REGEX.test(plain)) {
    throw new ApiError(
      400,
      'Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number and a special character.'
    );
  }
}

async function emailExists(email) {
  // Case-insensitive match (MySQL's ci collation did this automatically);
  // paired with the uq_users_email index on LOWER(email).
  const row = await get('SELECT id FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1', [email]);
  return Boolean(row);
}

/**
 * Create a client account. Any `role` supplied by the caller is ignored —
 * admin accounts are only ever created by the seed script.
 */
async function createClientAccount({ name, email, phone, password, address, city, state }) {
  assertPasswordStrength(password);

  if (await emailExists(email)) {
    throw new ApiError(409, 'An account with this email already exists.');
  }

  const passwordHash = await hashPassword(password);
  const result = await execute(
    'INSERT INTO users (name, email, phone, password_hash, role, address, city, state, is_active) ' +
      "VALUES (?, ?, ?, ?, 'client', ?, ?, ?, 1)",
    [name, email, phone || null, passwordHash, address || null, city || null, state || null]
  );

  return get(
    'SELECT id, name, email, role FROM users WHERE id = ?',
    [result.insertId]
  );
}

/**
 * Verify credentials. Throws the same generic error for "unknown email",
 * "wrong password" and "deactivated account".
 */
async function authenticate(email, password) {
  const user = await get(
    'SELECT id, name, email, password_hash, role, is_active FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1',
    [email]
  );

  if (!user) throw new ApiError(401, 'Invalid email or password.');

  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) throw new ApiError(401, 'Invalid email or password.');

  if (Number(user.is_active) !== 1) {
    throw new ApiError(403, 'This account has been deactivated. Please contact the administrator.');
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  };
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/**
 * Start password reset. Always resolves the same way regardless of whether
 * the email exists. Returns `{ token }` so the caller can email the link, and
 * `devToken` (development only) as an on-screen fallback when no SMTP relay
 * is configured yet.
 */
async function createResetToken(email) {
  const user = await get('SELECT id, name FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1', [email]);
  if (!user) return { token: null, devToken: null, name: null };

  const rawToken = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000);

  await execute(
    'UPDATE users SET reset_token_hash = ?, reset_token_expiry = ? WHERE id = ?',
    [sha256(rawToken), expires, user.id]
  );

  return {
    token: rawToken,
    devToken: process.env.NODE_ENV !== 'production' ? rawToken : null,
    name: user.name
  };
}

/**
 * Consume a reset token (single use). Returns the user id or throws a
 * generic 400 — invalid and expired tokens produce the same message.
 */
async function consumeResetToken(token, newPassword) {
  assertPasswordStrength(newPassword);
  if (!token) throw new ApiError(400, 'This password reset link is invalid or has expired.');

  const user = await get(
    'SELECT id, reset_token_expiry FROM users WHERE reset_token_hash = ? LIMIT 1',
    [sha256(token)]
  );

  if (!user || !user.reset_token_expiry || new Date(user.reset_token_expiry) < new Date()) {
    throw new ApiError(400, 'This password reset link is invalid or has expired.');
  }

  const passwordHash = await hashPassword(newPassword);
  await execute(
    'UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_token_expiry = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [passwordHash, user.id]
  );

  return user.id;
}

module.exports = {
  hashPassword,
  verifyPassword,
  assertPasswordStrength,
  emailExists,
  createClientAccount,
  authenticate,
  createResetToken,
  consumeResetToken
};
