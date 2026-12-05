'use strict';

/**
 * JWT token service — signing, verification, extraction and cookie helpers.
 *
 * The JWT is accepted from EITHER:
 *   1. an `Authorization: Bearer <token>` header (API clients: Postman,
 *      scripts, mobile apps), or
 *   2. the `swastik_jwt` httpOnly cookie (browsers — including the
 *      server-rendered /client and /admin pages, which cannot attach
 *      headers themselves).
 *
 * SECURITY NOTES
 *  - Signed HS256 with JWT_SECRET; verification pins the algorithm so a
 *    token can never be downgraded (e.g. to "none").
 *  - The cookie is httpOnly + sameSite=lax (+ secure in production), so
 *    page scripts can never read the token — XSS cannot exfiltrate it.
 *  - Tokens are single-use for 7 days; logout only clears the cookie, so
 *    bearer-token clients should simply discard their copy on logout.
 *  - Identity/role claims are never trusted alone: attachUser re-checks
 *    the user (and is_active) in the database on every request, so a
 *    deactivated account loses access immediately.
 */

const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'swastik_jwt';
const TOKEN_TTL = '7d';
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const SECRET =
  process.env.JWT_SECRET || process.env.SESSION_SECRET || 'insecure_dev_secret_change_me';

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  console.warn(
    '[auth] JWT_SECRET is not set — signing tokens with an insecure fallback. Set JWT_SECRET in .env before deploying.'
  );
}

/** Sign a 7-day access token for the given user. */
function signToken(user) {
  return jwt.sign(
    {
      sub: String(user.id),
      role: user.role,
      name: user.name,
      email: user.email,
      typ: 'access'
    },
    SECRET,
    { algorithm: 'HS256', expiresIn: TOKEN_TTL }
  );
}

/** Verify signature + expiry. Throws on any invalid/expired token. */
function verifyToken(token) {
  const payload = jwt.verify(token, SECRET, { algorithms: ['HS256'] });
  if (!payload || !payload.sub) {
    throw new Error('Token is missing a subject claim.');
  }
  return payload;
}

/** Minimal cookie-header parser (avoids a cookie-parser dependency). */
function parseCookies(rawHeader) {
  const jar = {};
  if (!rawHeader) return jar;
  for (const part of rawHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (!key) continue;
    let value = part.slice(idx + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      value = decodeURIComponent(value);
    } catch {
      /* keep the raw value if it is not valid percent-encoding */
    }
    jar[key] = value;
  }
  return jar;
}

/**
 * Extract the bearer token from the request.
 * Returns `{ token, source }` or `null`.
 */
function extractToken(req) {
  const header = req.headers.authorization || '';
  if (/^Bearer\s+/i.test(header)) {
    const token = header.replace(/^Bearer\s+/i, '').trim();
    if (token) return { token, source: 'header' };
  }

  const cookie = parseCookies(req.headers.cookie || '')[COOKIE_NAME];
  if (cookie) return { token: cookie, source: 'cookie' };

  return null;
}

function sameCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production', // requires HTTPS
    path: '/'
  };
}

/** Store the JWT in the browser as an httpOnly cookie (7 days). */
function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, { ...sameCookieOptions(), maxAge: TOKEN_TTL_MS });
}

/** Remove the auth cookie (logout / stale or deactivated token). */
function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, sameCookieOptions());
}

module.exports = {
  COOKIE_NAME,
  TOKEN_TTL,
  signToken,
  verifyToken,
  extractToken,
  setAuthCookie,
  clearAuthCookie
};
