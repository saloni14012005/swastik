/* ==========================================================================
   Swastik Architects — shared front-end behaviour
   · JSON API helper (credentials included)
   · toast notifications
   · navbar (sticky + mobile drawer)
   · small UI utilities (empty states, confirm dialog, pagination)
   ========================================================================== */

'use strict';

const SA = (() => {
  /* ------------------------------------------------------------ API ---- */
  async function api(path, { method = 'GET', body, formData } = {}) {
    const options = { method, credentials: 'same-origin', headers: {} };

    if (formData) {
      options.body = formData; // browser sets the multipart boundary
    } else if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }

    let res;
    try {
      res = await fetch(path, options);
    } catch (err) {
      throw new ApiError('Unable to reach the server. Please check your connection and try again.', 0);
    }

    let payload = null;
    const text = await res.text();
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
    }

    if (!res.ok) {
      const message = payload && payload.message
        ? payload.message
        : res.status === 401
          ? 'Your session has expired. Please log in again.'
          : 'Something went wrong. Please try again.';
      const error = new ApiError(message, res.status, payload);

      // Only bounce to /login when the SESSION actually expired. Auth calls
      // (/api/auth/login, /logout …) and guest pages (the login form itself)
      // must not navigate away, otherwise the caller never gets a chance to
      // show "Invalid email or password" — the reload wipes the message.
      const isAuthCall = path.startsWith('/api/auth/');
      const onGuestPage = /^\/(login|register|forgot-password|reset-password)(\/|\.html)?$/.test(
        window.location.pathname
      );
      if (res.status === 401 && !isAuthCall && !onGuestPage) {
        window.location.href = '/login';
      }
      throw error;
    }

    return payload;
  }

  class ApiError extends Error {
    constructor(message, status, payload) {
      super(message);
      this.status = status;
      this.payload = payload;
    }
  }

  /* ---------------------------------------------------------- toasts ---- */
  function ensureStack() {
    let stack = document.querySelector('.toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'toast-stack';
      stack.setAttribute('role', 'status');
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    return stack;
  }

  function toast(message, type = 'success', ttl = 4200) {
    const icons = {
      success: 'fa-circle-check',
      error: 'fa-circle-xmark',
      warning: 'fa-triangle-exclamation',
      info: 'fa-circle-info'
    };
    const stack = ensureStack();
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.innerHTML =
      `<i class="fa-solid ${icons[type] || icons.info}" aria-hidden="true"></i>` +
      `<div class="toast-body"></div>` +
      `<button class="toast-close" type="button" aria-label="Dismiss notification">&times;</button>`;
    el.querySelector('.toast-body').textContent = message;
    el.querySelector('.toast-close').addEventListener('click', () => el.remove());
    stack.appendChild(el);
    window.setTimeout(() => el.remove(), ttl);
    return el;
  }

  /* ---------------------------------------------------------- logout ---- *
   * One shared implementation for every page (website, client portal, admin
   * portal). Elements are marked as bound so page scripts never attach a
   * second handler to the same button.
   */
  async function logout(button) {
    if (button && button.dataset.busy === '1') return;
    if (button) {
      button.dataset.busy = '1';
      button.disabled = true;
      button.textContent = 'Signing out…';
    }
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      // A session that is already gone (401) is not worth reporting.
      if (err && err.status && err.status !== 401) {
        toast(err.message || 'Unable to sign out.', 'error');
      }
    }
    window.location.href = '/login';
  }

  function bindLogout() {
    document.querySelectorAll('[data-logout]').forEach((btn) => {
      if (btn.dataset.logoutBound === '1') return;
      btn.dataset.logoutBound = '1';
      btn.addEventListener('click', () => logout(btn));
    });
  }

  /* ------------------------------------------------------- confirm box --- */
  function confirmDialog({ title, message, confirmText = 'Delete', cancelText = 'Cancel', danger = true }) {
    return new Promise((resolve) => {
      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      backdrop.innerHTML =
        `<div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="confirm-title">` +
        `<h3 id="confirm-title"></h3><p class="muted confirm-copy"></p>` +
        `<div class="modal-actions">` +
        `<button type="button" class="btn btn-outline" data-act="cancel"></button>` +
        `<button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok"></button>` +
        `</div></div>`;
      backdrop.querySelector('#confirm-title').textContent = title;
      backdrop.querySelector('.confirm-copy').textContent = message;
      backdrop.querySelector('[data-act="cancel"]').textContent = cancelText;
      backdrop.querySelector('[data-act="ok"]').textContent = confirmText;

      const close = (value) => {
        backdrop.remove();
        document.removeEventListener('keydown', onKey);
        resolve(value);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') close(false);
      };

      backdrop.querySelector('[data-act="cancel"]').addEventListener('click', () => close(false));
      backdrop.querySelector('[data-act="ok"]').addEventListener('click', () => close(true));
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) close(false);
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(backdrop);
      backdrop.querySelector('[data-act="ok"]').focus();
    });
  }

  /* ------------------------------------------------------------ UI ------ */
  function setLoading(button, loading, loadingText) {
    if (!button) return;
    if (loading) {
      button.dataset.label = button.textContent;
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.textContent = loadingText || 'Please wait…';
    } else {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      if (button.dataset.label) button.textContent = button.dataset.label;
    }
  }

  function emptyState({ title, text, icon = 'fa-folder-open', action } = {}) {
    return (
      `<div class="empty-state">` +
      `<i class="fa-solid ${icon}" aria-hidden="true"></i>` +
      `<h3>${escapeHtml(title || 'Nothing here yet')}</h3>` +
      `<p>${escapeHtml(text || '')}</p>` +
      (action ? `<a class="btn btn-outline" href="${action.href}">${escapeHtml(action.label)}</a>` : '') +
      `</div>`
    );
  }

  function errorState(message, retry) {
    return (
      `<div class="empty-state">` +
      `<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>` +
      `<h3>Unable to load</h3><p>${escapeHtml(message || 'Please try again.')}</p>` +
      (retry ? `<button type="button" class="btn btn-outline" data-retry>Try again</button>` : '') +
      `</div>`
    );
  }

  function loadingState(label = 'Loading…') {
    return `<div class="loading-block"><div class="spinner" aria-hidden="true"></div><p>${escapeHtml(label)}</p></div>`;
  }

  function badge(value) {
    const map = {
      // bookings / appointments / queries / feedback
      Pending: 'warning',
      Confirmed: 'success',
      Completed: 'success',
      Cancelled: 'danger',
      Rejected: 'danger',
      Rescheduled: 'warning',
      Upcoming: 'info',
      New: 'danger',
      'In Progress': 'warning',
      Resolved: 'success',
      Reviewed: 'info',
      Published: 'success',
      Hidden: 'neutral',
      Active: 'success',
      Inactive: 'neutral',
      // projects
      Planning: 'neutral',
      Design: 'info',
      Approval: 'warning',
      Construction: 'warning',
      Interior: 'info',
      // contact
      Closed: 'neutral'
    };
    const cls = map[value] || 'neutral';
    return `<span class="badge badge-${cls}">${escapeHtml(String(value || '—'))}</span>`;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  }

  function formatDate(value, opts) {
    if (!value) return '—';
    const d = new Date(String(value).length === 10 ? `${value}T00:00:00` : value);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-GB', opts || { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function formatDateTime(value) {
    if (!value) return '—';
    const d = new Date(String(value).length === 10 ? `${value}T00:00:00` : value);
    if (Number.isNaN(d.getTime())) return '—';
    return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString(
      'en-GB',
      { hour: '2-digit', minute: '2-digit' }
    )}`;
  }

  function qs(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  /* -------------------------------------------------------- navbar ------ */
  function initNavbar() {
    const navbar = document.querySelector('.site-nav, .portal-nav');
    if (!navbar) return;

    const toggle = navbar.querySelector('.nav-toggle');
    const drawer = navbar.querySelector('.nav-drawer');

    const onScroll = () => {
      navbar.classList.toggle('is-scrolled', window.scrollY > 24);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    if (toggle && drawer) {
      toggle.addEventListener('click', () => {
        const open = drawer.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        document.body.style.overflow = open ? 'hidden' : '';
      });

      drawer.addEventListener('click', (e) => {
        if (e.target.closest('a')) {
          drawer.classList.remove('is-open');
          toggle.setAttribute('aria-expanded', 'false');
          document.body.style.overflow = '';
        }
      });

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && drawer.classList.contains('is-open')) {
          drawer.classList.remove('is-open');
          toggle.setAttribute('aria-expanded', 'false');
          document.body.style.overflow = '';
          toggle.focus();
        }
      });
    }
  }

  /* -------------------------------------------------- reveal on scroll --- */
  function initReveal() {
    const targets = document.querySelectorAll('[data-reveal]');
    if (!targets.length) return;

    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      targets.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    targets.forEach((el) => observer.observe(el));
  }

  /* ------------------------------------------------ unread notifications - */
  async function refreshUnread() {
    const mounts = document.querySelectorAll('[data-unread-count]');
    if (!mounts.length) return;
    try {
      const res = await api('/api/notifications/unread-count');
      const count = res?.data?.count ?? 0;
      mounts.forEach((el) => {
        el.textContent = count > 99 ? '99+' : String(count);
        el.classList.toggle('d-none', count === 0);
        el.closest('[data-notifications-link]')?.classList.toggle('has-unread', count > 0);
      });
    } catch {
      /* silent — badge is cosmetic */
    }
  }

  function init() {
    document.querySelectorAll('[data-year]').forEach((el) => {
      el.textContent = String(new Date().getFullYear());
    });
    initNavbar();
    initReveal();
    refreshUnread();
    bindLogout();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    api,
    ApiError,
    toast,
    logout,
    confirmDialog,
    setLoading,
    emptyState,
    errorState,
    loadingState,
    badge,
    escapeHtml,
    formatDate,
    formatDateTime,
    qs,
    refreshUnread,
    initReveal
  };
})();
