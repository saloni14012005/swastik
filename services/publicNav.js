'use strict';

/**
 * Session-aware state for the website's navigation.
 *
 * The links are identical for everyone; only the account controls differ:
 * guests get "Login", signed-in visitors get their avatar (→ their dashboard)
 * and a Logout button. The values land on <body data-auth="…"> so CSS shows
 * the right variant — no flash of the wrong control.
 *
 * Shared by the page routes and the 404 screen so every public page
 * (home · auth pages · not-found) renders the same bar.
 */
function publicNav(req) {
  const user = req.user;
  const avatar = '/images/default-avatar.svg';
  if (!user) {
    return { authState: 'guest', authHref: '/login', authAvatar: avatar };
  }
  return {
    authState: 'user',
    authHref: user.role === 'admin' ? '/admin/dashboard' : '/client/dashboard',
    authAvatar: user.profile_image || avatar
  };
}

module.exports = { publicNav };
