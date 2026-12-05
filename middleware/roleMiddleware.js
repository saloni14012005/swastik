'use strict';

/**
 * Role authorisation middleware — the server-side gate for
 * /api/admin/*, /client/* and /admin/* resources.
 */

function requireRole(...roles) {
  return function roleGuard(req, res, next) {
    if (!req.user) {
      if (req.originalUrl.startsWith('/api/')) {
        return res.status(401).json({ success: false, message: 'Please log in to continue.' });
      }
      return res.redirect('/login');
    }

    if (!roles.includes(req.user.role)) {
      if (req.originalUrl.startsWith('/api/')) {
        return res
          .status(403)
          .json({ success: false, message: "You don't have permission to access this resource." });
      }
      // Send the user to *their* dashboard instead of a dead end.
      return res.redirect(req.user.role === 'admin' ? '/admin/dashboard' : '/client/dashboard');
    }

    return next();
  };
}

module.exports = { requireRole };
