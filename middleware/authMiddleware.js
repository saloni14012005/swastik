'use strict';

/**
 * Authentication middleware (JWT).
 *
 * The token arrives via `Authorization: Bearer` (API clients) or the
 * `swastik_jwt` httpOnly cookie (browsers). Authorisation is still decided
 * HERE, on the server: the token proves *who* the caller is, but the user
 * record (role, is_active) is re-read from the database on every request —
 * so a deactivated or deleted account loses access immediately, even while
 * its token is still valid.
 *
 * Front-end "hiding" of buttons is a convenience only; it is never the
 * security boundary.
 */

const { get } = require('../config/database');
const { extractToken, verifyToken, clearAuthCookie } = require('../services/tokenService');

/** Attach `req.user` when a valid JWT exists; never throws. */
async function attachUser(req, res, next) {
  try {
    const found = extractToken(req);
    if (!found) {
      req.user = null;
      return next();
    }

    let payload;
    try {
      payload = verifyToken(found.token);
    } catch {
      // Expired or tampered token — drop it so the browser stops resending.
      if (found.source === 'cookie') clearAuthCookie(res);
      req.user = null;
      return next();
    }

    const user = await get(
      'SELECT id, name, email, phone, role, address, city, state, profile_image, is_active, created_at ' +
        'FROM users WHERE id = ? LIMIT 1',
      [payload.sub]
    );

    // Deleted or deactivated accounts lose access immediately.
    if (!user || Number(user.is_active) !== 1) {
      if (found.source === 'cookie') clearAuthCookie(res);
      req.user = null;
      return next();
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/** 401 for API calls, redirect to /login for HTML pages. */
function unauthorised(req, res) {
  if (req.originalUrl.startsWith('/api/')) {
    return res.status(401).json({ success: false, message: 'Please log in to continue.' });
  }
  const next = encodeURIComponent(req.originalUrl || '/');
  return res.redirect(`/login?next=${next}`);
}

/** Block anonymous visitors. */
function requireAuth(req, res, next) {
  if (req.user) return next();
  return unauthorised(req, res);
}

/** Block authenticated users from /login, /register, … */
function requireGuest(req, res, next) {
  if (!req.user) return next();
  // API calls stay usable (the endpoint itself decides what to return);
  // browser visits bounce to the visitor's own dashboard.
  if (!req.originalUrl.startsWith('/api/')) {
    return res.redirect(req.user.role === 'admin' ? '/admin/dashboard' : '/client/dashboard');
  }
  return next();
}

module.exports = { attachUser, requireAuth, requireGuest };
