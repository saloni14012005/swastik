'use strict';

/**
 * sitenav-check — the website's navbar must appear on EVERY public page
 * (home · login · register · forgot/reset password · 404) and on the
 * client portal, with the same 7 links and the same account controls.
 *
 * Run: node scripts/sitenav-check.js
 */

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Swastik@123';

const SITE_LINKS_FALLBACK = ['Home', 'About', 'Services', 'Projects', 'Process', 'Testimonials', 'Contact', 'Location'];
/* every page is compared against the homepage — the menu's source of truth */
let SITE_LINKS = SITE_LINKS_FALLBACK;

const results = [];
function check(name, ok, note = '') {
  results.push({ name, ok, note });
}

async function session(email) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD })
  });
  if (!res.ok) throw new Error(`login failed for ${email}: ${res.status}`);
  const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return cookies.map((c) => c.split(';')[0]).join('; ');
}

async function get(path, cookie) {
  const res = await fetch(`${BASE}${path}`, { headers: cookie ? { cookie } : {} });
  return { status: res.status, html: await res.text() };
}

function navLinks(html) {
  const m = html.match(/<ul class="nav-links">([\s\S]*?)<\/ul>/);
  if (!m) return [];
  return [...m[1].matchAll(/<li><a[^>]*>([^<]+)<\/a>/g)].map((x) => x[1].trim());
}

function hasBar(html) {
  return /<nav class="(site-nav|portal-nav)/.test(html);
}

function noRawTokens(html) {
  return !/\{\{\w+\}\}/.test(html);
}

(async () => {
  const guest = await get('/', null);
  const client = await session('client@swastikarchitects.com');

  /* ---------------------------------------------------- homepage ----- *
   * The homepage's menu is the source of truth: every other page is
   * compared against it, so a link added there is caught here.
   */
  const homeLinks = navLinks(guest.html);
  SITE_LINKS = homeLinks.length ? homeLinks : SITE_LINKS_FALLBACK;

  check('home: navbar present', hasBar(guest.html));
  check('home: full link list (7+)', homeLinks.length >= 7, JSON.stringify(homeLinks));
  check('home: no raw {{tokens}}', noRawTokens(guest.html));

  /* ------------------------------------------------- auth pages ------ */
  for (const page of ['/login', '/register', '/forgot-password', '/reset-password']) {
    const anon = await get(page, null);
    check(`${page}: navbar present`, hasBar(anon.html));
    check(`${page}: links match the homepage`, JSON.stringify(navLinks(anon.html)) === JSON.stringify(SITE_LINKS),
      JSON.stringify(navLinks(anon.html)));
    check(`${page}: navbar.css loaded`, anon.html.includes('/css/navbar.css'));
    check(`${page}: guest state on body`, anon.html.includes('data-auth="guest"'));
    check(`${page}: no raw {{tokens}}`, noRawTokens(anon.html));
    check(`${page}: status 200`, anon.status === 200, String(anon.status));
  }

  /* signed-in visitor on /login sees the avatar + logout variant */
  const authedLogin = await get('/login', client);
  check('/login (signed in): user state on body', authedLogin.html.includes('data-auth="user"'));
  check('/login (signed in): avatar → own dashboard', authedLogin.html.includes('href="/client/dashboard" data-when="user"'));

  /* ------------------------------------------------- client portal ---- */
  for (const page of ['/client/dashboard', '/client/updates', '/client/projects']) {
    const portal = await get(page, client);
    check(`${page}: status 200`, portal.status === 200, String(portal.status));
    check(`${page}: website navbar markup`, portal.html.includes('class="portal-nav nav-solid"'));
    check(`${page}: links match the homepage`, JSON.stringify(navLinks(portal.html)) === JSON.stringify(SITE_LINKS),
      JSON.stringify(navLinks(portal.html)));
    check(`${page}: navbar.css loaded`, portal.html.includes('/css/navbar.css'));
    check(`${page}: avatar control`, portal.html.includes('class="nav-account"'));
    check(`${page}: logout button`, portal.html.includes('data-logout'));
    check(`${page}: old portal links removed`,
      !portal.html.includes('portal-links') && !portal.html.includes('portal-toggle'));
    check(`${page}: brand shows no "Client Portal"`, !portal.html.includes('brand-sub">Client Portal'));
    check(`${page}: no raw {{tokens}}`, noRawTokens(portal.html));
  }

  /* --------------------------------------------------------- 404 ------ */
  const missing = await get('/this-page-does-not-exist', null);
  check('404: status 404', missing.status === 404, String(missing.status));
  check('404: navbar present', hasBar(missing.html));
  check('404: links match the homepage', JSON.stringify(navLinks(missing.html)) === JSON.stringify(SITE_LINKS),
    JSON.stringify(navLinks(missing.html)));
  check('404: no raw {{tokens}}', noRawTokens(missing.html));

  /* --------------------------------------------------------- css ------ */
  const css = await fetch(`${BASE}/css/navbar.css`).then((r) => r.text());
  const dash = await fetch(`${BASE}/css/dashboard.css`).then((r) => r.text());
  check('css: shared .nav-solid variant exists', css.includes('.nav-solid .nav-links a'));
  check('css: dead portal-nav rules removed', !dash.includes('.portal-links') && !dash.includes('.portal-toggle'));
  check('css: portal bar height matches navbar', dash.includes('min-height: var(--navbar-h)'));

  /* ---------------------------------------------------- report -------- */
  let failed = 0;
  for (const r of results) {
    if (r.ok) {
      console.log(`PASS  ${r.name}`);
    } else {
      failed += 1;
      console.log(`FAIL  ${r.name}${r.note ? `  -> ${r.note}` : ''}`);
    }
  }
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('sitenav-check crashed:', err.message);
  process.exit(1);
});
