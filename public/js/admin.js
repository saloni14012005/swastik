/* ==========================================================================
   Swastik Architects — ADMINISTRATION portal behaviour
   · shell (sidebar, topbar, active nav, modals, logout)
   · one module per page, dispatched from <body data-page="…">
   · every screen renders loading / empty / error / success states from the API
   ========================================================================== */

'use strict';

/* ============================================================== shell ==== */
const AdminShell = (() => {
  let me = null;

  function init() {
    const sidebar = document.getElementById('admin-sidebar');
    const toggle = document.querySelector('[data-sidebar-toggle]');
    const scrim = document.querySelector('[data-scrim]');

    const setOpen = (open) => {
      if (!sidebar) return;
      sidebar.classList.toggle('is-open', open);
      if (scrim) scrim.hidden = !open;
      toggle?.setAttribute('aria-expanded', String(open));
      toggle?.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    };

    toggle?.addEventListener('click', () => setOpen(!sidebar.classList.contains('is-open')));
    scrim?.addEventListener('click', () => setOpen(false));

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && sidebar?.classList.contains('is-open')) {
        setOpen(false);
        toggle?.focus();
      }
    });

    /* active nav item — one source of truth, no per-page markup drift */
    const page = document.body.dataset.page;
    document.querySelectorAll('.admin-nav a[data-nav]').forEach((a) => {
      const active = a.dataset.nav === page;
      a.classList.toggle('is-active', active);
      if (active) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });

    /* log out — handled once by SA.logout() in global.js */

    /* modals: [data-open-modal="id"] / [data-close-modal] */
    document.addEventListener('click', (e) => {
      const opener = e.target.closest('[data-open-modal]');
      if (opener) {
        e.preventDefault();
        openModal(opener.dataset.openModal);
        return;
      }
      const closer = e.target.closest('[data-close-modal]');
      if (closer) {
        e.preventDefault();
        const backdrop = closer.closest('.modal-backdrop');
        if (backdrop) closeModal(backdrop);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      document.querySelectorAll('.modal-backdrop:not([hidden])').forEach(closeModal);
    });

    loadUser();
  }

  async function loadUser() {
    try {
      const res = await SA.api('/api/auth/me');
      me = res.data.user;
      if (me.role !== 'admin') return; // page guard already redirected us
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

/* ------------------------------------------------------------- modals ---- */
function openModal(id) {
  const modal = typeof id === 'string' ? document.getElementById(id) : id;
  if (!modal) return;
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  const focusable = modal.querySelector('input:not([type="hidden"]), select, textarea, button');
  focusable?.focus();
}

function closeModal(modal) {
  if (!modal) return;
  modal.hidden = true;
  if (!document.querySelector('.modal-backdrop:not([hidden])')) {
    document.body.style.overflow = '';
  }
  clearFieldErrors(modal);
}

/* ------------------------------------------------------ form utilities --- */
function setFieldError(form, id, message) {
  if (!form) return;
  const slot = form.querySelector(`[data-error-for="${id}"]`);
  const input = form.querySelector(`#${CSS.escape(id)}`);
  if (slot) slot.textContent = message || '';
  if (input) input.classList.toggle('is-invalid', Boolean(message));
}

function clearFieldErrors(form) {
  if (!form) return;
  form.querySelectorAll('.field-error').forEach((el) => (el.textContent = ''));
  form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
}

/** Paint a 400 response onto the form (field-level when the API sent fields). */
function applyErrors(form, err) {
  clearFieldErrors(form);
  const errors = err && err.payload && err.payload.errors;
  if (Array.isArray(errors) && errors.length) {
    errors.forEach((e) => setFieldError(form, e.field, e.message));
  }
  SA.toast(err.message || 'Something went wrong. Please try again.', 'error');
}

function formPayload(form) {
  const data = {};
  new FormData(form).forEach((value, key) => {
    data[key] = typeof value === 'string' ? value.trim() : value;
  });
  return data;
}

function debounce(fn, wait = 350) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

/* -------------------------------------------------------- pagination ----- */
function pageWindow(page, pages) {
  const out = [];
  const push = (n) => out.push(n);
  if (pages <= 7) {
    for (let i = 1; i <= pages; i += 1) push(i);
    return out;
  }
  push(1);
  if (page > 3) push('…');
  for (let i = Math.max(2, page - 1); i <= Math.min(pages - 1, page + 1); i += 1) push(i);
  if (page < pages - 2) push('…');
  push(pages);
  return out;
}

function renderPagination(el, data, onPage) {
  if (!el) return;
  const total = Number(data.total) || 0;
  if (!total) {
    el.innerHTML = '';
    el.hidden = true;
    return;
  }
  el.hidden = false;

  const page = Number(data.page) || 1;
  const pages = Number(data.pages) || 1;
  const limit = Number(data.limit) || total;
  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);

  const buttons = pageWindow(page, pages)
    .map((n) =>
      n === '…'
        ? `<span aria-hidden="true">…</span>`
        : `<button type="button" data-page-btn="${n}" class="${n === page ? 'is-current' : ''}"${
            n === page ? ' aria-current="page"' : ''
          }>${n}</button>`
    )
    .join('');

  el.innerHTML =
    `<span>Showing ${from}&ndash;${to} of ${total}</span>` +
    `<div class="page-buttons">` +
    `<button type="button" data-page-btn="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="Previous page">&larr;</button>` +
    buttons +
    `<button type="button" data-page-btn="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="Next page">&rarr;</button>` +
    `</div>`;

  el.querySelectorAll('[data-page-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = Number(btn.dataset.pageBtn);
      if (!Number.isFinite(next) || next < 1 || next > pages || next === page) return;
      onPage(next);
    });
  });
}

/* ------------------------------------------------------- list loading ---- */
async function fetchList(endpoint, params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  });
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await SA.api(`${endpoint}${suffix}`);
  return res.data;
}

/**
 * Table controller: holds page state, renders loading / empty / error, and
 * re-renders on filter changes. `render(items)` returns the <tbody> HTML.
 */
function makeTable({ endpoint, body, pagination, render, empty, params }) {
  const state = { page: 1 };

  async function reload() {
    if (!body) return;
    body.innerHTML = SA.loadingState();
    if (pagination) pagination.hidden = true;
    try {
      const data = await fetchList(endpoint, { ...(params ? params() : {}), page: state.page, limit: 10 });
      const items = data.items || [];
      if (!items.length) {
        body.innerHTML = SA.emptyState(empty || {});
      } else {
        body.innerHTML = render(items, data);
      }
      renderPagination(pagination, data, (next) => {
        state.page = next;
        reload();
      });
    } catch (err) {
      body.innerHTML = SA.errorState(err.message, true);
      body.querySelector('[data-retry]')?.addEventListener('click', reload);
      if (pagination) pagination.hidden = true;
    }
  }

  return {
    state,
    reload,
    reset() {
      state.page = 1;
      reload();
    }
  };
}

/** Populate a <select> from the project list (used by several screens). */
async function fillSelect(select, endpoint, labelFn, placeholder) {
  if (!select) return;
  try {
    const data = await fetchList(endpoint, { limit: 100 });
    const items = data.items || [];
    const keep = select.querySelector(`option[value=""]`);
    select.innerHTML = '';
    if (keep || placeholder) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = placeholder || (keep ? keep.textContent : 'All');
      select.appendChild(opt);
    }
    items.forEach((item) => {
      const opt = document.createElement('option');
      opt.value = String(item.id);
      opt.textContent = labelFn(item);
      select.appendChild(opt);
    });
  } catch {
    SA.toast('Could not load the list.', 'error');
  }
}

/* ------------------------------------------------------------- shared ---- */
function statCard({ icon, value, label, alert = false }) {
  return (
    `<div class="admin-stat${alert && Number(value) > 0 ? ' is-alert' : ''}">` +
    `<div class="stat-icon"><i class="fa-solid ${icon}" aria-hidden="true"></i></div>` +
    `<div><div class="stat-value">${SA.escapeHtml(String(value))}</div>` +
    `<div class="stat-label">${SA.escapeHtml(label)}</div></div>` +
    `</div>`
  );
}

function barList(rows, labelKey, valueKey) {
  if (!rows || !rows.length) {
    return SA.emptyState({ title: 'No data yet', text: 'Records will appear as work is entered.', icon: 'fa-chart-simple' });
  }
  const tones = ['', 'tone-2', 'tone-3', 'tone-4', 'tone-5'];
  const max = Math.max(...rows.map((r) => Number(r[valueKey]) || 0), 1);
  return (
    `<div class="bar-list">` +
    rows
      .map((r, i) => {
        const value = Number(r[valueKey]) || 0;
        const width = Math.max(4, Math.round((value / max) * 100));
        return (
          `<div class="bar-row">` +
          `<span class="bar-label">${SA.escapeHtml(r[labelKey] ?? '—')}</span>` +
          `<span class="bar-track"><span class="bar-fill ${tones[i % tones.length]}" style="width:${width}%"></span></span>` +
          `<span class="bar-value">${value}</span>` +
          `</div>`
        );
      })
      .join('') +
    `</div>`
  );
}

function retryInto(el, fn) {
  el.querySelector('[data-retry]')?.addEventListener('click', fn);
}

/* ========================================================== dashboard ==== */
async function initDashboard() {
  const stats = document.getElementById('admin-stats');
  const activity = document.getElementById('activity-panel');
  const projPanel = document.getElementById('project-status-panel');
  const bookPanel = document.getElementById('booking-status-panel');
  if (!stats) return;

  const load = async () => {
    stats.innerHTML = SA.loadingState('Loading metrics…');
    try {
      const { data } = await SA.api('/api/admin/dashboard');
      const s = data.stats;

      stats.innerHTML =
        statCard({ icon: 'fa-users', value: s.clients, label: 'Registered clients' }) +
        statCard({ icon: 'fa-compass-drafting', value: s.activeProjects, label: 'Active projects' }) +
        statCard({ icon: 'fa-circle-check', value: s.projects - s.activeProjects, label: 'Completed projects' }) +
        statCard({ icon: 'fa-calendar-check', value: s.pendingBookings, label: 'Bookings awaiting reply', alert: true }) +
        statCard({ icon: 'fa-calendar-days', value: s.upcomingAppointments, label: 'Upcoming appointments' }) +
        statCard({ icon: 'fa-comments', value: s.newQueries, label: 'Unanswered queries', alert: true }) +
        statCard({ icon: 'fa-envelope', value: s.newMessages, label: 'New contact messages', alert: true }) +
        statCard({
          icon: 'fa-star',
          value: s.avgRating === null ? '—' : `${s.avgRating} / 5`,
          label: `Average rating (${s.feedbackCount} review${s.feedbackCount === 1 ? '' : 's'})`
        });

      if (!data.activity.length) {
        activity.innerHTML = SA.emptyState({
          title: 'Quiet for now',
          text: 'New bookings, queries and contact messages will show up here.',
          icon: 'fa-clock-rotate-left'
        });
      } else {
        activity.innerHTML =
          `<div class="activity-list">` +
          data.activity
            .map(
              (a) =>
                `<div class="activity-item">` +
                `<span class="activity-icon"><i class="fa-solid ${a.icon}" aria-hidden="true"></i></span>` +
                `<div class="activity-body">` +
                `<a class="activity-title" href="${a.link}">${SA.escapeHtml(a.title)}</a>` +
                `<div class="activity-detail">${SA.escapeHtml(a.detail || '')}</div>` +
                `</div>` +
                `<div style="text-align:right">` +
                (a.status ? SA.badge(a.status) : '') +
                `<div class="activity-time">${SA.formatDateTime(a.created_at)}</div>` +
                `</div>` +
                `</div>`
            )
            .join('') +
          `</div>`;
      }

      projPanel.innerHTML = barList(data.projectStatus, 'status', 'count');
      bookPanel.innerHTML = barList(data.bookingStatus, 'status', 'count');
    } catch (err) {
      stats.innerHTML = SA.errorState(err.message, true);
      retryInto(stats, load);
      activity.innerHTML = SA.errorState(err.message);
      projPanel.innerHTML = SA.errorState(err.message);
      bookPanel.innerHTML = SA.errorState(err.message);
    }
  };

  load();
}

/* ============================================================= clients === */
function initClients() {
  const search = document.getElementById('clients-search');
  const status = document.getElementById('clients-status');

  const table = makeTable({
    endpoint: '/api/admin/clients',
    body: document.getElementById('clients-body'),
    pagination: document.getElementById('clients-pagination'),
    params: () => ({ search: search?.value.trim(), status: status?.value }),
    empty: {
      title: 'No clients match',
      text: search?.value ? 'Try a different search term.' : 'Registered clients will appear here.',
      icon: 'fa-users'
    },
    render: (items) =>
      items
        .map(
          (c) => `<tr>
        <td>
          <div class="cell-strong">${SA.escapeHtml(c.name)}</div>
          <div class="cell-sub">${SA.escapeHtml(c.email)}</div>
        </td>
        <td>${SA.escapeHtml(c.phone || '—')}</td>
        <td>${SA.escapeHtml([c.city, c.state].filter(Boolean).join(', ') || '—')}</td>
        <td class="num">${Number(c.project_count) || 0}</td>
        <td class="num">${Number(c.booking_count) || 0}</td>
        <td>${SA.badge(Number(c.is_active) ? 'Active' : 'Inactive')}</td>
        <td>${SA.formatDate(c.created_at)}</td>
        <td class="cell-actions">
          <div class="row-actions">
            <a class="btn btn-sm btn-outline" href="/admin/client?id=${c.id}">View</a>
          </div>
        </td>
      </tr>`
        )
        .join('')
  });

  search?.addEventListener('input', debounce(() => table.reset()));
  status?.addEventListener('change', () => table.reset());
  table.reload();
}

/* ====================================================== client details === */
function initClientDetail() {
  const root = document.getElementById('client-detail');
  const id = SA.qs('id');
  const nameEl = document.querySelector('[data-client-name]');
  const subEl = document.querySelector('[data-client-sub]');
  const actionsEl = document.getElementById('client-head-actions');
  const form = document.getElementById('client-edit-form');
  const modal = document.getElementById('client-edit');
  if (!root) return;

  if (!id) {
    root.innerHTML = SA.emptyState({
      title: 'No client selected',
      text: 'Choose a client from the list to see their record.',
      icon: 'fa-user-slash',
      action: { href: '/admin/clients', label: 'Back to clients' }
    });
    if (nameEl) nameEl.textContent = 'Client';
    if (subEl) subEl.textContent = 'Missing client id.';
    return;
  }

  let record = null;

  const sections = (d) => `
    <div class="detail-grid">
      <dl class="detail-card">
        <dt>Email</dt><dd>${SA.escapeHtml(d.client.email || '—')}</dd>
        <dt>Phone</dt><dd>${SA.escapeHtml(d.client.phone || '—')}</dd>
        <dt>Address</dt><dd>${SA.escapeHtml(d.client.address || '—')}</dd>
        <dt>City / State</dt><dd>${SA.escapeHtml([d.client.city, d.client.state].filter(Boolean).join(', ') || '—')}</dd>
        <dt>Account</dt><dd>${SA.badge(Number(d.client.is_active) ? 'Active' : 'Inactive')}</dd>
        <dt>Joined</dt><dd>${SA.formatDate(d.client.created_at)}</dd>
      </dl>
      <dl class="detail-card">
        <dt>Projects</dt><dd>${d.projects.length}</dd>
        <dt>Bookings</dt><dd>${d.bookings.length}</dd>
        <dt>Appointments</dt><dd>${d.appointments.length}</dd>
        <dt>Feedback</dt><dd>${d.feedback.length}</dd>
        <dt>Queries</dt><dd>${d.queries.length}</dd>
      </dl>
    </div>

    <section class="panel" style="margin-bottom:1.15rem">
      <div class="panel-head"><div><h2>Projects</h2></div></div>
      <div class="panel-body is-flush table-wrap">
        <table class="data-table">
          <thead><tr><th>Project</th><th>Type</th><th>Location</th><th>Status</th><th>Progress</th></tr></thead>
          <tbody>${
            d.projects.length
              ? d.projects
                  .map(
                    (p) => `<tr>
              <td class="cell-strong">${SA.escapeHtml(p.project_name)}</td>
              <td>${SA.escapeHtml(p.project_type)}</td>
              <td>${SA.escapeHtml(p.location)}</td>
              <td>${SA.badge(p.status)}</td>
              <td class="num">${Number(p.progress) || 0}%</td>
            </tr>`
                  )
                  .join('')
              : `<tr><td colspan="5">${SA.emptyState({ title: 'No projects yet', text: 'Create one from the Projects screen.' })}</td></tr>`
          }</tbody>
        </table>
      </div>
    </section>

    <section class="panel" style="margin-bottom:1.15rem">
      <div class="panel-head"><div><h2>Bookings</h2></div></div>
      <div class="panel-body is-flush table-wrap">
        <table class="data-table">
          <thead><tr><th>Type</th><th>Preferred slot</th><th>Status</th><th>Submitted</th></tr></thead>
          <tbody>${
            d.bookings.length
              ? d.bookings
                  .map(
                    (b) => `<tr>
              <td class="cell-strong">${SA.escapeHtml(b.project_type)}</td>
              <td>${SA.formatDate(b.preferred_date)} at ${SA.escapeHtml(b.preferred_time || '—')}</td>
              <td>${SA.badge(b.status)}</td>
              <td>${SA.formatDateTime(b.created_at)}</td>
            </tr>`
                  )
                  .join('')
              : `<tr><td colspan="4">${SA.emptyState({ title: 'No bookings', text: 'Consultation requests appear here.' })}</td></tr>`
          }</tbody>
        </table>
      </div>
    </section>

    <section class="panel" style="margin-bottom:1.15rem">
      <div class="panel-head"><div><h2>Appointments</h2></div></div>
      <div class="panel-body is-flush table-wrap">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Time</th><th>Purpose</th><th>Status</th></tr></thead>
          <tbody>${
            d.appointments.length
              ? d.appointments
                  .map(
                    (a) => `<tr>
              <td>${SA.formatDate(a.date)}</td>
              <td>${SA.escapeHtml(a.time)}</td>
              <td>${SA.escapeHtml(a.purpose)}</td>
              <td>${SA.badge(a.status)}</td>
            </tr>`
                  )
                  .join('')
              : `<tr><td colspan="4">${SA.emptyState({ title: 'No appointments', text: 'Scheduled meetings appear here.' })}</td></tr>`
          }</tbody>
        </table>
      </div>
    </section>

    <section class="panel" style="margin-bottom:1.15rem">
      <div class="panel-head"><div><h2>Feedback</h2></div></div>
      <div class="panel-body is-flush table-wrap">
        <table class="data-table">
          <thead><tr><th>Rating</th><th>Project</th><th>Comment</th><th>Status</th></tr></thead>
          <tbody>${
            d.feedback.length
              ? d.feedback
                  .map(
                    (f) => `<tr>
              <td class="rating-inline">${'★'.repeat(Number(f.rating) || 0)}${'☆'.repeat(5 - (Number(f.rating) || 0))}</td>
              <td>${SA.escapeHtml(f.project_name || '—')}</td>
              <td>${SA.escapeHtml(f.message || '—')}</td>
              <td>${SA.badge(f.status)}</td>
            </tr>`
                  )
                  .join('')
              : `<tr><td colspan="4">${SA.emptyState({ title: 'No feedback yet', text: 'Ratings appear here once submitted.' })}</td></tr>`
          }</tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head"><div><h2>Queries</h2></div></div>
      <div class="panel-body is-flush table-wrap">
        <table class="data-table">
          <thead><tr><th>Subject</th><th>Received</th><th>Status</th></tr></thead>
          <tbody>${
            d.queries.length
              ? d.queries
                  .map(
                    (q) => `<tr>
              <td class="cell-strong">${SA.escapeHtml(q.subject)}</td>
              <td>${SA.formatDateTime(q.created_at)}</td>
              <td>${SA.badge(q.status)}</td>
            </tr>`
                  )
                  .join('')
              : `<tr><td colspan="3">${SA.emptyState({ title: 'No queries', text: 'Questions raised in the portal appear here.' })}</td></tr>`
          }</tbody>
        </table>
      </div>
    </section>`;

  async function load() {
    root.innerHTML = SA.loadingState('Loading client…');
    try {
      const { data } = await SA.api(`/api/admin/clients/${encodeURIComponent(id)}`);
      record = data;
      nameEl.textContent = data.client.name;
      subEl.textContent = `${data.client.email} · ${Number(data.client.is_active) ? 'Active' : 'Inactive'} account`;
      root.innerHTML = sections(data);

      actionsEl.innerHTML =
        `<a class="btn btn-outline" href="/admin/clients">Back</a>` +
        `<button class="btn btn-primary" type="button" id="edit-client-btn">Edit client</button>`;

      document.getElementById('edit-client-btn').addEventListener('click', () => {
        form.name.value = data.client.name || '';
        form.phone.value = data.client.phone || '';
        form.address.value = data.client.address || '';
        form.city.value = data.client.city || '';
        form.state.value = data.client.state || '';
        form.is_active.checked = Boolean(Number(data.client.is_active));
        openModal(modal);
      });
    } catch (err) {
      root.innerHTML = SA.errorState(err.message, true);
      retryInto(root, load);
      nameEl.textContent = 'Client';
      subEl.textContent = 'Unable to load this record.';
    }
  }

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(form);
    const submit = document.getElementById('client-edit-submit');
    SA.setLoading(submit, true, 'Saving…');
    try {
      const payload = formPayload(form);
      payload.is_active = form.is_active.checked;
      await SA.api(`/api/admin/clients/${encodeURIComponent(id)}`, { method: 'PUT', body: payload });
      SA.toast('Client updated.');
      closeModal(modal);
      load();
    } catch (err) {
      applyErrors(form, err);
    } finally {
      SA.setLoading(submit, false);
    }
  });

  load();
}

/* ============================================================ projects === */
function initProjects() {
  const search = document.getElementById('projects-search');
  const status = document.getElementById('projects-status');
  const createForm = document.getElementById('project-create-form');
  const editForm = document.getElementById('project-edit-form');
  const cache = new Map();

  const table = makeTable({
    endpoint: '/api/admin/projects',
    body: document.getElementById('projects-body'),
    pagination: document.getElementById('projects-pagination'),
    params: () => ({ search: search?.value.trim(), status: status?.value }),
    empty: {
      title: 'No projects match',
      text: search?.value ? 'Try a different search term.' : 'Create the first project for a client.',
      icon: 'fa-compass-drafting',
      action: { href: '/admin/projects', label: 'New project' }
    },
    render: (items) => {
      items.forEach((p) => cache.set(Number(p.id), p));
      return items
        .map(
          (p) => `<tr>
        <td>
          <div class="cell-strong">${SA.escapeHtml(p.project_name)}</div>
          <div class="cell-sub">${SA.escapeHtml(p.project_type)}</div>
        </td>
        <td>${SA.escapeHtml(p.client_name || '—')}</td>
        <td>${SA.escapeHtml(p.location || '—')}</td>
        <td>${SA.badge(p.status)}</td>
        <td class="num">${Number(p.progress) || 0}%</td>
        <td>${SA.formatDate(p.start_date)}</td>
        <td class="cell-actions">
          <div class="row-actions">
            <button class="icon-btn-sm" type="button" data-edit="${p.id}" title="Edit project" aria-label="Edit ${SA.escapeHtml(p.project_name)}">
              <i class="fa-solid fa-pen" aria-hidden="true"></i>
            </button>
            <button class="icon-btn-sm is-danger" type="button" data-delete="${p.id}" title="Delete project" aria-label="Delete ${SA.escapeHtml(p.project_name)}">
              <i class="fa-solid fa-trash" aria-hidden="true"></i>
            </button>
          </div>
        </td>
      </tr>`
        )
        .join('');
    }
  });

  search?.addEventListener('input', debounce(() => table.reset()));
  status?.addEventListener('change', () => table.reset());

  /* ---- create ---- */
  fillSelect(document.getElementById('pf-client'), '/api/admin/clients', (c) => `${c.name} — ${c.email}`, 'Choose a client…');

  createForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(createForm);
    const submit = document.getElementById('project-create-submit');
    SA.setLoading(submit, true, 'Creating…');
    try {
      await SA.api('/api/admin/projects', { method: 'POST', body: formPayload(createForm) });
      SA.toast('Project created.');
      createForm.reset();
      closeModal(document.getElementById('project-form'));
      table.reload();
    } catch (err) {
      applyErrors(createForm, err);
    } finally {
      SA.setLoading(submit, false);
    }
  });

  /* ---- edit / delete (delegated on the table body) ---- */
  const body = document.getElementById('projects-body');

  body?.addEventListener('click', async (e) => {
    const editBtn = e.target.closest('[data-edit]');
    if (editBtn) {
      const id = Number(editBtn.dataset.edit);
      const cached = cache.get(id);
      editForm.querySelector('#pe-id').value = id;
      editForm.querySelector('#pe-name').value = cached?.project_name || '';
      editForm.querySelector('#pe-type').value = cached?.project_type || '';
      editForm.querySelector('#pe-location').value = cached?.location || '';
      editForm.querySelector('#pe-architect').value = cached?.architect || '';
      editForm.querySelector('#pe-budget').value = cached?.budget || '';
      editForm.querySelector('#pe-status').value = cached?.status || 'Planning';
      editForm.querySelector('#pe-progress').value = cached?.progress ?? 0;
      editForm.querySelector('#pe-start').value = cached?.start_date || '';
      editForm.querySelector('#pe-end').value = cached?.expected_completion || '';
      openModal('project-edit');
      // description is not part of the list payload — fetch the full record
      try {
        const { data } = await SA.api(`/api/admin/projects/${id}`);
        editForm.querySelector('#pe-description').value = data.project.description || '';
      } catch {
        editForm.querySelector('#pe-description').value = '';
      }
      return;
    }

    const delBtn = e.target.closest('[data-delete]');
    if (delBtn) {
      const id = Number(delBtn.dataset.delete);
      const cached = cache.get(id);
      const ok = await SA.confirmDialog({
        title: 'Delete this project?',
        message: `“${cached?.project_name || 'This project'}” and its files, updates and designs will be removed permanently.`
      });
      if (!ok) return;
      try {
        await SA.api(`/api/admin/projects/${id}`, { method: 'DELETE' });
        SA.toast('Project deleted.');
        table.reload();
      } catch (err) {
        SA.toast(err.message, 'error');
      }
    }
  });

  editForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(editForm);
    const id = editForm.querySelector('#pe-id').value;
    const submit = document.getElementById('project-edit-submit');
    SA.setLoading(submit, true, 'Saving…');
    try {
      await SA.api(`/api/admin/projects/${id}`, { method: 'PUT', body: formPayload(editForm) });
      SA.toast('Project updated.');
      closeModal(document.getElementById('project-edit'));
      table.reload();
    } catch (err) {
      applyErrors(editForm, err);
    } finally {
      SA.setLoading(submit, false);
    }
  });

  table.reload();
}

/* ============================================================= bookings == */
function initBookings() {
  const search = document.getElementById('bookings-search');
  const status = document.getElementById('bookings-status');
  const modal = document.getElementById('booking-action');
  const form = document.getElementById('booking-action-form');
  const rescheduleFields = document.getElementById('ba-reschedule-fields');
  const cache = new Map();

  const ACTION_LABELS = {
    confirm: 'Confirm booking',
    reject: 'Reject booking',
    reschedule: 'Reschedule booking',
    complete: 'Mark complete',
    cancel: 'Cancel booking'
  };

  function actionsFor(row) {
    const s = row.status;
    const buttons = [];
    const add = (action, label, cls) =>
      buttons.push(`<button class="btn btn-sm ${cls}" type="button" data-act="${action}" data-id="${row.id}">${label}</button>`);

    if (s === 'Pending') {
      add('confirm', 'Confirm', 'btn-primary');
      add('reschedule', 'Reschedule', 'btn-outline');
      add('reject', 'Reject', 'btn-danger');
    } else if (s === 'Confirmed' || s === 'Rescheduled') {
      add('complete', 'Complete', 'btn-primary');
      add('cancel', 'Cancel', 'btn-danger');
    }
    return buttons.length ? `<div class="row-actions">${buttons.join('')}</div>` : '<span class="muted">—</span>';
  }

  const table = makeTable({
    endpoint: '/api/admin/bookings',
    body: document.getElementById('bookings-body'),
    pagination: document.getElementById('bookings-pagination'),
    params: () => ({ search: search?.value.trim(), status: status?.value }),
    empty: {
      title: 'No bookings',
      text: search?.value ? 'Nothing matches that search.' : 'Consultation requests from clients appear here.',
      icon: 'fa-calendar-check'
    },
    render: (items) => {
      items.forEach((b) => cache.set(Number(b.id), b));
      return items
        .map(
          (b) => `<tr>
        <td>
          <div class="cell-strong">${SA.escapeHtml(b.client_name || b.account_name || 'Client')}</div>
          <div class="cell-sub">${SA.escapeHtml(b.client_email || b.account_email || '')}</div>
        </td>
        <td>
          <div>${SA.escapeHtml(b.project_type)}</div>
          <div class="cell-sub">${SA.escapeHtml(b.project_location || '')}</div>
        </td>
        <td>${SA.formatDate(b.preferred_date)}<div class="cell-sub">${SA.escapeHtml(b.preferred_time || '')}</div></td>
        <td>${SA.escapeHtml(b.budget_range || b.budget || '—')}</td>
        <td>${SA.badge(b.status)}</td>
        <td>${SA.formatDateTime(b.created_at)}</td>
        <td class="cell-actions">${actionsFor(b)}</td>
      </tr>`
        )
        .join('');
    }
  });

  search?.addEventListener('input', debounce(() => table.reset()));
  status?.addEventListener('change', () => table.reset());

  document.getElementById('bookings-body')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const row = cache.get(Number(btn.dataset.id));
    if (!row) return;

    const action = btn.dataset.act;
    document.getElementById('ba-id').value = row.id;
    document.getElementById('ba-action').value = action;
    document.getElementById('booking-action-title').textContent = ACTION_LABELS[action];
    document.getElementById('booking-action-sub').textContent =
      `${row.project_type} — ${row.client_name || row.account_name || 'Client'} · current status: ${row.status}`;
    document.getElementById('ba-notes').value = '';
    document.getElementById('ba-date').value = row.preferred_date || '';
    document.getElementById('ba-time').value = row.preferred_time || '';
    rescheduleFields.hidden = action !== 'reschedule';
    document.getElementById('booking-action-submit').textContent = ACTION_LABELS[action];
    openModal(modal);
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(form);
    const id = document.getElementById('ba-id').value;
    const action = document.getElementById('ba-action').value;
    const submit = document.getElementById('booking-action-submit');
    SA.setLoading(submit, true, 'Saving…');
    try {
      const body = { action, admin_notes: document.getElementById('ba-notes').value };
      if (action === 'reschedule') {
        body.preferred_date = document.getElementById('ba-date').value;
        body.preferred_time = document.getElementById('ba-time').value;
      }
      const res = await SA.api(`/api/admin/bookings/${id}/action`, { method: 'PUT', body });
      SA.toast(res.message || 'Booking updated.');
      closeModal(modal);
      table.reload();
    } catch (err) {
      applyErrors(form, err);
    } finally {
      SA.setLoading(submit, false);
    }
  });

  table.reload();
}

/* ========================================================= appointments == */
function initAppointments() {
  const search = document.getElementById('appointments-search');
  const status = document.getElementById('appointments-status');
  const createForm = document.getElementById('appointment-create-form');
  const editForm = document.getElementById('appointment-edit-form');
  const cache = new Map();

  const table = makeTable({
    endpoint: '/api/admin/appointments',
    body: document.getElementById('appointments-body'),
    pagination: document.getElementById('appointments-pagination'),
    params: () => ({ search: search?.value.trim(), status: status?.value }),
    empty: {
      title: 'No appointments',
      text: 'Scheduled meetings appear here.',
      icon: 'fa-calendar-days'
    },
    render: (items) => {
      items.forEach((a) => cache.set(Number(a.id), a));
      return items
        .map(
          (a) => `<tr>
        <td>
          <div class="cell-strong">${SA.formatDate(a.date)}</div>
          <div class="cell-sub">${SA.escapeHtml(a.time)}</div>
        </td>
        <td>${SA.escapeHtml(a.client_name || '—')}</td>
        <td>${SA.escapeHtml(a.purpose)}</td>
        <td>${SA.escapeHtml(a.meeting_type || '—')}</td>
        <td>${SA.badge(a.status)}</td>
        <td class="cell-actions">
          <div class="row-actions">
            <button class="icon-btn-sm" type="button" data-edit="${a.id}" title="Edit appointment" aria-label="Edit appointment">
              <i class="fa-solid fa-pen" aria-hidden="true"></i>
            </button>
            <button class="icon-btn-sm is-danger" type="button" data-delete="${a.id}" title="Delete appointment" aria-label="Delete appointment">
              <i class="fa-solid fa-trash" aria-hidden="true"></i>
            </button>
          </div>
        </td>
      </tr>`
        )
        .join('');
    }
  });

  search?.addEventListener('input', debounce(() => table.reset()));
  status?.addEventListener('change', () => table.reset());

  fillSelect(document.getElementById('ap-client'), '/api/admin/clients', (c) => `${c.name} — ${c.email}`, 'Choose a client…');

  createForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(createForm);
    const submit = document.getElementById('appointment-create-submit');
    SA.setLoading(submit, true, 'Scheduling…');
    try {
      await SA.api('/api/admin/appointments', { method: 'POST', body: formPayload(createForm) });
      SA.toast('Appointment scheduled.');
      createForm.reset();
      closeModal(document.getElementById('appointment-form'));
      table.reload();
    } catch (err) {
      applyErrors(createForm, err);
    } finally {
      SA.setLoading(submit, false);
    }
  });

  const body = document.getElementById('appointments-body');
  body?.addEventListener('click', async (e) => {
    const editBtn = e.target.closest('[data-edit]');
    if (editBtn) {
      const row = cache.get(Number(editBtn.dataset.edit));
      if (!row) return;
      editForm.querySelector('#ae-id').value = row.id;
      editForm.querySelector('#ae-date').value = row.date || '';
      editForm.querySelector('#ae-time').value = row.time || '';
      editForm.querySelector('#ae-purpose').value = row.purpose || '';
      editForm.querySelector('#ae-type').value = row.meeting_type || 'In-Person (Office)';
      editForm.querySelector('#ae-status').value = row.status || 'Pending';
      openModal('appointment-edit');
      return;
    }

    const delBtn = e.target.closest('[data-delete]');
    if (delBtn) {
      const row = cache.get(Number(delBtn.dataset.delete));
      const ok = await SA.confirmDialog({
        title: 'Delete this appointment?',
        message: `${row?.purpose || 'This appointment'} on ${row?.date || ''} will be removed from the schedule.`
      });
      if (!ok) return;
      try {
        await SA.api(`/api/admin/appointments/${row.id}`, { method: 'DELETE' });
        SA.toast('Appointment deleted.');
        table.reload();
      } catch (err) {
        SA.toast(err.message, 'error');
      }
    }
  });

  editForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(editForm);
    const id = editForm.querySelector('#ae-id').value;
    const submit = document.getElementById('appointment-edit-submit');
    SA.setLoading(submit, true, 'Saving…');
    try {
      await SA.api(`/api/admin/appointments/${id}`, { method: 'PUT', body: formPayload(editForm) });
      SA.toast('Appointment updated.');
      closeModal(document.getElementById('appointment-edit'));
      table.reload();
    } catch (err) {
      applyErrors(editForm, err);
    } finally {
      SA.setLoading(submit, false);
    }
  });

  table.reload();
}

/* ============================================================== updates == */
function initUpdates() {
  const search = document.getElementById('updates-search');
  const projectFilter = document.getElementById('updates-project');
  const form = document.getElementById('update-create-form');
  const modal = document.getElementById('update-form');
  const cache = new Map();
  let editing = false;

  const table = makeTable({
    endpoint: '/api/admin/updates',
    body: document.getElementById('updates-body'),
    pagination: document.getElementById('updates-pagination'),
    params: () => ({ search: search?.value.trim(), project_id: projectFilter?.value }),
    empty: {
      title: 'No updates posted',
      text: 'Publish the first progress update to notify a client.',
      icon: 'fa-chart-line'
    },
    render: (items) => {
      items.forEach((u) => cache.set(Number(u.id), u));
      return items
        .map(
          (u) => `<tr>
        <td>
          <div class="cell-strong">${SA.escapeHtml(u.title)}</div>
          <div class="cell-sub">${SA.escapeHtml((u.description || '').slice(0, 90))}${(u.description || '').length > 90 ? '…' : ''}</div>
        </td>
        <td>${SA.escapeHtml(u.project_name || '—')}</td>
        <td class="num">${Number(u.progress) || 0}%</td>
        <td>${u.status ? SA.escapeHtml(u.status) : '<span class="muted">—</span>'}</td>
        <td>${SA.formatDateTime(u.created_at)}</td>
        <td class="cell-actions">
          <div class="row-actions">
            <button class="icon-btn-sm" type="button" data-edit="${u.id}" title="Edit update" aria-label="Edit update">
              <i class="fa-solid fa-pen" aria-hidden="true"></i>
            </button>
            <button class="icon-btn-sm is-danger" type="button" data-delete="${u.id}" title="Delete update" aria-label="Delete update">
              <i class="fa-solid fa-trash" aria-hidden="true"></i>
            </button>
          </div>
        </td>
      </tr>`
        )
        .join('');
    }
  });

  search?.addEventListener('input', debounce(() => table.reset()));
  projectFilter?.addEventListener('change', () => table.reset());

  fillSelect(projectFilter, '/api/admin/projects', (p) => p.project_name, 'All projects');
  fillSelect(document.getElementById('up-project'), '/api/admin/projects', (p) => p.project_name, 'Choose a project…');

  document.querySelector('[data-open-modal="update-form"]')?.addEventListener('click', () => {
    editing = false;
    form.reset();
    document.getElementById('up-id').value = '';
    document.getElementById('update-form-title').textContent = 'New project update';
    document.getElementById('update-create-submit').textContent = 'Publish update';
    clearFieldErrors(form);
  });

  document.getElementById('updates-body')?.addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-edit]');
    if (editBtn) {
      const row = cache.get(Number(editBtn.dataset.edit));
      if (!row) return;
      editing = true;
      clearFieldErrors(form);
      form.querySelector('#up-id').value = row.id;
      form.querySelector('#up-project').value = row.project_id ? String(row.project_id) : '';
      form.querySelector('#up-project').disabled = true;
      form.querySelector('#up-title').value = row.title || '';
      form.querySelector('#up-description').value = row.description || '';
      form.querySelector('#up-progress').value = row.progress ?? 0;
      form.querySelector('#up-status').value = row.status || '';
      document.getElementById('update-form-title').textContent = 'Edit project update';
      document.getElementById('update-create-submit').textContent = 'Save changes';
      openModal(modal);
      return;
    }

    const delBtn = e.target.closest('[data-delete]');
    if (delBtn) {
      const row = cache.get(Number(delBtn.dataset.delete));
      (async () => {
        const ok = await SA.confirmDialog({
          title: 'Delete this update?',
          message: `“${row?.title || 'This update'}” will be removed from the client's portal.`
        });
        if (!ok) return;
        try {
          await SA.api(`/api/admin/updates/${row.id}`, { method: 'DELETE' });
          SA.toast('Update deleted.');
          table.reload();
        } catch (err) {
          SA.toast(err.message, 'error');
        }
      })();
    }
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(form);
    const submit = document.getElementById('update-create-submit');
    SA.setLoading(submit, true, 'Saving…');
    const id = form.querySelector('#up-id').value;
    try {
      const payload = formPayload(form);
      if (editing) delete payload.project_id;
      await SA.api(editing ? `/api/admin/updates/${id}` : '/api/admin/updates', {
        method: editing ? 'PUT' : 'POST',
        body: payload
      });
      SA.toast(editing ? 'Update saved.' : 'Update published.');
      closeModal(modal);
      table.reload();
    } catch (err) {
      applyErrors(form, err);
    } finally {
      SA.setLoading(submit, false);
      form.querySelector('#up-project').disabled = false;
    }
  });

  table.reload();
}

/* ================================================ designs & documents ==== */
function initFiles(kind) {
  const isDesign = kind === 'designs';
  const search = document.getElementById(`${kind}-search`);
  const projectFilter = document.getElementById(`${kind}-project`);
  const form = document.getElementById(`${kind}-upload-form`);
  const cache = new Map();

  const table = makeTable({
    endpoint: `/api/admin/${kind}`,
    body: document.getElementById(`${kind}-body`),
    pagination: document.getElementById(`${kind}-pagination`),
    params: () => ({ search: search?.value.trim(), project_id: projectFilter?.value }),
    empty: {
      title: isDesign ? 'No designs uploaded' : 'No documents uploaded',
      text: search?.value ? 'Nothing matches that search.' : 'Upload the first file to share it with the client.',
      icon: isDesign ? 'fa-pen-ruler' : 'fa-file-lines'
    },
    render: (items) => {
      items.forEach((f) => cache.set(Number(f.id), f));
      return items
        .map(
          (f) => `<tr>
        <td>
          <div class="cell-strong">${SA.escapeHtml(f.title)}</div>
          <div class="cell-sub">${SA.escapeHtml((f.description || '').slice(0, 70))}</div>
        </td>
        <td>${SA.escapeHtml(f.project_name || '—')}</td>
        <td>${SA.escapeHtml(f.file_type || '—')}</td>
        <td>${SA.escapeHtml(f.file_size || '—')}</td>
        <td>${SA.formatDateTime(f.uploaded_at)}</td>
        <td class="cell-actions">
          <div class="row-actions">
            <a class="icon-btn-sm" href="${isDesign ? `/api/designs/${f.id}/file` : `/api/documents/${f.id}/download`}" title="Download" aria-label="Download ${SA.escapeHtml(f.title)}">
              <i class="fa-solid fa-download" aria-hidden="true"></i>
            </a>
            <button class="icon-btn-sm is-danger" type="button" data-delete="${f.id}" title="Delete" aria-label="Delete ${SA.escapeHtml(f.title)}">
              <i class="fa-solid fa-trash" aria-hidden="true"></i>
            </button>
          </div>
        </td>
      </tr>`
        )
        .join('');
    }
  });

  search?.addEventListener('input', debounce(() => table.reset()));
  projectFilter?.addEventListener('change', () => table.reset());

  fillSelect(projectFilter, '/api/admin/projects', (p) => p.project_name, 'All projects');
  fillSelect(form?.querySelector('select[name="project_id"]'), '/api/admin/projects', (p) => p.project_name, 'Choose a project…');

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(form);
    const submit = form.querySelector('button[type="submit"]');
    const fd = new FormData(form);
    if (!fd.get('file')) {
      setFieldError(form, 'file', 'Please choose a file to upload.');
      return;
    }
    SA.setLoading(submit, true, 'Uploading…');
    try {
      const res = await SA.api(`/api/admin/${kind}`, { method: 'POST', formData: fd });
      SA.toast(res.message || 'Uploaded.');
      form.reset();
      closeModal(form.closest('.modal-backdrop'));
      table.reload();
    } catch (err) {
      applyErrors(form, err);
    } finally {
      SA.setLoading(submit, false);
    }
  });

  document.getElementById(`${kind}-body`)?.addEventListener('click', async (e) => {
    const delBtn = e.target.closest('[data-delete]');
    if (!delBtn) return;
    const row = cache.get(Number(delBtn.dataset.delete));
    const ok = await SA.confirmDialog({
      title: `Delete this ${isDesign ? 'design' : 'document'}?`,
      message: `“${row?.title || 'This file'}” will be removed from the client's portal and deleted from disk.`
    });
    if (!ok) return;
    try {
      await SA.api(`/api/admin/${kind}/${row.id}`, { method: 'DELETE' });
      SA.toast('File deleted.');
      table.reload();
    } catch (err) {
      SA.toast(err.message, 'error');
    }
  });

  table.reload();
}

/* ============================================================ feedback === */
function initFeedback() {
  const search = document.getElementById('feedback-search');
  const status = document.getElementById('feedback-status');
  const cache = new Map();

  const table = makeTable({
    endpoint: '/api/admin/feedback',
    body: document.getElementById('feedback-body'),
    pagination: document.getElementById('feedback-pagination'),
    params: () => ({ search: search?.value.trim(), status: status?.value }),
    empty: {
      title: 'No feedback yet',
      text: 'Client ratings appear here once they submit them.',
      icon: 'fa-star'
    },
    render: (items, data) => {
      if (data.summary) {
        const avg = document.querySelector('[data-summary-avg]');
        const total = document.querySelector('[data-summary-total]');
        if (avg) avg.textContent = data.summary.avg === null ? '—' : `${data.summary.avg} / 5`;
        if (total) total.textContent = String(data.summary.total || 0);
      }
      items.forEach((f) => cache.set(Number(f.id), f));
      return items
        .map(
          (f) => `<tr>
        <td class="rating-inline" title="${Number(f.rating)} out of 5">${'★'.repeat(Number(f.rating) || 0)}${'☆'.repeat(5 - (Number(f.rating) || 0))}</td>
        <td>
          <div class="cell-strong">${SA.escapeHtml(f.client_name || '—')}</div>
          <div class="cell-sub">${SA.escapeHtml(f.client_email || '')}</div>
        </td>
        <td>${SA.escapeHtml(f.project_name || '—')}</td>
        <td>${SA.escapeHtml((f.message || '').slice(0, 110))}${(f.message || '').length > 110 ? '…' : ''}</td>
        <td>${SA.badge(f.status)}</td>
        <td>${SA.formatDate(f.created_at)}</td>
        <td class="cell-actions">
          <div class="row-actions">
            <button class="btn btn-sm btn-outline" type="button" data-status="Reviewed" data-id="${f.id}">Reviewed</button>
            <button class="btn btn-sm btn-outline" type="button" data-status="Published" data-id="${f.id}">Publish</button>
            <button class="btn btn-sm btn-outline" type="button" data-status="Hidden" data-id="${f.id}">Hide</button>
          </div>
        </td>
      </tr>`
        )
        .join('');
    }
  });

  search?.addEventListener('input', debounce(() => table.reset()));
  status?.addEventListener('change', () => table.reset());

  document.getElementById('feedback-body')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-status]');
    if (!btn) return;
    const id = btn.dataset.id;
    const next = btn.dataset.status;
    const current = cache.get(Number(id))?.status;
    if (current === next) {
      SA.toast('Nothing to change — that is the current status.', 'info');
      return;
    }
    try {
      const res = await SA.api(`/api/admin/feedback/${id}`, { method: 'PUT', body: { status: next } });
      SA.toast(res.message || `Feedback marked ${next}.`);
      table.reload();
    } catch (err) {
      SA.toast(err.message, 'error');
    }
  });

  table.reload();
}

/* ============================================================== queries == */
function initQueries() {
  const search = document.getElementById('queries-search');
  const status = document.getElementById('queries-status');
  const form = document.getElementById('query-respond-form');
  const modal = document.getElementById('query-respond');
  const cache = new Map();

  const table = makeTable({
    endpoint: '/api/admin/queries',
    body: document.getElementById('queries-body'),
    pagination: document.getElementById('queries-pagination'),
    params: () => ({ search: search?.value.trim(), status: status?.value }),
    empty: {
      title: 'No queries',
      text: 'Questions raised by clients in their portal appear here.',
      icon: 'fa-comments'
    },
    render: (items) => {
      items.forEach((q) => cache.set(Number(q.id), q));
      return items
        .map(
          (q) => `<tr>
        <td>
          <div class="cell-strong">${SA.escapeHtml(q.name || 'Website visitor')}</div>
          <div class="cell-sub">${SA.escapeHtml(q.email || '')}</div>
        </td>
        <td class="cell-strong">${SA.escapeHtml(q.subject)}</td>
        <td>${SA.escapeHtml((q.message || '').slice(0, 90))}${(q.message || '').length > 90 ? '…' : ''}</td>
        <td>${SA.badge(q.status)}</td>
        <td>${SA.formatDateTime(q.created_at)}</td>
        <td class="cell-actions">
          <div class="row-actions">
            <button class="btn btn-sm btn-primary" type="button" data-respond="${q.id}">Respond</button>
          </div>
        </td>
      </tr>`
        )
        .join('');
    }
  });

  search?.addEventListener('input', debounce(() => table.reset()));
  status?.addEventListener('change', () => table.reset());

  document.getElementById('queries-body')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-respond]');
    if (!btn) return;
    const row = cache.get(Number(btn.dataset.respond));
    if (!row) return;
    clearFieldErrors(form);
    form.querySelector('#qr-id').value = row.id;
    modal.querySelector('[data-qr-from]').textContent = `${row.name || 'Client'}${row.email ? ` · ${row.email}` : ''}`;
    modal.querySelector('[data-qr-subject]').textContent = row.subject || '';
    modal.querySelector('[data-qr-message]').textContent = row.message || '';
    form.querySelector('#qr-response').value = row.admin_response || '';
    form.querySelector('#qr-status').value = row.status === 'New' ? 'Resolved' : row.status;
    openModal(modal);
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(form);
    const id = form.querySelector('#qr-id').value;
    const submit = document.getElementById('qr-submit');
    SA.setLoading(submit, true, 'Sending…');
    try {
      const res = await SA.api(`/api/admin/queries/${id}/respond`, {
        method: 'PUT',
        body: {
          response: form.querySelector('#qr-response').value,
          status: form.querySelector('#qr-status').value
        }
      });
      SA.toast(res.message || 'Response sent.');
      closeModal(modal);
      table.reload();
    } catch (err) {
      applyErrors(form, err);
    } finally {
      SA.setLoading(submit, false);
    }
  });

  table.reload();
}

/* ==================================================== contact messages === */
function initContactMessages() {
  const search = document.getElementById('messages-search');
  const status = document.getElementById('messages-status');
  const form = document.getElementById('message-status-form');
  const modal = document.getElementById('message-read');
  const cache = new Map();

  const table = makeTable({
    endpoint: '/api/admin/contact-messages',
    body: document.getElementById('messages-body'),
    pagination: document.getElementById('messages-pagination'),
    params: () => ({ search: search?.value.trim(), status: status?.value }),
    empty: {
      title: 'No contact messages',
      text: 'Enquiries from the public contact form appear here.',
      icon: 'fa-envelope'
    },
    render: (items) => {
      items.forEach((m) => cache.set(Number(m.id), m));
      return items
        .map(
          (m) => `<tr>
        <td>
          <div class="cell-strong">${SA.escapeHtml(m.name || '—')}</div>
          <div class="cell-sub">${SA.escapeHtml(m.email || '')}</div>
        </td>
        <td class="cell-strong">${SA.escapeHtml(m.subject || '—')}</td>
        <td>${SA.escapeHtml((m.message || '').slice(0, 90))}${(m.message || '').length > 90 ? '…' : ''}</td>
        <td>${SA.badge(m.status)}</td>
        <td>${SA.formatDateTime(m.created_at)}</td>
        <td class="cell-actions">
          <div class="row-actions">
            <button class="btn btn-sm btn-outline" type="button" data-read="${m.id}">Open</button>
            <button class="icon-btn-sm is-danger" type="button" data-delete="${m.id}" title="Delete message" aria-label="Delete message">
              <i class="fa-solid fa-trash" aria-hidden="true"></i>
            </button>
          </div>
        </td>
      </tr>`
        )
        .join('');
    }
  });

  search?.addEventListener('input', debounce(() => table.reset()));
  status?.addEventListener('change', () => table.reset());

  document.getElementById('messages-body')?.addEventListener('click', async (e) => {
    const read = e.target.closest('[data-read]');
    if (read) {
      const row = cache.get(Number(read.dataset.read));
      if (!row) return;
      clearFieldErrors(form);
      modal.querySelector('[data-mr-meta]').textContent =
        `${row.name || ''}${row.email ? ` · ${row.email}` : ''}${row.phone ? ` · ${row.phone}` : ''} — ${SA.formatDateTime(row.created_at)}`;
      modal.querySelector('[data-mr-subject]').textContent = row.subject || '(no subject)';
      modal.querySelector('[data-mr-body]').textContent = row.message || '';
      form.querySelector('#mr-id').value = row.id;
      form.querySelector('#mr-status').value = row.status || 'New';
      openModal(modal);
      return;
    }

    const del = e.target.closest('[data-delete]');
    if (del) {
      const row = cache.get(Number(del.dataset.delete));
      const ok = await SA.confirmDialog({
        title: 'Delete this message?',
        message: `“${row?.subject || 'This message'}” will be removed permanently.`
      });
      if (!ok) return;
      try {
        await SA.api(`/api/admin/contact-messages/${row.id}`, { method: 'DELETE' });
        SA.toast('Message deleted.');
        table.reload();
      } catch (err) {
        SA.toast(err.message, 'error');
      }
    }
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = form.querySelector('#mr-id').value;
    const submit = document.getElementById('mr-submit');
    SA.setLoading(submit, true, 'Saving…');
    try {
      const res = await SA.api(`/api/admin/contact-messages/${id}`, {
        method: 'PUT',
        body: { status: form.querySelector('#mr-status').value }
      });
      SA.toast(res.message || 'Status updated.');
      closeModal(modal);
      table.reload();
    } catch (err) {
      SA.toast(err.message, 'error');
    } finally {
      SA.setLoading(submit, false);
    }
  });

  table.reload();
}

/* ======================================================== notifications == */
function initNotifications() {
  const form = document.getElementById('notification-form');
  const targetSelect = document.getElementById('nt-target');
  const userGroup = document.getElementById('nt-user-group');
  const panel = document.getElementById('notifications-panel');
  const pagination = document.getElementById('notifications-pagination');

  fillSelect(document.getElementById('nt-user'), '/api/admin/clients', (c) => `${c.name} — ${c.email}`, 'Choose an account…');

  targetSelect?.addEventListener('change', () => {
    userGroup.hidden = targetSelect.value !== 'user';
  });

  const state = { page: 1 };

  async function load() {
    panel.innerHTML = SA.loadingState('Loading notifications…');
    pagination.hidden = true;
    try {
      const data = await fetchList('/api/admin/notifications', { page: state.page, limit: 10 });
      if (!data.items.length) {
        panel.innerHTML = SA.emptyState({
          title: 'No notifications yet',
          text: 'System and booking alerts for your account appear here.',
          icon: 'fa-bell'
        });
      } else {
        panel.innerHTML =
          `<div class="activity-list">` +
          data.items
            .map(
              (n) =>
                `<div class="activity-item"${Number(n.is_read) ? '' : ' style="background:#fbf8f2"'}>` +
                `<span class="activity-icon"><i class="fa-solid ${Number(n.is_read) ? 'fa-bell' : 'fa-circle'}" aria-hidden="true"></i></span>` +
                `<div class="activity-body">` +
                `<div class="activity-title">${SA.escapeHtml(n.title)}</div>` +
                `<div class="activity-detail">${SA.escapeHtml(n.message)}</div>` +
                `<div class="activity-time">${SA.formatDateTime(n.created_at)}</div>` +
                `</div>` +
                `<div class="row-actions">` +
                (Number(n.is_read)
                  ? ''
                  : `<button class="icon-btn-sm" type="button" data-read="${n.id}" title="Mark read" aria-label="Mark as read"><i class="fa-solid fa-check" aria-hidden="true"></i></button>`) +
                `<button class="icon-btn-sm is-danger" type="button" data-remove="${n.id}" title="Delete" aria-label="Delete notification"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>` +
                `</div>` +
                `</div>`
            )
            .join('') +
          `</div>`;
        renderPagination(pagination, data, (next) => {
          state.page = next;
          load();
        });
      }
      SA.refreshUnread();
    } catch (err) {
      panel.innerHTML = SA.errorState(err.message, true);
      retryInto(panel, load);
    }
  }

  panel?.addEventListener('click', async (e) => {
    const read = e.target.closest('[data-read]');
    if (read) {
      try {
        await SA.api(`/api/notifications/${read.dataset.read}/read`, { method: 'POST' });
        load();
      } catch (err) {
        SA.toast(err.message, 'error');
      }
      return;
    }
    const remove = e.target.closest('[data-remove]');
    if (remove) {
      try {
        await SA.api(`/api/admin/notifications/${remove.dataset.remove}`, { method: 'DELETE' });
        SA.toast('Notification deleted.');
        load();
      } catch (err) {
        SA.toast(err.message, 'error');
      }
    }
  });

  document.getElementById('mark-all-read')?.addEventListener('click', async () => {
    try {
      await SA.api('/api/notifications/read-all', { method: 'POST' });
      SA.toast('All notifications marked as read.');
      state.page = 1;
      load();
    } catch (err) {
      SA.toast(err.message, 'error');
    }
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(form);
    const submit = document.getElementById('notification-submit');
    SA.setLoading(submit, true, 'Sending…');
    try {
      const res = await SA.api('/api/admin/notifications', { method: 'POST', body: formPayload(form) });
      SA.toast(res.message || 'Notification sent.');
      form.reset();
      userGroup.hidden = true;
      load();
    } catch (err) {
      applyErrors(form, err);
    } finally {
      SA.setLoading(submit, false);
    }
  });

  load();
}

/* ============================================================= reports === */
function initReports() {
  const totals = document.getElementById('report-totals');

  async function load() {
    totals.innerHTML = SA.loadingState('Loading totals…');
    try {
      const { data } = await SA.api('/api/admin/reports');
      const t = data.totals;

      totals.innerHTML =
        statCard({ icon: 'fa-users', value: t.clients, label: 'Clients' }) +
        statCard({ icon: 'fa-compass-drafting', value: t.projects, label: 'Projects' }) +
        statCard({ icon: 'fa-circle-check', value: t.completed, label: 'Completed projects' }) +
        statCard({ icon: 'fa-calendar-check', value: t.bookings, label: 'Bookings' }) +
        statCard({ icon: 'fa-calendar-days', value: t.appointments, label: 'Appointments' }) +
        statCard({ icon: 'fa-file-lines', value: t.documents, label: 'Documents' }) +
        statCard({ icon: 'fa-pen-ruler', value: t.designs, label: 'Designs' }) +
        statCard({ icon: 'fa-comments', value: t.queries, label: 'Queries' }) +
        statCard({ icon: 'fa-envelope', value: t.messages, label: 'Contact messages' }) +
        statCard({ icon: 'fa-star', value: t.avg_rating === null ? '—' : `${t.avg_rating} / 5`, label: `Average rating (${t.feedback})` });

      document.getElementById('r-clients-month').innerHTML = barList(
        data.clientsByMonth.map((r) => ({ label: r.month, count: r.count })),
        'label',
        'count'
      );
      document.getElementById('r-projects-type').innerHTML = barList(data.projectsByType, 'project_type', 'count');
      document.getElementById('r-projects-status').innerHTML = barList(data.projectStatus, 'status', 'count');
      document.getElementById('r-bookings-status').innerHTML = barList(data.bookingStatus, 'status', 'count');
      document.getElementById('r-ratings').innerHTML = barList(
        data.ratingBuckets.map((r) => ({ label: `${r.rating} star${Number(r.rating) === 1 ? '' : 's'}`, count: r.count })),
        'label',
        'count'
      );

      const top = document.getElementById('r-top-clients');
      if (!data.topClients.length) {
        top.innerHTML = SA.emptyState({ title: 'No clients yet', text: 'Sign-ups will be ranked here.' });
      } else {
        top.innerHTML =
          `<table class="data-table"><thead><tr><th>Client</th><th>Projects</th></tr></thead><tbody>` +
          data.topClients
            .map(
              (c) =>
                `<tr><td><div class="cell-strong">${SA.escapeHtml(c.name)}</div><div class="cell-sub">${SA.escapeHtml(c.email)}</div></td>` +
                `<td class="num">${Number(c.project_count) || 0}</td></tr>`
            )
            .join('') +
          `</tbody></table>`;
      }
    } catch (err) {
      totals.innerHTML = SA.errorState(err.message, true);
      retryInto(totals, load);
    }
  }

  document.getElementById('reports-refresh')?.addEventListener('click', load);
  load();
}

/* ============================================================ settings === */
function passwordScore(value) {
  if (!value) return 0;
  let score = 0;
  if (value.length >= 8) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;
  return Math.min(4, score);
}

function initSettings() {
  const profileForm = document.getElementById('settings-profile-form');
  const profileLoading = document.getElementById('settings-profile-loading');
  const passwordForm = document.getElementById('settings-password-form');
  const companyList = document.getElementById('settings-company');
  const companyLoading = document.getElementById('settings-company-loading');

  async function load() {
    profileLoading.hidden = false;
    profileForm.hidden = true;
    companyLoading.hidden = false;
    companyList.hidden = true;
    try {
      const { data } = await SA.api('/api/admin/settings');

      profileForm.querySelector('#st-name').value = data.admin.name || '';
      profileForm.querySelector('#st-email').value = data.admin.email || '';
      profileForm.querySelector('#st-phone').value = data.admin.phone || '';
      profileForm.querySelector('#st-address').value = data.admin.address || '';
      profileForm.querySelector('#st-city').value = data.admin.city || '';
      profileForm.querySelector('#st-state').value = data.admin.state || '';
      profileLoading.hidden = true;
      profileForm.hidden = false;

      const labels = {
        companyName: 'Company name',
        tagline: 'Tagline',
        phone: 'Phone',
        email: 'Email',
        address: 'Office address',
        mapUrl: 'Map URL',
        workingHours: 'Working hours'
      };
      companyList.innerHTML = Object.entries(labels)
        .map(
          ([key, label]) =>
            `<dt>${label}</dt><dd>${SA.escapeHtml(data.company[key] || '—')}</dd>`
        )
        .join('');
      companyLoading.hidden = true;
      companyList.hidden = false;
    } catch (err) {
      profileLoading.innerHTML = SA.errorState(err.message, true);
      companyLoading.innerHTML = SA.errorState(err.message);
      retryInto(profileLoading, load);
    }
  }

  profileForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(profileForm);
    const submit = document.getElementById('settings-profile-submit');
    SA.setLoading(submit, true, 'Saving…');
    try {
      await SA.api('/api/admin/settings', { method: 'PUT', body: formPayload(profileForm) });
      SA.toast('Settings saved.');
    } catch (err) {
      applyErrors(profileForm, err);
    } finally {
      SA.setLoading(submit, false);
    }
  });

  /* live strength meter (mirrors the register screen) */
  const pwInput = document.getElementById('sp-new');
  const meter = document.getElementById('strength-meter');
  const label = document.getElementById('strength-label');
  const LABELS = ['Too weak', 'Weak — add upper, lower, number and symbol.', 'Fair — add a number or symbol.', 'Good — nearly there.', 'Strong password.'];
  pwInput?.addEventListener('input', () => {
    const score = passwordScore(pwInput.value);
    if (meter) meter.dataset.score = String(score);
    if (label) label.textContent = LABELS[score];
  });

  passwordForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(passwordForm);

    const current = passwordForm.querySelector('#sp-current').value;
    const next = passwordForm.querySelector('#sp-new').value;
    const confirm = passwordForm.querySelector('#sp-confirm').value;
    let ok = true;

    if (!current) {
      setFieldError(passwordForm, 'current_password', 'Please enter your current password.');
      ok = false;
    }
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(next)) {
      setFieldError(passwordForm, 'new_password', 'Use 8+ characters with upper, lower, number and special character.');
      ok = false;
    }
    if (next !== confirm) {
      setFieldError(passwordForm, 'confirm_password', 'The two passwords do not match.');
      ok = false;
    }
    if (!ok) return;

    const submit = document.getElementById('settings-password-submit');
    SA.setLoading(submit, true, 'Updating…');
    try {
      await SA.api('/api/admin/settings/password', {
        method: 'PUT',
        body: { current_password: current, new_password: next }
      });
      SA.toast('Password updated.');
      passwordForm.reset();
      if (meter) delete meter.dataset.score;
      if (label) label.textContent = LABELS[0];
    } catch (err) {
      applyErrors(passwordForm, err);
    } finally {
      SA.setLoading(submit, false);
    }
  });

  load();
}

/* ============================================================== dispatch = */
const ADMIN_MODULES = {
  dashboard: initDashboard,
  clients: initClients,
  'client-details': initClientDetail,
  projects: initProjects,
  bookings: initBookings,
  appointments: initAppointments,
  updates: initUpdates,
  designs: () => initFiles('designs'),
  documents: () => initFiles('documents'),
  feedback: initFeedback,
  queries: initQueries,
  'contact-messages': initContactMessages,
  notifications: initNotifications,
  reports: initReports,
  settings: initSettings
};

function startAdmin() {
  AdminShell.init();
  const key = document.body.dataset.module || document.body.dataset.page;
  const module = ADMIN_MODULES[key];
  if (module) {
    try {
      module();
    } catch (err) {
      // A page-level failure must never leave a spinner on screen.
      const main = document.getElementById('admin-main');
      if (main) main.innerHTML = SA.errorState(err.message || 'This screen failed to load.', false);
      // eslint-disable-next-line no-console
      console.error(err);
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startAdmin);
} else {
  startAdmin();
}
