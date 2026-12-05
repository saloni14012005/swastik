'use strict';

/**
 * Authentication controller — register / login / logout / me /
 * forgot-password / reset-password.
 *
 * Login issues a signed JWT which is returned in the response body (for
 * API clients using `Authorization: Bearer`) AND stored in an httpOnly
 * cookie (for browsers). Nothing the browser sends about identity or role
 * is trusted (registration always creates a client).
 */

const authService = require('../services/authService');
const emailService = require('../services/emailService');
const { notifyAdmins } = require('../services/notificationService');
const { asyncHandler, ApiError } = require('../middleware/errorMiddleware');
const { signToken, setAuthCookie, clearAuthCookie } = require('../services/tokenService');

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || null,
    role: user.role,
    address: user.address || null,
    city: user.city || null,
    state: user.state || null,
    profile_image: user.profile_image || '/images/default-avatar.svg',
    is_active: user.is_active,
    created_at: user.created_at || null
  };
}

/* POST /api/auth/register -------------------------------------------------- */
const register = asyncHandler(async (req, res) => {
  // NOTE: `role` is intentionally NOT read from the request body.
  const { name, email, phone, password, address, city, state } = req.body;

  const user = await authService.createClientAccount({
    name,
    email,
    phone,
    password,
    address,
    city,
    state
  });

  await notifyAdmins({
    title: 'New client registered',
    message: `${user.name} (${user.email}) created an account.`,
    type: 'account',
    link: '/admin/clients'
  });

  // Fire-and-forget — never delays (or fails) account creation.
  emailService.sendWelcome({ to: user.email, name: user.name });

  res.status(201).json({
    success: true,
    message: 'Your account has been created. Please sign in to continue.',
    data: { user: { id: user.id, name: user.name, email: user.email, role: user.role } }
  });
});

/* POST /api/auth/login ----------------------------------------------------- */
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const result = await authService.authenticate(email, password);

  // Stateless JWT — signed for 7 days; no server-side session record.
  const token = signToken(result);

  // Browser flow: httpOnly cookie, automatically sent on page loads and
  // fetches. API flow: the same token below, sent as a Bearer header.
  setAuthCookie(res, token);

  res.json({
    success: true,
    message: `Welcome back, ${result.name}.`,
    data: {
      user: { id: result.id, name: result.name, email: result.email, role: result.role },
      token,
      redirect: result.role === 'admin' ? '/admin/dashboard' : '/client/dashboard'
    }
  });
});

/* POST /api/auth/logout ---------------------------------------------------- */
const logout = asyncHandler(async (req, res) => {
  // Stateless tokens cannot be revoked server-side — clearing the cookie
  // ends the browser session; API clients simply discard their token.
  clearAuthCookie(res);
  res.json({ success: true, message: 'You have been logged out.', data: { redirect: '/login' } });
});

/* GET /api/auth/me --------------------------------------------------------- */
const me = asyncHandler(async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Not authenticated.' });
  }
  const { get } = require('../config/database');
  const full = await get(
    'SELECT id, name, email, phone, role, address, city, state, profile_image, is_active, created_at FROM users WHERE id = ?',
    [req.user.id]
  );
  return res.json({ success: true, data: { user: publicUser(full) } });
});

/* POST /api/auth/forgot-password ------------------------------------------ */
const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const { token, devToken, name } = await authService.createResetToken(email || '');

  // Generic message on purpose: never reveal whether the email exists.
  const payload = {
    success: true,
    message:
      'If an account exists for that email, a password reset link has been generated. The link expires in 30 minutes.'
  };

  if (token) {
    // Fire-and-forget — the generic response above must not wait on SMTP.
    emailService.sendPasswordReset({ to: email, name, token });
  }

  if (devToken && !emailService.isConfigured()) {
    // DEVELOPMENT FALLBACK — with no SMTP relay configured there is nowhere
    // to deliver the link, so it is shown on screen instead of pretending
    // an email was sent. Once SMTP_HOST is set this block is skipped.
    payload.data = { devResetUrl: `/reset-password?token=${devToken}` };
    payload.development = true;
  }

  return res.json(payload);
});

/* POST /api/auth/reset-password ------------------------------------------- */
const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  await authService.consumeResetToken(token, password);

  res.json({
    success: true,
    message: 'Your password has been updated. Please sign in with your new password.',
    data: { redirect: '/login' }
  });
});

module.exports = { register, login, logout, me, forgotPassword, resetPassword, publicUser };
