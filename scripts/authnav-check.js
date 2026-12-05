'use strict';

/* Dev check: the website nav must be identical for everyone, with the
   account controls (avatar + Logout) swapping in only when signed in. */

const BASE = 'http://localhost:3000';

async function session(email, password) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  if (!res.ok) throw new Error(`login failed ${res.status}`);
  return (res.headers.getSetCookie() || []).map((c) => c.split(';')[0]).join('; ');
}

async function home(cookie = '') {
  const res = await fetch(`${BASE}/`, { headers: { cookie } });
  return res.text();
}

const navLinks = (html) => (html.match(/<ul class="nav-links">[\s\S]*?<\/ul>/) || [''])[0];

let failures = 0;
function check(label, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

(async () => {
  const guest = await home();
  const client = await home(await session('client@swastikarchitects.com', 'Swastik@123'));
  const admin = await home(await session('swastik14@gmail.com', 'Swastik@123'));

  check('guest marked data-auth="guest"', guest.includes('<body data-auth="guest">'));
  check('client marked data-auth="user"', client.includes('<body data-auth="user">'));
  check('admin marked data-auth="user"', admin.includes('<body data-auth="user">'));

  const gNav = navLinks(guest);
  check('nav links identical for guest / client / client', gNav === navLinks(client));
  check('nav links identical for guest / admin', gNav === navLinks(admin));
  check('nav has 7+ items, no auth entry', (gNav.match(/<li>/g) || []).length >= 7 && !/Login|My Account/.test(gNav));

  check('guest sees Login button', /<a class="btn btn-ghost-light" href="\/login" data-when="guest">Login<\/a>/.test(guest));
  check('client sees avatar -> own dashboard', /class="nav-account" href="\/client\/dashboard"[^>]*data-when="user"/.test(client));
  check('client sees Logout button', /<button class="btn btn-ghost-light" type="button" data-when="user" data-logout>Logout<\/button>/.test(client));
  check('admin avatar -> admin dashboard', /class="nav-account" href="\/admin\/dashboard"/.test(admin));

  // Both variants ship in the markup; <body data-auth> + CSS picks the one
  // that is actually visible (no flash of the wrong control).
  check('client page ships both variants', /data-when="guest"/.test(client) && /data-when="user"/.test(client));
  check('client avatar src is not empty', !/nav-account[\s\S]{0,120}src="\{\{/.test(client) && !/nav-account[^>]*>\s*<img src=""/.test(client));

  check('guest still offered Create an Account', guest.includes('href="/register" data-when="guest">Create an Account</a>'));
  check('no raw {{tokens}} leak', !/\{\{auth(State|Href|Avatar|Label)\}\}|\{\{account/.test(guest));

  const globals = await (await fetch(`${BASE}/js/global.js`)).text();
  const adminJs = await (await fetch(`${BASE}/js/admin.js`)).text();
  const clientJs = await (await fetch(`${BASE}/js/client.js`)).text();
  check('global.js owns logout binding', globals.includes('bindLogout') && globals.includes("dataset.logoutBound"));
  check('admin.js no longer binds its own logout', !adminJs.includes("[data-logout]'"));
  check('client.js no longer binds its own logout', !clientJs.includes("[data-logout]'"));

  const navCss = await (await fetch(`${BASE}/css/navbar.css`)).text();
  check('css has session variant rules', navCss.includes("[data-auth='user'] [data-when='guest']"));
  check('css keeps account control visible on mobile', navCss.includes('.nav-actions .btn-light { display: none; }'));

  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
