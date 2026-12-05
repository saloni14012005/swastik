'use strict';

/**
 * Page service — serves the static HTML views with the company
 * configuration injected.
 *
 * Why not a full template engine? The views stay plain HTML (easy for the
 * client to edit/replace), while values that must NEVER be hard-coded
 * (address, phone, email, map URL) come from config/company.js (.env).
 *
 * Tokens used in the HTML: {{companyName}} {{tagline}} {{phone}} {{email}}
 * {{address}} {{mapUrl}} {{workingHours}}
 */

const fs = require('fs');
const path = require('path');
const company = require('../config/company');

const VIEWS_DIR = path.join(__dirname, '..', 'views');
const IS_PROD = process.env.NODE_ENV === 'production';
const cache = new Map();

function loadTemplate(relPath) {
  if (IS_PROD && cache.has(relPath)) return cache.get(relPath);
  const abs = path.join(VIEWS_DIR, relPath);
  if (!abs.startsWith(VIEWS_DIR)) throw new Error('Invalid view path');
  const html = fs.readFileSync(abs, 'utf8');
  if (IS_PROD) cache.set(relPath, html);
  return html;
}

function hydrate(html, locals = {}) {
  const values = {
    companyName: company.companyName,
    tagline: company.tagline,
    phone: company.phone,
    email: company.email,
    address: company.address,
    mapUrl: company.mapUrl,
    workingHours: company.workingHours,

    /* Session-aware website navigation (public pages only — routes pass the
       real values in `locals`; these are the signed-OUT defaults so a token
       can never leak to the screen as literal {{…}} text). */
    authLabel: 'Login',
    authHref: '/login',
    accountLabel: 'Create an Account',
    accountHref: '/register',

    /* The navigation's link list, read straight out of index.html so that
       editing the menu once updates EVERY page that carries the bar
       (auth pages, 404, client portal). `aria-current` is stripped — it
       only makes sense on the homepage itself. */
    siteNavLinks: siteNavList(locals.navHomeHref),

    ...locals
  };
  return html.replace(/\{\{(\w+)\}\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match
  );
}

const NAV_LIST_CACHE = new Map();

/** The homepage's <ul class="nav-links"> … </ul>, optionally re-pointed. */
function siteNavList(navHomeHref) {
  const key = navHomeHref || '';
  if (IS_PROD && NAV_LIST_CACHE.has(key)) return NAV_LIST_CACHE.get(key);

  let list = '';
  try {
    const index = fs.readFileSync(path.join(VIEWS_DIR, 'index.html'), 'utf8');
    const match = index.match(/<ul class="nav-links">[\s\S]*?<\/ul>/);
    if (match) list = match[0].replace(/\s*aria-current="page"/g, '');
  } catch (err) {
    console.error('[pages] could not read the navigation from index.html');
  }

  /* the client portal's "Home" points at its own dashboard */
  if (list && navHomeHref) {
    list = list.replace('<li><a href="/"', `<li><a href="${navHomeHref}"`);
  }

  if (IS_PROD) NAV_LIST_CACHE.set(key, list);
  return list;
}

/** Send a view (HTML) with a 200 status. */
function render(res, relPath, { status = 200, locals = {} } = {}) {
  try {
    const html = hydrate(loadTemplate(relPath), locals);
    res.status(status).set('Content-Type', 'text/html; charset=utf-8').send(html);
  } catch (err) {
    console.error(`[pages] missing view: ${relPath}`);
    throw Object.assign(err, { statusCode: 500, expose: false });
  }
}

module.exports = { render, loadTemplate, hydrate };
