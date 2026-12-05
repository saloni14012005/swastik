# Swastik Architects — Website & Client Portal

Architecture company website **plus** a client & admin management portal.
Public marketing site, self-service client area, and a full back-office — in one Express + Supabase (PostgreSQL) application.

**Stack:** Node.js · Express · Supabase (PostgreSQL) · server-rendered HTML/CSS/vanilla JS
**Auth:** JWT delivered via an httpOnly cookie, with server-side role checks
**Port:** `3000` (configurable via `PORT`)

---

## Table of Contents

1. [Tech Stack](#1-tech-stack)
2. [Quick Start](#2-quick-start)
3. [Configuration (.env)](#3-configuration-env)
4. [Architecture](#4-architecture)
5. [Project Structure](#5-project-structure)
6. [Database](#6-database)
7. [Features](#7-features)
8. [API Reference](#8-api-reference)
9. [Security](#9-security)
10. [Frontend Conventions](#10-frontend-conventions)
11. [Scripts](#11-scripts)
12. [Deployment (Supabase + Render)](#12-deployment-supabase--render)
13. [Known Gaps / Roadmap](#13-known-gaps--roadmap)
14. [Troubleshooting](#14-troubleshooting)

---

## 1. Tech Stack

| Layer | Technology | Installed version | Purpose |
|---|---|---|---|
| Runtime | **Node.js** | 24.18.0 | Server runtime |
| Web framework | **Express** | 4.22.3 | Routing, middleware, static serving |
| Database | **Supabase** (managed PostgreSQL) | PG 15+ | Persistent storage |
| DB driver | **pg** | ^8.13 | Connection pool + parameterised statements |
| Auth | **jsonwebtoken** | 9.x | Signed JWT in an httpOnly cookie (no session table) |
| Security | **helmet** | ^8.0.0 | CSP, HSTS, frame/domain protections |
| Validation | **express-validator** | 7.3.2 | Declarative input validation chains |
| Passwords | **bcryptjs** | 2.4.3 | Salted hashing (10 rounds) |
| Uploads | **multer** | 2.4.0 | Designs & documents uploads |
| Email | **nodemailer** | 10.0.13 | SMTP transactional mail |
| Config | **dotenv** | 16.6.1 | Environment-based configuration |
| Frontend | **HTML + CSS + vanilla JS** | — | No framework, no bundler, no build step |
| Icons | **Font Awesome** (vendored) | — | `/vendor/fa/all.min.css` |
| Fonts | **Playfair Display + Inter** (Google Fonts) | — | Headings / body |

> **Deliberate choice:** no React/Vue, no template engine, no webpack.
> Views stay plain HTML the client can edit, while secrets (phone, email, map URL, company name)
> are injected at request time from `.env` — they are never hard-coded in the markup.

---

## 2. Quick Start

### Prerequisites
- **Node.js** 18+ (developed on 24)
- A **Supabase** project (free tier is fine) — or run `npm run db:local`
  for an in-memory local PostgreSQL during development

### Steps

```bash
# 1. Install dependencies
npm install

# 2. Create your configuration
copy .env.example .env        # Windows
# cp .env.example .env        # macOS / Linux
# then paste your Supabase pooler URI into DATABASE_URL
# (Supabase Dashboard → Connect → Session pooler → URI)

# 3. Create the schema + demo data
npm run db:setup              # = db:migrate + db:seed

# 4. Start the server
npm start                     # production-style run
# or
npm run dev                   # auto-restart on file changes
```

Open **http://localhost:3000**

> ⚠️ **Startup order matters.** `server.js` pings the database *before*
> listening. If the connection is down the process exits with a clear hint
> instead of serving a broken site.

### Default seeded admin
Created by `npm run db:seed` — credentials come from `SEED_ADMIN_EMAIL` /
`SEED_ADMIN_PASSWORD` in `.env`. **Change them before deploying.**

---

## 3. Configuration (.env)

| Variable | Description |
|---|---|
| `PORT` | HTTP port (default `3000`) |
| `NODE_ENV` | `development` \| `production` |
| `DATABASE_URL` | Supabase **Session-pooler** URI (`postgresql://…pooler.supabase.com:5432/postgres`). Required on Render |
| `DB_HOST` `DB_PORT` `DB_USER` `DB_PASSWORD` `DB_NAME` | Fallback PostgreSQL connection used only when `DATABASE_URL` is empty |
| `JWT_SECRET` | Secret for signing login tokens — **use a long random value** |
| `APP_URL` | Absolute base URL used inside outgoing emails (reset links) |
| `SMTP_HOST` `SMTP_PORT` `SMTP_USER` `SMTP_PASSWORD` `SMTP_FROM` | Outgoing email. **Leave `SMTP_HOST` empty to disable email** (logs a skip line instead) |
| `SEED_ADMIN_EMAIL` `SEED_ADMIN_PASSWORD` `SEED_ADMIN_NAME` | Admin created by the seed script |
| `COMPANY_NAME` `COMPANY_TAGLINE` `PHONE` `EMAIL` `OFFICE_ADDRESS` `GOOGLE_MAPS_EMBED_URL` | Client-editable company details — shown on every page |
| `MAX_UPLOAD_SIZE_MB` | Upload size limit |

**Company details live in `.env` → `config/company.js` → `{{tokens}}` in HTML.**
Replacing the phone number or map is a one-line `.env` edit, no code change.

---

## 4. Architecture

```
Browser
  │
  ▼
server.js
  ├── helmet (CSP, security headers)
  ├── body parsers (json / urlencoded, 100kb limit)
  ├── attachUser        ──►  req.user from the JWT (cookie or Bearer header)
  ├── express.static     ──►  /public  (css, js, images, vendor)
  ├── res.locals.company ──►  {{tokens}} available to every view
  │
  ├── /api/*      ──► routes → middleware (auth · roles · validation) → controllers → services → PostgreSQL (Supabase)
  ├── /*          ──► pageRoutes → pageService.render() → views/*.html
  └── 404 → notFound → errorHandler
```

**Layer responsibilities**

| Layer | Responsibility |
|---|---|
| `routes/` | Map URLs to handlers; attach middleware (`requireAuth`, `requireRole`, `validate`, upload) |
| `middleware/` | Auth/session, RBAC, validation, upload handling, 404 + error shaping |
| `controllers/` | Request/response logic, business rules, notifications |
| `services/` | Reusable domain logic: auth, email, notifications, file safety, page rendering |
| `config/database.js` | Central connection pool — **all queries go through it** |

**Design rules enforced across the codebase:**
- Every statement is parameterised (`?` placeholders) — never string concatenation.
- Identity and role come from the **session**, never from the request body.
- Records are addressed by their **own id**, with ownership verified per row.
- Files under `uploads/` are never served statically — every read goes through a checked route.

---

## 5. Project Structure

```
swastik/
├── server.js              # entry point: DB ping → middleware → routes → listen
├── package.json
├── .env / .env.example
│
├── config/
│   ├── database.js        # pg pool (Supabase): query / execute / get / ping
│   └── company.js         # company details from .env (with safe placeholders)
│
├── routes/                # 8 files — see API Reference
├── controllers/           # 10 files (auth, admin, client, project, booking,
│                          #   appointment, feedback, query, notification, public)
├── services/
│   ├── authService.js     # hashing, password policy, reset tokens
│   ├── emailService.js    # SMTP + 6 branded templates (best-effort, never throws)
│   ├── notificationService.js  # notify() / notifyAdmins() → notifications table
│   ├── fileService.js     # path confinement (anti-traversal), size/MIME helpers
│   ├── pageService.js     # view hydration {{…}} + shared nav builder
│   └── publicNav.js       # session-aware navigation state
│
├── middleware/            # auth, role, validation, upload, error
│
├── database/
│   ├── schema.sql         # base schema (PostgreSQL)
│   ├── migrate.js         # idempotent upgrades (ADD COLUMN / INDEX)
│   └── seed.js            # demo admin, clients, projects, bookings, feedback
│
├── views/                 # 34 HTML files
│   ├── index.html         # public homepage (also the source of the shared nav)
│   ├── login/register/forgot-password/reset-password.html
│   ├── 404.html · error.html
│   ├── client/*.html      # 12 portal pages
│   └── admin/*.html       # 15 back-office pages
│
├── public/
│   ├── css/               # variables, global, navbar, home, dashboard, admin, login
│   ├── js/                # global (SA helper), public, auth, client, admin
│   ├── images/            # SVG illustrations & placeholders
│   └── vendor/fa/         # Font Awesome
│
├── uploads/               # designs/ + documents/ (access-controlled)
└── scripts/               # api-test, admin-test, client-test, generate-placeholders
```

---

## 6. Database

12 application tables in Supabase (PostgreSQL).

> MySQL's `ENUM` columns are now `VARCHAR` + `CHECK (col IN (…))` — the
> allowed values are identical. `is_active` / `is_read` stay 0/1 (`SMALLINT`),
> and `updated_at` is maintained by a `BEFORE UPDATE` trigger (replacing
> MySQL's `ON UPDATE CURRENT_TIMESTAMP`).

> **Row Level Security:** `database/schema.sql` runs
> `ALTER TABLE … ENABLE ROW LEVEL SECURITY` on all 12 tables and creates
> **no policies** for Supabase's `anon` / `authenticated` roles — the public
> Data API and anon key can read and write *nothing*. The Express backend
> connects as `postgres` (the table owner), which is the only intended access
> path. This is applied automatically by `npm run db:migrate`.

| Table | Purpose | Key columns |
|---|---|---|
| `users` | Accounts | `email`, `password_hash`, `role ENUM(client,admin)`, `is_active`, `profile_image`, `reset_token_hash/expiry` |
| `projects` | Client projects | `client_id`, `status ENUM(Planning,Design,Approval,Construction,Interior,Completed)`, `progress 0–100`, `budget`, `cover_image` |
| `bookings` | Consultation/design requests | denormalised `client_name/email/phone`, `preferred_date/time`, `status ENUM(Pending,Confirmed,Rejected,Rescheduled,Completed,Cancelled)`, `admin_notes` |
| `appointments` | Scheduled meetings | `booking_id` FK, `date`, `time`, `meeting_type`, `status` |
| `project_updates` | Progress posts | `title`, `description`, `progress`, `image` |
| `designs` | 3D/visual files | `project_id`, `file_path/type/size` |
| `documents` | Drawings/reports | `project_id`, `file_path/type/size` |
| `feedback` | Client ratings | `rating 1–5`, `status ENUM(Reviewed,Published,Hidden)` → **Published = shown publicly** |
| `queries` | Support threads | `client_id` (nullable), `name/email/phone`, `admin_response`, `responded_at` |
| `notifications` | In-app inbox | `user_id`, `type ENUM(booking,appointment,project,update,design,document,query,feedback,account,system)`, `is_read`, `link` |
| `contact_messages` | Public enquiries | `name`, `email`, `phone`, `subject`, `message`, `status` |
| `password_resets` | Reset tokens | hashed, expiring, single-use |

**Migrations are idempotent** — `npm run db:migrate` only ever *adds* columns/indexes; it never drops data. Re-running is safe.

---

## 7. Features

### 🌐 Public website
Hero · About · 6 Services · **Featured Projects** (filterable gallery, loading/empty/error states) · 7-step Process · **Testimonials** (admin-published client feedback) · Why Us · **Contact** (tap-to-call, tap-to-email, address, hours, enquiry form, map + directions) · CTA · Footer.

- Anchor shortcuts: `/about`, `/services`, `/projects`, `/process`, `/why-us`, `/contact` (and legacy `/location`) all 302 → the matching homepage section.
- If no testimonial is published, that section hides itself automatically.

### 👤 Client portal (`/client/*`)
Dashboard · Projects with progress · Project updates · Designs (view online) · Documents (secure download) · Book a design consultation · Appointments · Feedback (★ rating) · Queries (support) · Notifications · Profile.

### 🛡️ Admin portal (`/admin/*`)
Dashboard · Reports · Clients (list/detail/edit) · Projects CRUD · Booking actions (confirm / reject / reschedule / complete / cancel — each syncs the linked appointment and notifies + emails the client) · Appointments CRUD · Project updates CRUD · Designs & Documents upload/delete · Feedback moderation (**Publish** puts a review on the homepage) · Query responses · Contact-message inbox · Notification broadcast · Settings & password change.

### 📧 Email (nodemailer) — best-effort
| Trigger | Email |
|---|---|
| Registration | Welcome + portal link |
| Forgot password | Reset link (30 min, single-use) |
| Booking submitted | "We received your request" |
| Admin acts on booking | Confirmed / rejected / rescheduled / completed / cancelled |
| Contact form | Acknowledgement to the sender |
| Query answered | The response (works for guest queries too) |

Every send is **fire-and-forget and can never throw** — if SMTP fails, the request still succeeds and the failure is logged. In-app notifications remain the source of truth. With `SMTP_HOST` empty, sends are logged as `skipped`.

---

## 8. API Reference

All API responses share one envelope: `{ success, message?, data? }`.
Errors: `{ success: false, message, errors?[] }`.

### Public — no auth
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Liveness check |
| GET | `/api/projects?category=Residential` | Public gallery (non-sensitive columns only) |
| GET | `/api/testimonials?limit=9` | Published feedback, names masked (`Rahul S.`) |
| POST | `/api/contact` | Store an enquiry + send acknowledgement |

### Auth
| Method | Endpoint | Notes |
|---|---|---|
| POST | `/api/auth/register` | Always creates `role = client` (role from body ignored) |
| POST | `/api/auth/login` | Session regenerated on success |
| POST | `/api/auth/logout` | Destroys session |
| GET | `/api/auth/me` | Current user (401 if anonymous) |
| POST | `/api/auth/forgot-password` | Always generic message; returns `devResetUrl` only when SMTP is off |
| POST | `/api/auth/reset-password` | Consumes the token (single-use) |

### Bookings
| Method | Endpoint | Auth |
|---|---|---|
| POST | `/api/bookings` | client — future-date + duplicate-slot checks |

### Client — `requireRole('client')`
| Method | Endpoint |
|---|---|
| GET / PUT | `/api/client/profile` |
| GET | `/api/client/projects`, `/api/client/projects/:id` |
| GET | `/api/client/updates`, `/api/client/designs`, `/api/client/documents` |
| GET | `/api/client/bookings`, `/api/client/appointments` |
| GET / POST | `/api/client/feedback` |
| GET / POST | `/api/client/queries`, `/api/client/queries/:id` |

### Protected files — authenticated + ownership-checked
| Method | Endpoint |
|---|---|
| GET | `/api/documents/:id/download` |
| GET | `/api/designs/:id/file` |

### Notifications — authenticated
| Method | Endpoint |
|---|---|
| GET | `/api/notifications`, `/api/notifications/unread-count` |
| POST | `/api/notifications/:id/read`, `/api/notifications/read-all` |

### Admin — `requireRole('admin')`
| Area | Endpoints |
|---|---|
| Overview | `GET /dashboard`, `GET /reports` |
| Clients | `GET /clients`, `GET /clients/:id`, `PUT /clients/:id` |
| Projects | `GET|POST /projects`, `GET|PUT|DELETE /projects/:id` |
| Bookings | `GET /bookings`, `PUT /bookings/:id/action` |
| Appointments | `GET|POST /appointments`, `PUT|DELETE /appointments/:id` |
| Updates | `GET|POST /updates`, `PUT|DELETE /updates/:id` |
| Designs | `GET|POST /designs`, `DELETE /designs/:id` |
| Documents | `GET|POST /documents`, `DELETE /documents/:id` |
| Feedback | `GET /feedback`, `PUT /feedback/:id` (publish/hide) |
| Queries | `GET /queries`, `GET /queries/:id`, `PUT /queries/:id/respond` |
| Contact | `GET /contact-messages`, `PUT|DELETE /contact-messages/:id` |
| Notifications | `GET|POST /notifications`, `DELETE /notifications/:id` |
| Settings | `GET|PUT /settings`, `PUT /settings/password` |

*(all prefixed with `/api/admin`)*

### Pages
| Route | Behaviour |
|---|---|
| `GET /` | Homepage |
| `/about` `/services` `/projects` `/process` `/why-us` `/contact` `/location` | `302 → /#section` |
| `/login` `/register` `/forgot-password` `/reset-password` | Render for everyone (signed-in users are shown who they are) |
| `/client/*` (12 pages) | `requireAuth + requireRole('client')` |
| `/admin/*` (15 pages) | `requireAuth + requireRole('admin')` |
| `/book-consultation` | `302 → /client/book-design` |

---

## 9. Security

- **JWT, not server sessions** — login returns a signed token (HS256) delivered as a `swastik_jwt` httpOnly cookie (`sameSite=lax`); every request re-verifies the token *and* re-reads the user from the database, so role/deactivated changes take effect immediately. No session table exists.
- **helmet** with a strict Content-Security-Policy: scripts `'self'` only, `objectSrc 'none'`, no framing except Google Maps; `x-powered-by` disabled.
- **bcrypt** password hashing (10 rounds); login returns one generic error for unknown email / wrong password / deactivated account (**no user enumeration**).
- **Password policy** enforced on both client and server (≥8 chars, upper, lower, digit, special).
- **Validation** via express-validator chains *and* re-checks inside controllers.
- **SQL injection**: every query parameterised through the central pool.
- **XSS**: output escaped on the client (`SA.escapeHtml`); email bodies escaped server-side; CSP as a second layer.
- **Access control**: role middleware for portals; per-row ownership checks for projects, designs, documents and downloads; `uploads/` is never public.
- **Upload safety**: extension + MIME whitelist (double-checked against each other), size limit from `MAX_UPLOAD_SIZE_MB`, **generated filenames** (the client's name is never trusted), stored in `uploads/` — outside the static web root — and errors are normalised into safe messages.
- **Reset tokens**: 32 random bytes, stored **hashed**, 30-minute expiry, single-use.
- **Limits**: 100kb JSON/urlencoded bodies; `sameSite=lax` cookies.
- **Information hygiene**: public endpoints return only non-sensitive columns; testimonials mask client names.

**Not yet implemented:** rate limiting, CSRF tokens, email verification, 2FA, audit logging.

---

## 10. Frontend Conventions

**No template engine.** `pageService` replaces `{{tokens}}` at request time:

```
{{companyName}} {{tagline}} {{phone}} {{email}} {{address}} {{mapUrl}} {{workingHours}}
{{authState}} {{authLabel}} {{authHref}} {{authAvatar}} {{siteNavLinks}} {{year}}
```

- **The nav lives in `index.html`** — `pageService` reads it from there and injects it into every other page, so editing the menu once updates all 34 views.
- **Shared JS helper `SA`** (`public/js/global.js`): `SA.api()`, `SA.toast()`, `SA.escapeHtml()`, `SA.setLoading()`, `SA.loadingState() / emptyState() / errorState()`, `SA.initReveal()`.
- **Every async list uses the same three states** — loading spinner, empty state with guidance, error state with a retry button.
- **Design tokens** in `css/variables.css` (accent `#a88a55`, primary `#1c1c1c`, radius/shadow/spacing scales) — no hard-coded colours in component stylesheets.
- **Responsive breakpoints**: 1024px → 860px → 640px; `prefers-reduced-motion` disables animation.
- **Section alternation**: plain `.section` / `.section-alt` background rhythm.

---

## 11. Scripts

| Command | What it does |
|---|---|
| `npm start` | `node server.js` |
| `npm run dev` | `node --watch server.js` (restart on change) |
| `npm run db:migrate` | Apply/upgrade schema (idempotent) |
| `npm run db:seed` | Insert demo admin, clients, projects, bookings, feedback |
| `npm run db:setup` | migrate **then** seed |
| `npm run db:local` | Start an in-memory local PostgreSQL (PGlite) on port 5433 — develop without Supabase |
| `npm test` | `api-test.js` (auth walk-through) **+** `pg-test.js` (converted SQL + full CRUD) |

`scripts/` also contains local verification helpers: `api-test.js`, `pg-test.js`, `admin-test.js`, `client-test.js`, `authnav-check.js`, `sitenav-check.js`, `repro-project-put.js`, `generate-placeholders.js`, `screenshot-admin.js`.

---

## 12. Deployment (Supabase + Render)

### Stage A — Supabase (database)

1. Create the project: <https://supabase.com/dashboard> → **New project**
   (free tier is fine). Choose a region near your users (e.g. Mumbai) and
   **save the database password** it asks for.
2. Copy the connection string: Dashboard → **Connect** → **Connect to your
   project** → *Session pooler* (port **5432**) → **URI**. It looks like:

   ```
   postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
   ```

   > Use the **Session pooler** only. The *Direct connection* is IPv6-only
   > (Render can't reach it) and the *Transaction pooler* (6543) breaks
   > node-postgres' prepared statements.
3. Create the schema and the admin account **once**, from your machine:

   ```powershell
   # PowerShell — set the URI for this session, then migrate + seed
   $env:DATABASE_URL = '<paste-uri-here>'
   npm run db:migrate      # 12 tables + triggers + RLS (idempotent)
   npm run db:seed         # admin account (demo data only outside production)
   ```

4. **RLS** needs no dashboard work: `schema.sql` already enables Row Level
   Security on every table with no policies for `anon`/`authenticated`, so
   the published anon key exposes nothing. See §6.

### Stage B — GitHub (repository)

```powershell
git init
git add .
git commit -m "Migrate to Supabase (PostgreSQL) and add Render deployment"
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

`.gitignore` already excludes `.env`, `node_modules/` and uploaded files —
**never commit `.env` or any password**.

### Stage C — Render (backend)

1. <https://render.com> → **New → Blueprint** → connect the GitHub repo.
   Render reads [`render.yaml`](render.yaml): Node runtime,
   `buildCommand: npm install`, `startCommand: npm start`,
   health check `/api/health`.
2. When prompted, set the `sync: false` secrets:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | the Supabase session-pooler URI from Stage A |
   | `APP_URL` | the URL Render assigns (`https://<name>.onrender.com`) |
   | `SMTP_HOST/PORT/USER/PASSWORD/FROM` | optional — email stays disabled without them |

   `JWT_SECRET` is generated by Render automatically.
3. After the first deploy, run the schema once from Render's shell:
   Dashboard → your service → **Shell** → `npm run db:migrate` → `npm run db:seed`.
4. Verify: `https://<name>.onrender.com/api/health` must return
   `{"success":true,…}`.

### Stage D — frontend

**No changes required** — `public/js` calls `/api/…` with relative URLs from
the same origin, so forms, login, dashboards and portals work on the Render
URL automatically. CORS is not needed (frontend and API are same-origin), and
`helmet` already sets the security headers. No `localhost` or absolute
`http://` API URLs exist anywhere in `public/` (verified).

### Post-deploy test run

```powershell
$env:BASE_URL = 'https://<name>.onrender.com'
$env:DATABASE_URL = '<supabase-uri>'
npm test          # api-test.js + pg-test.js — creates and deletes its own test accounts
```

> **Uploads:** the Render free plan's disk is ephemeral — files under
> `uploads/` survive until the next deploy/restart. Attach a Render Disk and
> set `UPLOAD_DIR=/var/data/uploads` for permanent storage (see the commented
> block in `render.yaml`), or move files to Supabase Storage (roadmap).

---

## 13. Known Gaps / Roadmap

**Half-built (easy wins)**
- [x] Testimonials published to the homepage
- [x] Email notifications
- [ ] `project_updates.image` column exists but has no upload route
- [ ] `users.profile_image` exists but no avatar upload route
- [ ] `uploadProjectImage` middleware is exported but unused

**Missing features worth adding**
- [ ] Portfolio gallery with multiple images + lightbox
- [ ] Blog / insights section (SEO)
- [ ] Cost estimator calculator (lead magnet)
- [ ] Invoices & payment tracking (`budget` is free text today)
- [ ] Client self-service cancel/reschedule of bookings
- [ ] Appointment reminders (daily scheduler)
- [ ] Reports with date filters, charts and CSV export
- [ ] Merge the two support inboxes (`queries` vs `contact_messages`)

**Hardening**
- [ ] Rate limiting · CSRF tokens · email verification · 2FA · audit log
- [ ] Editable company settings (currently `.env` only)
- [ ] Move `uploads/` to Supabase Storage (the Render free plan's disk is ephemeral)

---

## 14. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Process exits: *"Unable to start — database connection failed"* | `DATABASE_URL` is missing/wrong or Supabase is unreachable. Check the pooler URI in `.env` (or Render env vars) and that it uses port **5432** (session pooler). |
| `SQL parameter mismatch` error | A query's `?` count doesn't match its parameters — a bug in the statement that `config/database.js` catches before it can mis-bind. |
| `EADDRINUSE :::3000` | A previous `node server.js` is still running — stop it, or use another `PORT`. |
| Contact form / project gallery returned 401 | Was a real bug (auth guard scoped to all of `/api`); fixed in `routes/projectRoutes.js` — guard now scoped to `/documents` + `/designs`. |
| Emails log `skipped (SMTP_HOST not set)` | Expected — fill in `SMTP_*` in `.env` to enable sending. |
| `{{tokens}}` visible in the page | A token name typo — `pageService` leaves unknown tokens untouched on purpose. |
