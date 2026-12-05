'use strict';

/**
 * Page routes — every HTML page in the application.
 *
 * Access control for PAGES happens here, on the server:
 *   · /client/*  → requireAuth + role "client"
 *   · /admin/*   → requireAuth + role "admin"
 *   · auth pages (/login, /register …) render for everyone — a signed-in
 *     visitor is told who they are instead of being bounced away
 *
 * The public marketing anchors (/about, /services …) resolve to sections of
 * the homepage, so no navigation link can ever 404.
 */

const router = require('express').Router();
const { render } = require('../services/pageService');
const { publicNav } = require('../services/publicNav');
const { requireAuth } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

/* ------------------------------------------------------------ public ---- */
router.get('/', (req, res) => render(res, 'index.html', { locals: publicNav(req) }));

const sectionAnchors = {
  '/about': 'about',
  '/services': 'services',
  '/projects': 'projects',
  '/process': 'process',
  '/why-us': 'why',
  '/contact': 'contact',
  // The standalone Location section was folded into Contact, so old
  // "/location" links keep working instead of 404ing.
  '/location': 'contact'
};

Object.entries(sectionAnchors).forEach(([route, anchor]) => {
  router.get(route, (req, res) => res.redirect(302, `/#${anchor}`));
});

/* -------------------------------------------------------------- auth ---- *
 * Auth pages are deliberately reachable even when a session already exists.
 * Redirecting signed-in visitors to their dashboard here made the website's
 * "Login" link feel broken (it silently bounced you away mid-browse); the
 * page now renders and shows who is signed in instead (see /js/auth.js).
 */
router.get(['/login', '/login.html'], (req, res) =>
  render(res, 'login.html', { status: 200, locals: publicNav(req) })
);
router.get(['/register', '/register.html'], (req, res) =>
  render(res, 'register.html', { status: 200, locals: publicNav(req) })
);
router.get(['/forgot-password', '/forgot-password.html'], (req, res) =>
  render(res, 'forgot-password.html', { status: 200, locals: publicNav(req) })
);
router.get(['/reset-password', '/reset-password.html'], (req, res) =>
  render(res, 'reset-password.html', { status: 200, locals: publicNav(req) })
);

/* ------------------------------------------------------ client portal ---- */
const clientPages = {
  '/client': 'dashboard.html',
  '/client/': 'dashboard.html',
  '/client/dashboard': 'dashboard.html',
  '/client/projects': 'projects.html',
  '/client/project': 'project-details.html',
  '/client/book-design': 'book-design.html',
  '/client/appointments': 'appointments.html',
  '/client/updates': 'updates.html',
  '/client/designs': 'designs.html',
  '/client/documents': 'documents.html',
  '/client/feedback': 'feedback.html',
  '/client/queries': 'queries.html',
  '/client/notifications': 'notifications.html',
  '/client/profile': 'profile.html'
};

Object.entries(clientPages).forEach(([route, file]) => {
  router.get(route, requireAuth, requireRole('client'), (req, res) =>
    render(res, `client/${file}`, {
      /* the shared navigation, with "Home" pointing at the portal itself */
      locals: { navHomeHref: '/client/dashboard' }
    })
  );
});

/* ------------------------------------------------------ admin portal ----- */
const adminPages = {
  '/admin': 'dashboard.html',
  '/admin/': 'dashboard.html',
  '/admin/dashboard': 'dashboard.html',
  '/admin/clients': 'clients.html',
  '/admin/client': 'client-details.html',
  '/admin/projects': 'projects.html',
  '/admin/bookings': 'bookings.html',
  '/admin/appointments': 'appointments.html',
  '/admin/updates': 'updates.html',
  '/admin/designs': 'designs.html',
  '/admin/documents': 'documents.html',
  '/admin/feedback': 'feedback.html',
  '/admin/queries': 'queries.html',
  '/admin/contact-messages': 'contact-messages.html',
  '/admin/notifications': 'notifications.html',
  '/admin/reports': 'reports.html',
  '/admin/settings': 'settings.html'
};

Object.entries(adminPages).forEach(([route, file]) => {
  router.get(route, requireAuth, requireRole('admin'), (req, res) =>
    render(res, `admin/${file}`)
  );
});

/* ------------------------------------------------------- convenience ----- */
router.get('/book-consultation', requireAuth, (req, res) => res.redirect('/client/book-design'));

module.exports = router;
