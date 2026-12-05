/* ==========================================================================
   Swastik Architects — CLIENT portal behaviour
   Each page announces itself with <body data-page="…">; the matching module
   is loaded below. All data comes from the API (no hard-coded content).
   ========================================================================== */

'use strict';

/* ============================================================== shell ==== */
const ClientShell = (() => {
  let me = null;

  function init() {
    const nav = document.querySelector('.portal-nav');
    const toggle = document.querySelector('.portal-toggle');
    const links = document.querySelector('.portal-links');

    if (toggle && nav) {
      toggle.addEventListener('click', () => {
        const open = nav.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      });
    }

    const page = document.body.dataset.page;
    if (links && page) {
      links.querySelectorAll('a[data-nav]').forEach((a) => {
        a.classList.toggle('is-active', a.dataset.nav === page);
      });
    }

    /* log out — handled once by SA.logout() in global.js */

    loadUser();
  }

  async function loadUser() {
    try {
      const res = await SA.api('/api/auth/me');
      me = res.data.user;
      const first = (me.name || '').split(' ')[0] || me.name;
      document.querySelectorAll('[data-user-name]').forEach((el) => (el.textContent = first));
      document.querySelectorAll('[data-user-avatar]').forEach((el) => {
        el.src = me.profile_image || '/images/default-avatar.svg';
        el.alt = `${me.name} profile image`;
      });
    } catch {
      /* 401 → SA.api already redirected to /login */
    }
  }

  return { init, getUser: () => me };
})();

function setFieldError(id, message) {
  const slot = document.querySelector(`[data-error-for="${id}"]`);
  const input = document.getElementById(id);
  if (slot) slot.textContent = message || '';
  if (input) input.classList.toggle('is-invalid', Boolean(message));
}

function clearFieldErrors(form) {
  form.querySelectorAll('.field-error').forEach((el) => (el.textContent = ''));
  form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
}

/* ========================================================= dashboard ===== */
function initDashboard() {
  const statGrid = document.getElementById('stat-grid');

  async function load() {
    try {
      const [projectsRes, updatesRes, docsRes, apptRes, bookRes, notifRes] = await Promise.all([
        SA.api('/api/client/projects'),
        SA.api('/api/client/updates'),
        SA.api('/api/client/documents'),
        SA.api('/api/client/appointments'),
        SA.api('/api/client/bookings'),
        SA.api('/api/notifications?limit=6')
      ]);

      const summary = projectsRes.data.summary;
      const updates = updatesRes.data.updates || [];
      const docs = docsRes.data.documents || [];
      const appts = apptRes.data.appointments || [];
      const bookings = bookRes.data.bookings || [];
      const notifs = notifRes.data.notifications || [];
      const upcoming = apptRes.data.upcoming;
      const pendingBookings = bookings.filter((b) => b.status === 'Pending').length;

      document.getElementById('card-active').textContent = summary.active;
      document.getElementById('card-completed').textContent = summary.completed;

      statGrid.innerHTML = `
        <div class="stat-card">
          <div class="stat-icon" aria-hidden="true"><i class="fa-solid fa-compass-drafting"></i></div>
          <span class="stat-value">${summary.active}</span>
          <span class="stat-label">Active Projects</span>
          <a class="stat-link" href="/client/projects">View projects →</a>
        </div>
        <div class="stat-card">
          <div class="stat-icon" aria-hidden="true"><i class="fa-solid fa-circle-check"></i></div>
          <span class="stat-value">${summary.completed}</span>
          <span class="stat-label">Completed Projects</span>
          <a class="stat-link" href="/client/projects">View archive →</a>
        </div>
        <div class="stat-card">
          <div class="stat-icon" aria-hidden="true"><i class="fa-solid fa-file-lines"></i></div>
          <span class="stat-value">${docs.length}</span>
          <span class="stat-label">Documents</span>
          <a class="stat-link" href="/client/documents">Open files →</a>
        </div>
        <div class="stat-card">
          <div class="stat-icon" aria-hidden="true"><i class="fa-regular fa-bell"></i></div>
          <span class="stat-value">${notifRes.data.unread}</span>
          <span class="stat-label">Unread Notifications</span>
          <a class="stat-link" href="/client/notifications">Open inbox →</a>
        </div>`;

      const latest = updates[0];
      document.getElementById('latest-update').textContent = latest
        ? `${latest.project_name}: ${latest.title} (${SA.formatDate(latest.created_at)})`
        : 'No project updates yet — check back soon.';

      document.getElementById('doc-summary').textContent = docs.length
        ? `${docs.length} file${docs.length === 1 ? '' : 's'} available across your projects.`
        : 'No documents have been shared yet.';

      document.getElementById('appt-summary').textContent = upcoming
        ? `Upcoming: ${SA.formatDate(upcoming.date)} at ${upcoming.time} · ${upcoming.status}`
        : appts.length
          ? `${appts.length} appointment(s) on record.`
          : 'No appointments scheduled yet.';

      const activity = document.getElementById('activity-panel');
      const items = [
        ...updates.slice(0, 4).map((u) => ({
          kind: 'Update',
          title: u.title,
          text: `${u.project_name} — ${u.description}`,
          date: u.created_at
        })),
        ...bookings.slice(0, 3).map((b) => ({
          kind: 'Booking',
          title: `${b.project_type} consultation · ${b.status}`,
          text: `${SA.formatDate(b.preferred_date)} at ${b.preferred_time} — ${b.project_location}`,
          date: b.created_at
        })),
        ...notifs.slice(0, 4).map((n) => ({
          kind: 'Notification',
          title: n.title,
          text: n.message,
          date: n.created_at
        }))
      ]
        .sort((a, b) => new Date(b.date) - new Date(a.date))
        .slice(0, 7);

      if (!items.length) {
        activity.innerHTML = SA.emptyState({
          title: 'Nothing here yet',
          text: 'Project updates, bookings and notifications will appear here.',
          icon: 'fa-clock-rotate-left',
          action: { href: '/client/book-design', label: 'Book a consultation' }
        });
        return;
      }

      activity.innerHTML = `
        <div class="timeline">
          ${items
            .map(
              (item) => `
            <div class="timeline-item is-done">
              <span class="time">${SA.formatDateTime(item.date)} · ${item.kind}</span>
              <h4>${SA.escapeHtml(item.title)}</h4>
              <p>${SA.escapeHtml(item.text)}</p>
            </div>`
            )
            .join('')}
        </div>`;

      if (pendingBookings) {
        document.getElementById('appt-summary').textContent +=
          ` ${pendingBookings} booking request(s) awaiting confirmation.`;
      }
    } catch (err) {
      statGrid.innerHTML = SA.errorState(err.message);
      const retry = statGrid.querySelector('[data-retry]');
      if (retry) retry.addEventListener('click', initDashboard);
    }
  }

  load();
}

/* =========================================================== projects ==== */
function initProjects() {
  const list = document.getElementById('projects-list');
  const summary = document.getElementById('projects-summary');

  function row(p) {
    return `
      <article class="project-row">
        <div class="row-thumb">
          <img src="${SA.escapeHtml(p.cover_image || '/images/project-1.svg')}"
               alt="Illustration for ${SA.escapeHtml(p.project_name)}" loading="lazy">
        </div>
        <div class="row-body">
          <div style="display:flex; gap:.6rem; align-items:center; flex-wrap:wrap; margin-bottom:.4rem;">
            ${SA.badge(p.status)}
            <span class="muted" style="font-size:var(--fs-xs); text-transform:uppercase; letter-spacing:.08em;">
              ${SA.escapeHtml(p.project_type)}
            </span>
          </div>
          <h3>${SA.escapeHtml(p.project_name)}</h3>
          <div class="project-meta">
            <span><i class="fa-solid fa-location-dot" aria-hidden="true"></i> ${SA.escapeHtml(p.location)}</span>
            <span><i class="fa-solid fa-user architect" aria-hidden="true"></i> ${SA.escapeHtml(p.architect || '—')}</span>
            <span><i class="fa-regular fa-calendar" aria-hidden="true"></i> ${SA.formatDate(p.start_date)} → ${SA.formatDate(p.expected_completion)}</span>
          </div>
          <div class="progress" role="progressbar" aria-valuenow="${Number(p.progress) || 0}" aria-valuemin="0" aria-valuemax="100">
            <span style="width:${Number(p.progress) || 0}%"></span>
          </div>
          <div class="progress-label"><span>Progress</span><span>${Number(p.progress) || 0}%</span></div>
        </div>
        <div class="row-actions">
          <a class="btn btn-primary btn-sm" href="/client/project?id=${p.id}">View Project</a>
          <a class="btn btn-outline btn-sm" href="/client/updates">Latest Updates</a>
        </div>
      </article>`;
  }

  async function load() {
    list.innerHTML = SA.loadingState('Loading projects…');
    try {
      const res = await SA.api('/api/client/projects');
      const projects = res.data.projects || [];
      summary.textContent = projects.length
        ? `${res.data.summary.active} active · ${res.data.summary.completed} completed · ${res.data.summary.total} total`
        : 'No projects yet.';

      if (!projects.length) {
        list.innerHTML = SA.emptyState({
          title: 'No projects found',
          text: 'Once your project is created, it will appear here.',
          icon: 'fa-compass-drafting',
          action: { href: '/client/book-design', label: 'Book a consultation' }
        });
        return;
      }
      list.innerHTML = projects.map(row).join('');
    } catch (err) {
      list.innerHTML = SA.errorState(err.message);
      const retry = list.querySelector('[data-retry]');
      if (retry) retry.addEventListener('click', load);
    }
  }

  load();
}

/* ==================================================== project details ==== */
const MILESTONES = [
  { key: 'Planning', label: 'Planning' },
  { key: 'Design', label: 'Architectural Design' },
  { key: 'Approval', label: 'Approval' },
  { key: 'Construction', label: 'Structural Work' },
  { key: 'Interior', label: 'Interior Work' },
  { key: 'Completed', label: 'Final Inspection' },
  { key: 'Handover', label: 'Handover' }
];

function initProjectDetails() {
  const root = document.getElementById('project-detail');
  const id = Number(SA.qs('id'));

  if (!Number.isInteger(id) || id <= 0) {
    root.innerHTML = SA.errorState('Please choose a project from your list.');
    return;
  }

  function milestones(status) {
    const order = ['Planning', 'Design', 'Approval', 'Construction', 'Interior', 'Completed'];
    let idx = order.indexOf(status);
    if (idx < 0) idx = 0;
    const isDone = status === 'Completed';

    return MILESTONES.map((m, i) => {
      let cls = '';
      if (isDone) cls = 'done';
      else if (i < idx + 1) cls = i === idx ? 'current' : 'done';
      const icon =
        cls === 'done'
          ? '<i class="fa-solid fa-check" aria-hidden="true"></i>'
          : cls === 'current'
            ? '<i class="fa-solid fa-arrow-right" aria-hidden="true"></i>'
            : '<i class="fa-regular fa-circle" aria-hidden="true"></i>';
      return `<li class="${cls}"><span class="dot">${icon}</span>${m.label}</li>`;
    }).join('');
  }

  async function load() {
    root.innerHTML = SA.loadingState('Loading project…');
    try {
      const res = await SA.api(`/api/client/projects/${id}`);
      const { project: p, updates, designs, documents } = res.data;

      root.innerHTML = `
        <div class="portal-section-head">
          <div>
            <a class="link-accent" href="/client/projects" style="font-size:var(--fs-xs); text-transform:uppercase; letter-spacing:.1em;">
              <i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Back to projects
            </a>
            <h1 style="font-size: clamp(1.4rem, 3vw, 2rem); margin: .5rem 0 .3rem;">${SA.escapeHtml(p.project_name)}</h1>
            <div style="display:flex; gap:.7rem; align-items:center; flex-wrap:wrap;">
              ${SA.badge(p.status)}
              <span class="muted" style="font-size:var(--fs-xs);">${SA.escapeHtml(p.project_type)}</span>
            </div>
          </div>
          <a class="btn btn-primary btn-sm" href="/client/book-design">Book a consultation</a>
        </div>

        <section class="portal-section">
          <div class="panel-split">
            <div class="panel">
              <h3>Project Overview</h3>
              <div class="project-meta" style="font-size:var(--fs-sm); flex-direction:column; gap:.6rem;">
                <span><i class="fa-solid fa-location-dot" aria-hidden="true"></i> ${SA.escapeHtml(p.location)}</span>
                <span><i class="fa-solid fa-user-pen" aria-hidden="true"></i> ${SA.escapeHtml(p.architect || '—')}</span>
                <span><i class="fa-regular fa-calendar" aria-hidden="true"></i> Start: ${SA.formatDate(p.start_date)}</span>
                <span><i class="fa-regular fa-calendar-check" aria-hidden="true"></i> Expected: ${SA.formatDate(p.expected_completion)}</span>
                <span><i class="fa-solid fa-signal" aria-hidden="true"></i> Status: ${SA.escapeHtml(p.status)}</span>
                ${p.budget ? `<span><i class="fa-solid fa-coins" aria-hidden="true"></i> Budget: ${SA.escapeHtml(p.budget)}</span>` : ''}
              </div>
              ${p.description ? `<p class="muted" style="margin-top:1rem; font-size:var(--fs-sm);">${SA.escapeHtml(p.description)}</p>` : ''}

              <div class="progress" style="margin-top:1.2rem;" role="progressbar"
                   aria-valuenow="${Number(p.progress) || 0}" aria-valuemin="0" aria-valuemax="100">
                <span style="width:${Number(p.progress) || 0}%"></span>
              </div>
              <div class="progress-label"><span>Overall progress</span><span>${Number(p.progress) || 0}%</span></div>
            </div>

            <div class="panel">
              <h3>Project Timeline</h3>
              <ul class="milestones">${milestones(p.status)}</ul>
            </div>
          </div>
        </section>

        <section class="portal-section">
          <div class="portal-section-head"><div><h2>Construction Updates</h2><p>Newest first.</p></div></div>
          <div class="panel">
            ${
              updates.length
                ? `<div class="timeline">${updates
                    .map(
                      (u) => `
                  <div class="timeline-item ${Number(u.progress) >= Number(p.progress) ? 'is-current' : 'is-done'}">
                    <span class="time">${SA.formatDate(u.created_at)}${u.status ? ` · ${SA.escapeHtml(u.status)}` : ''}</span>
                    <h4>${SA.escapeHtml(u.title)}</h4>
                    <p>${SA.escapeHtml(u.description)}</p>
                    <div class="progress" style="max-width:320px; margin-top:.6rem;" role="progressbar"
                         aria-valuenow="${Number(u.progress) || 0}" aria-valuemin="0" aria-valuemax="100">
                      <span style="width:${Number(u.progress) || 0}%"></span>
                    </div>
                    <div class="progress-label" style="max-width:320px;"><span>Progress</span><span>${Number(u.progress) || 0}%</span></div>
                  </div>`
                    )
                    .join('')}</div>`
                : SA.emptyState({ title: 'No updates yet', text: 'Construction updates will appear here.', icon: 'fa-chart-line' })
            }
          </div>
        </section>

        <section class="portal-section">
          <div class="portal-section-head"><div><h2>Designs</h2><p>Plans, renders and drawings.</p></div>
            <a class="btn btn-outline btn-sm" href="/client/designs">All designs</a></div>
          <div class="media-grid">
            ${
              designs.length
                ? designs
                    .map(
                      (d) => `
              <article class="media-card">
                <div class="thumb"><img src="${SA.escapeHtml(d.file_path)}" alt="${SA.escapeHtml(d.title)}" loading="lazy"></div>
                <div class="media-body">
                  <h3>${SA.escapeHtml(d.title)}</h3>
                  <p class="meta">${SA.escapeHtml(d.file_type || 'Design')} · ${SA.formatDate(d.uploaded_at)}</p>
                  <div class="media-actions">
                    <a class="btn btn-outline btn-sm" href="/api/designs/${d.id}/file" target="_blank" rel="noopener">View</a>
                    <a class="btn btn-primary btn-sm" href="/api/designs/${d.id}/file" download>Download</a>
                  </div>
                </div>
              </article>`
                    )
                    .join('')
                : `<div style="grid-column:1/-1">${SA.emptyState({ title: 'No designs yet', text: 'Drawings will appear here once issued.', icon: 'fa-compass-drafting' })}</div>`
            }
          </div>
        </section>

        <section class="portal-section">
          <div class="portal-section-head"><div><h2>Documents</h2><p>Quotations, agreements and reports.</p></div>
            <a class="btn btn-outline btn-sm" href="/client/documents">All documents</a></div>
          <div class="media-grid">
            ${
              documents.length
                ? documents
                    .map(
                      (d) => `
              <article class="media-card">
                <div class="thumb"><i class="fa-solid fa-file-pdf file-icon" aria-hidden="true"></i></div>
                <div class="media-body">
                  <h3>${SA.escapeHtml(d.title)}</h3>
                  <p class="meta">${SA.escapeHtml(d.file_type || 'File')} ${d.file_size ? `· ${SA.escapeHtml(d.file_size)}` : ''} · ${SA.formatDate(d.uploaded_at)}</p>
                  <div class="media-actions">
                    <a class="btn btn-primary btn-sm" href="/api/documents/${d.id}/download">Download</a>
                  </div>
                </div>
              </article>`
                    )
                    .join('')
                : `<div style="grid-column:1/-1">${SA.emptyState({ title: 'No documents yet', text: 'Documents will appear here once uploaded.', icon: 'fa-file-lines' })}</div>`
            }
          </div>
        </section>`;
    } catch (err) {
      root.innerHTML = SA.errorState(err.message);
      const retry = root.querySelector('[data-retry]');
      if (retry) retry.addEventListener('click', load);
    }
  }

  load();
}

/* ========================================================== book design == */
function initBookDesign() {
  const form = document.getElementById('booking-form');
  const history = document.getElementById('booking-history');

  // dates in the past are rejected client- AND server-side
  const dateInput = document.getElementById('preferred_date');
  const today = new Date().toISOString().slice(0, 10);
  dateInput.min = today;

  async function loadHistory() {
    try {
      const res = await SA.api('/api/client/bookings');
      const bookings = res.data.bookings || [];
      if (!bookings.length) {
        history.innerHTML = SA.emptyState({
          title: 'No booking requests yet',
          text: 'Your consultation requests will be listed here.',
          icon: 'fa-calendar-check'
        });
        return;
      }
      history.innerHTML = `
        <div class="portal-table-wrap">
          <table class="portal-table">
            <thead><tr><th>Date</th><th>Time</th><th>Type</th><th>Location</th><th>Status</th></tr></thead>
            <tbody>
              ${bookings
                .slice(0, 8)
                .map(
                  (b) => `
                <tr>
                  <td>${SA.formatDate(b.preferred_date)}</td>
                  <td>${SA.escapeHtml(b.preferred_time)}</td>
                  <td>${SA.escapeHtml(b.project_type)}</td>
                  <td>${SA.escapeHtml(b.project_location)}</td>
                  <td>${SA.badge(b.status)}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`;
    } catch (err) {
      history.innerHTML = SA.errorState(err.message);
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(form);

    const val = (id) => document.getElementById(id).value.trim();
    const body = {
      project_type: val('project_type'),
      project_location: val('project_location'),
      preferred_date: val('preferred_date'),
      preferred_time: val('preferred_time'),
      budget: val('budget'),
      description: val('description'),
      additional_requirements: val('additional_requirements')
    };

    let ok = true;
    if (!body.project_type) { setFieldError('project_type', 'Please choose a project type.'); ok = false; }
    if (!body.project_location) { setFieldError('project_location', 'Please enter the project location.'); ok = false; }
    if (!body.preferred_date) { setFieldError('preferred_date', 'Please choose a preferred date.'); ok = false; }
    else if (body.preferred_date < today) { setFieldError('preferred_date', 'The date cannot be in the past.'); ok = false; }
    if (!body.preferred_time) { setFieldError('preferred_time', 'Please choose a preferred time.'); ok = false; }
    if (!body.description) { setFieldError('description', 'Please describe your project.'); ok = false; }

    if (!ok) {
      SA.toast('Please complete all required fields.', 'warning');
      return;
    }

    const submit = document.getElementById('booking-submit');
    SA.setLoading(submit, true, 'Submitting…');

    try {
      const res = await SA.api('/api/bookings', { method: 'POST', body });
      SA.toast(res.message, 'success');
      form.reset();
      dateInput.min = today;
      loadHistory();
      SA.refreshUnread();
    } catch (err) {
      SA.toast(err.message, 'error');
    } finally {
      SA.setLoading(submit, false);
    }
  });

  loadHistory();
}

/* ======================================================== appointments === */
function initAppointments() {
  const panel = document.getElementById('appointments-panel');

  async function load() {
    panel.innerHTML = SA.loadingState('Loading appointments…');
    try {
      const res = await SA.api('/api/client/appointments');
      const items = res.data.appointments || [];

      if (!items.length) {
        panel.innerHTML = SA.emptyState({
          title: 'No appointments yet',
          text: 'Book a consultation and your appointments will appear here.',
          icon: 'fa-calendar-days',
          action: { href: '/client/book-design', label: 'Book a consultation' }
        });
        return;
      }

      panel.innerHTML = `
        <div class="portal-table-wrap">
          <table class="portal-table">
            <thead>
              <tr><th>Date</th><th>Time</th><th>Purpose</th><th>Meeting Type</th><th>Status</th></tr>
            </thead>
            <tbody>
              ${items
                .map(
                  (a) => `
                <tr>
                  <td>${SA.formatDate(a.date)}</td>
                  <td>${SA.escapeHtml(a.time)}</td>
                  <td>${SA.escapeHtml(a.purpose)}${a.booking_project_type ? `<br><span class="muted" style="font-size:var(--fs-xs);">${SA.escapeHtml(a.booking_project_type)}</span>` : ''}</td>
                  <td>${SA.escapeHtml(a.meeting_type || '—')}</td>
                  <td>${SA.badge(a.status)}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`;
    } catch (err) {
      panel.innerHTML = SA.errorState(err.message);
      const retry = panel.querySelector('[data-retry]');
      if (retry) retry.addEventListener('click', load);
    }
  }

  load();
}

/* ============================================================= updates === */
function initUpdates() {
  const panel = document.getElementById('updates-panel');

  async function load() {
    panel.innerHTML = SA.loadingState('Loading updates…');
    try {
      const res = await SA.api('/api/client/updates');
      const updates = res.data.updates || [];

      if (!updates.length) {
        panel.innerHTML = SA.emptyState({
          title: 'No updates yet',
          text: 'Progress reports will appear here as your project advances.',
          icon: 'fa-chart-line'
        });
        return;
      }

      panel.innerHTML = updates
        .map(
          (u) => `
        <article class="project-row">
          <div class="row-thumb">
            <img src="${SA.escapeHtml(u.image || '/images/project-1.svg')}" alt="Update illustration for ${SA.escapeHtml(u.project_name)}" loading="lazy">
          </div>
          <div class="row-body">
            <span class="time" style="font-size:var(--fs-xs); color:var(--accent); text-transform:uppercase; letter-spacing:.08em;">
              ${SA.formatDate(u.created_at)}${u.status ? ` · ${SA.escapeHtml(u.status)}` : ''}
            </span>
            <h3 style="margin-top:.3rem;">${SA.escapeHtml(u.title)}</h3>
            <div class="project-meta"><span><i class="fa-solid fa-compass-drafting" aria-hidden="true"></i> ${SA.escapeHtml(u.project_name)}</span></div>
            <p class="muted" style="font-size:var(--fs-sm);">${SA.escapeHtml(u.description)}</p>
            <div class="progress" role="progressbar" aria-valuenow="${Number(u.progress) || 0}" aria-valuemin="0" aria-valuemax="100">
              <span style="width:${Number(u.progress) || 0}%"></span>
            </div>
            <div class="progress-label"><span>Progress at this update</span><span>${Number(u.progress) || 0}%</span></div>
          </div>
          <div class="row-actions">
            <a class="btn btn-outline btn-sm" href="/client/project?id=${u.project_id}">Open Project</a>
          </div>
        </article>`
        )
        .join('');
    } catch (err) {
      panel.innerHTML = SA.errorState(err.message);
      const retry = panel.querySelector('[data-retry]');
      if (retry) retry.addEventListener('click', load);
    }
  }

  load();
}

/* ============================================================= designs === */
function initDesigns() {
  const panel = document.getElementById('designs-panel');

  async function load() {
    panel.innerHTML = SA.loadingState('Loading designs…');
    try {
      const res = await SA.api('/api/client/designs');
      const designs = res.data.designs || [];

      if (!designs.length) {
        panel.innerHTML = SA.emptyState({
          title: 'No designs yet',
          text: 'Floor plans and renders will appear here once they are issued.',
          icon: 'fa-compass-drafting'
        });
        return;
      }

      panel.innerHTML = designs
        .map(
          (d) => `
        <article class="media-card">
          <div class="thumb"><img src="${SA.escapeHtml(d.file_path)}" alt="${SA.escapeHtml(d.title)}" loading="lazy"></div>
          <div class="media-body">
            <span class="badge badge-info" style="align-self:flex-start; margin-bottom:.5rem;">${SA.escapeHtml(d.file_type || 'Design')}</span>
            <h3>${SA.escapeHtml(d.title)}</h3>
            <p class="meta">${SA.escapeHtml(d.project_name)}<br>${SA.formatDate(d.uploaded_at)}${d.file_size ? ` · ${SA.escapeHtml(d.file_size)}` : ''}</p>
            ${d.description ? `<p class="muted" style="font-size:var(--fs-xs); margin-bottom:.7rem;">${SA.escapeHtml(d.description)}</p>` : ''}
            <div class="media-actions">
              <a class="btn btn-outline btn-sm" href="/api/designs/${d.id}/file" target="_blank" rel="noopener">View</a>
              <a class="btn btn-primary btn-sm" href="/api/designs/${d.id}/file" download>Download</a>
            </div>
          </div>
        </article>`
        )
        .join('');
    } catch (err) {
      panel.innerHTML = SA.errorState(err.message);
      const retry = panel.querySelector('[data-retry]');
      if (retry) retry.addEventListener('click', load);
    }
  }

  load();
}

/* ========================================================== documents ==== */
function initDocuments() {
  const panel = document.getElementById('documents-panel');

  async function load() {
    panel.innerHTML = SA.loadingState('Loading documents…');
    try {
      const res = await SA.api('/api/client/documents');
      const documents = res.data.documents || [];

      if (!documents.length) {
        panel.innerHTML = SA.emptyState({
          title: 'No documents yet',
          text: 'Quotations, agreements and reports will appear here.',
          icon: 'fa-file-lines'
        });
        return;
      }

      panel.innerHTML = documents
        .map(
          (d) => `
        <article class="media-card">
          <div class="thumb"><i class="fa-solid fa-file-pdf file-icon" aria-hidden="true"></i></div>
          <div class="media-body">
            <span class="badge badge-neutral" style="align-self:flex-start; margin-bottom:.5rem;">${SA.escapeHtml(d.file_type || 'File')}</span>
            <h3>${SA.escapeHtml(d.title)}</h3>
            <p class="meta">${SA.escapeHtml(d.project_name)}<br>${SA.formatDate(d.uploaded_at)}${d.file_size ? ` · ${SA.escapeHtml(d.file_size)}` : ''}</p>
            ${d.description ? `<p class="muted" style="font-size:var(--fs-xs); margin-bottom:.7rem;">${SA.escapeHtml(d.description)}</p>` : ''}
            <div class="media-actions">
              <a class="btn btn-primary btn-sm" href="/api/documents/${d.id}/download">
                <i class="fa-solid fa-download" aria-hidden="true"></i> Download
              </a>
            </div>
          </div>
        </article>`
        )
        .join('');
    } catch (err) {
      panel.innerHTML = SA.errorState(err.message);
      const retry = panel.querySelector('[data-retry]');
      if (retry) retry.addEventListener('click', load);
    }
  }

  load();
}

/* =========================================================== feedback ==== */
function initFeedback() {
  const form = document.getElementById('feedback-form');
  const history = document.getElementById('feedback-history');
  const select = document.getElementById('project_id');
  const ratingInput = document.getElementById('rating');
  const stars = Array.from(document.querySelectorAll('#star-rating .star'));

  stars.forEach((star) => {
    star.addEventListener('click', () => {
      const value = Number(star.dataset.value);
      ratingInput.value = String(value);
      stars.forEach((s) => {
        const on = Number(s.dataset.value) <= value;
        s.classList.toggle('is-active', on);
        s.innerHTML = `<i class="${on ? 'fa-solid' : 'fa-regular'} fa-star" aria-hidden="true"></i>`;
        s.setAttribute('aria-checked', String(Number(s.dataset.value) === value));
      });
      setFieldError('rating', '');
    });
  });

  async function loadProjects() {
    try {
      const res = await SA.api('/api/client/projects');
      const projects = res.data.projects || [];
      select.innerHTML =
        `<option value="">Select a project…</option>` +
        projects.map((p) => `<option value="${p.id}">${SA.escapeHtml(p.project_name)}</option>`).join('');
      if (!projects.length) {
        SA.toast('You need an active project before submitting feedback.', 'warning');
      }
    } catch {
      select.innerHTML = `<option value="">Unable to load projects</option>`;
    }
  }

  async function loadHistory() {
    try {
      const res = await SA.api('/api/client/feedback');
      const items = res.data.feedback || [];
      if (!items.length) {
        history.innerHTML = SA.emptyState({
          title: 'No feedback yet',
          text: 'Your submitted feedback will be listed here.',
          icon: 'fa-star'
        });
        return;
      }
      history.innerHTML = items
        .map(
          (f) => `
        <div style="padding: .9rem 0; border-bottom: 1px solid var(--line);">
          <div style="display:flex; justify-content:space-between; gap:.8rem; flex-wrap:wrap; align-items:center;">
            <strong style="font-size:var(--fs-sm);">${SA.escapeHtml(f.project_name || 'Project')}</strong>
            <span>${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)} <span class="muted" style="font-size:var(--fs-xs);">(${f.rating}/5)</span></span>
          </div>
          <p class="muted" style="font-size:var(--fs-sm); margin:.4rem 0;">${SA.escapeHtml(f.message)}</p>
          <span style="font-size:var(--fs-xs); color:var(--muted);">${SA.formatDate(f.created_at)} · ${f.status}</span>
        </div>`
        )
        .join('');
    } catch (err) {
      history.innerHTML = SA.errorState(err.message);
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(form);

    const body = {
      project_id: select.value,
      rating: ratingInput.value,
      message: document.getElementById('message').value.trim()
    };

    let ok = true;
    if (!body.project_id) { setFieldError('project_id', 'Please choose a project.'); ok = false; }
    if (!body.rating) { setFieldError('rating', 'Please select a rating.'); ok = false; }
    if (!body.message) { setFieldError('message', 'Please write a message.'); ok = false; }

    if (!ok) {
      SA.toast('Please complete all required fields.', 'warning');
      return;
    }

    const submit = document.getElementById('feedback-submit');
    SA.setLoading(submit, true, 'Submitting…');

    try {
      const res = await SA.api('/api/client/feedback', { method: 'POST', body });
      SA.toast(res.message, 'success');
      form.reset();
      ratingInput.value = '';
      stars.forEach((s) => {
        s.classList.remove('is-active');
        s.innerHTML = '<i class="fa-regular fa-star" aria-hidden="true"></i>';
        s.setAttribute('aria-checked', 'false');
      });
      loadHistory();
      SA.refreshUnread();
    } catch (err) {
      SA.toast(err.message, 'error');
    } finally {
      SA.setLoading(submit, false);
    }
  });

  loadProjects();
  loadHistory();
}

/* ============================================================= queries === */
function initQueries() {
  const form = document.getElementById('query-form');
  const history = document.getElementById('query-history');

  async function load() {
    try {
      const res = await SA.api('/api/client/queries');
      const items = res.data.queries || [];
      if (!items.length) {
        history.innerHTML = SA.emptyState({
          title: 'No queries yet',
          text: 'Ask a question and the response will stay here.',
          icon: 'fa-comments'
        });
        return;
      }

      history.innerHTML = items
        .map(
          (q) => `
        <div style="padding:1rem 0; border-bottom:1px solid var(--line);">
          <div style="display:flex; justify-content:space-between; gap:.8rem; flex-wrap:wrap; align-items:center;">
            <strong style="font-size:var(--fs-sm);">${SA.escapeHtml(q.subject)}</strong>
            ${SA.badge(q.status)}
          </div>
          <p class="muted" style="font-size:var(--fs-sm); margin:.5rem 0;">${SA.escapeHtml(q.message)}</p>
          ${
            q.admin_response
              ? `<div style="background:var(--background); border-left:3px solid var(--accent); padding:.7rem .9rem; border-radius:var(--radius-sm); font-size:var(--fs-sm);">
                   <strong style="font-size:var(--fs-xs); text-transform:uppercase; letter-spacing:.1em; color:var(--accent);">Response from the team</strong>
                   <p style="margin:.4rem 0 0;">${SA.escapeHtml(q.admin_response)}</p>
                   <span class="muted" style="font-size:var(--fs-xs);">${SA.formatDateTime(q.responded_at)}</span>
                 </div>`
              : `<span class="muted" style="font-size:var(--fs-xs);">Sent ${SA.formatDateTime(q.created_at)} · awaiting response</span>`
          }
        </div>`
        )
        .join('');
    } catch (err) {
      history.innerHTML = SA.errorState(err.message);
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(form);

    const body = {
      subject: document.getElementById('subject').value.trim(),
      message: document.getElementById('message').value.trim()
    };

    let ok = true;
    if (!body.subject) { setFieldError('subject', 'Please enter a subject.'); ok = false; }
    if (!body.message) { setFieldError('message', 'Please enter your message.'); ok = false; }
    if (!ok) {
      SA.toast('Please complete all required fields.', 'warning');
      return;
    }

    const submit = document.getElementById('query-submit');
    SA.setLoading(submit, true, 'Sending…');

    try {
      const res = await SA.api('/api/client/queries', { method: 'POST', body });
      SA.toast(res.message, 'success');
      form.reset();
      load();
      SA.refreshUnread();
    } catch (err) {
      SA.toast(err.message, 'error');
    } finally {
      SA.setLoading(submit, false);
    }
  });

  load();
}

/* ======================================================= notifications === */
function initNotifications() {
  const panel = document.getElementById('notif-panel');
  const summary = document.getElementById('notif-summary');
  const filterBtn = document.getElementById('filter-unread');
  const markAllBtn = document.getElementById('mark-all');
  let unreadOnly = false;

  const ICONS = {
    booking: 'fa-calendar-check',
    appointment: 'fa-calendar-days',
    project: 'fa-compass-drafting',
    update: 'fa-chart-line',
    design: 'fa-compass-drafting',
    document: 'fa-file-lines',
    query: 'fa-comments',
    feedback: 'fa-star',
    account: 'fa-user-plus',
    system: 'fa-bell'
  };

  async function load() {
    panel.innerHTML = SA.loadingState('Loading notifications…');
    try {
      const res = await SA.api(`/api/notifications?limit=60${unreadOnly ? '&filter=unread' : ''}`);
      const items = res.data.notifications || [];
      summary.textContent = `${res.data.unread} unread of ${res.data.total} total`;

      if (!items.length) {
        panel.innerHTML = SA.emptyState({
          title: unreadOnly ? 'No unread notifications' : 'No notifications yet',
          text: 'Booking confirmations, project updates and responses will appear here.',
          icon: 'fa-bell'
        });
        return;
      }

      panel.innerHTML = items
        .map(
          (n) => `
        <div class="notif-item ${n.is_read ? '' : 'is-unread'}" data-id="${n.id}">
          <div class="n-icon" aria-hidden="true"><i class="fa-solid ${ICONS[n.type] || ICONS.system}"></i></div>
          <div>
            <h4>${SA.escapeHtml(n.title)}</h4>
            <p>${SA.escapeHtml(n.message)}</p>
            <span class="n-time">${SA.formatDateTime(n.created_at)}</span>
          </div>
          <div class="n-actions">
            ${n.is_read ? '' : `<button class="btn btn-outline btn-sm" type="button" data-read>Mark as read</button>`}
            ${n.link && n.link !== '#' ? `<a class="btn btn-primary btn-sm" href="${SA.escapeHtml(n.link)}">Open</a>` : ''}
          </div>
        </div>`
        )
        .join('');
    } catch (err) {
      panel.innerHTML = SA.errorState(err.message);
      const retry = panel.querySelector('[data-retry]');
      if (retry) retry.addEventListener('click', load);
    }
  }

  panel.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-read]');
    if (!btn) return;
    const item = btn.closest('.notif-item');
    try {
      await SA.api(`/api/notifications/${item.dataset.id}/read`, { method: 'POST' });
      item.classList.remove('is-unread');
      btn.remove();
      SA.refreshUnread();
      if (unreadOnly) load();
    } catch (err) {
      SA.toast(err.message, 'error');
    }
  });

  filterBtn.addEventListener('click', () => {
    unreadOnly = !unreadOnly;
    filterBtn.classList.toggle('btn-primary', unreadOnly);
    filterBtn.classList.toggle('btn-outline', !unreadOnly);
    filterBtn.setAttribute('aria-pressed', String(unreadOnly));
    filterBtn.textContent = unreadOnly ? 'Show all' : 'Unread only';
    load();
  });

  markAllBtn.addEventListener('click', async () => {
    SA.setLoading(markAllBtn, true, 'Marking…');
    try {
      const res = await SA.api('/api/notifications/read-all', { method: 'POST' });
      SA.toast(res.message, 'success');
      SA.refreshUnread();
      load();
    } catch (err) {
      SA.toast(err.message, 'error');
    } finally {
      SA.setLoading(markAllBtn, false);
    }
  });

  load();
}

/* ============================================================ profile ==== */
function initProfile() {
  const form = document.getElementById('profile-form');

  async function load() {
    try {
      const res = await SA.api('/api/client/profile');
      const u = res.data.user;

      document.getElementById('name').value = u.name || '';
      document.getElementById('email').value = u.email || '';
      document.getElementById('phone').value = u.phone || '';
      document.getElementById('address').value = u.address || '';
      document.getElementById('city').value = u.city || '';
      document.getElementById('state').value = u.state || '';

      document.getElementById('profile-name').textContent = u.name;
      document.getElementById('profile-email').textContent = u.email;
      document.getElementById('profile-meta').textContent =
        `Member since ${SA.formatDate(u.created_at)} · ${u.role === 'admin' ? 'Administrator' : 'Client'}`;
      document.getElementById('profile-avatar').src = u.profile_image || '/images/default-avatar.svg';
      document.getElementById('profile-avatar').alt = `${u.name} profile photo`;
    } catch (err) {
      SA.toast(err.message, 'error');
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(form);

    const body = {
      name: document.getElementById('name').value.trim(),
      phone: document.getElementById('phone').value.trim(),
      address: document.getElementById('address').value.trim(),
      city: document.getElementById('city').value.trim(),
      state: document.getElementById('state').value.trim()
    };

    if (!body.name) {
      setFieldError('name', 'Please enter your name.');
      SA.toast('Please enter your name.', 'warning');
      return;
    }

    const submit = document.getElementById('profile-submit');
    SA.setLoading(submit, true, 'Saving…');

    try {
      const res = await SA.api('/api/client/profile', { method: 'PUT', body });
      SA.toast(res.message, 'success');
      load();
    } catch (err) {
      SA.toast(err.message, 'error');
    } finally {
      SA.setLoading(submit, false);
    }
  });

  load();
}

/* ========================================================== bootstrap ==== */
document.addEventListener('DOMContentLoaded', () => {
  ClientShell.init();

  const PAGES = {
    dashboard: initDashboard,
    projects: initProjects,
    'project-details': initProjectDetails,
    'book-design': initBookDesign,
    appointments: initAppointments,
    updates: initUpdates,
    designs: initDesigns,
    documents: initDocuments,
    feedback: initFeedback,
    queries: initQueries,
    notifications: initNotifications,
    profile: initProfile
  };

  const page = document.body.dataset.page;
  if (PAGES[page]) PAGES[page]();
});
