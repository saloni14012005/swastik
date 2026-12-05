/* ==========================================================================
   Swastik Architects — authentication forms
   · login (with account-type segmented control — a UX hint only; the server
     decides the role and the redirect)
   · register (full client-side validation + live password strength)
   · forgot-password / reset-password
   ========================================================================== */

'use strict';

(() => {
  const STRONG = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

  function setError(id, message) {
    const input = document.getElementById(id);
    const slot = document.querySelector(`[data-error-for="${id}"]`);
    if (slot) slot.textContent = message || '';
    if (input) input.classList.toggle('is-invalid', Boolean(message));
  }

  function clearErrors(scope) {
    scope.querySelectorAll('.field-error').forEach((el) => (el.textContent = ''));
    scope.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
  }

  function passwordScore(value) {
    if (!value) return 0;
    let score = 0;
    if (value.length >= 8) score += 1;
    if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
    if (/\d/.test(value)) score += 1;
    if (/[^A-Za-z0-9]/.test(value)) score += 1;
    if (value.length >= 12 && score >= 3) score = Math.min(4, score + 0);
    return Math.min(4, score);
  }

  const LABELS = [
    'Use 8+ characters with upper, lower, number and special character.',
    'Weak — keep going.',
    'Fair — add a number or symbol.',
    'Good — nearly there.',
    'Strong password.'
  ];

  function initStrength(inputId) {
    const input = document.getElementById(inputId);
    const meter = document.getElementById('strength-meter');
    const label = document.getElementById('strength-label');
    if (!input || !meter || !label) return;

    input.addEventListener('input', () => {
      const score = passwordScore(input.value);
      meter.dataset.score = String(score);
      label.textContent = LABELS[score];
    });
  }

  /* password visibility toggles */
  document.querySelectorAll('.toggle-password').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = btn.parentElement.querySelector('input');
      const icon = btn.querySelector('i');
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
      icon.classList.toggle('fa-eye', showing);
      icon.classList.toggle('fa-eye-slash', !showing);
    });
  });

  /* ------------------------------------------------ signed-in notice ----
     The auth pages used to redirect signed-in visitors back to their
     dashboard, so clicking the website's "Login" link silently threw you out
     of the page you were reading. The page now renders normally and this
     note explains who is already signed in, with a way back (or out). */
  async function showSignedInNote() {
    let user = null;
    try {
      const res = await SA.api('/api/auth/me');
      user = res && res.data ? res.data.user : null;
    } catch {
      user = null; // 401 — simply not signed in
    }
    if (!user) return;

    const card = document.querySelector('.auth-card');
    if (!card || document.getElementById('signed-in-note')) return;

    const dashboard = user.role === 'admin' ? '/admin/dashboard' : '/client/dashboard';
    const note = document.createElement('div');
    note.className = 'dev-note';
    note.id = 'signed-in-note';
    note.innerHTML =
      `<strong>You are signed in as ${SA.escapeHtml(user.name)}</strong> ` +
      `(${SA.escapeHtml(user.email)}), so there is nothing to sign in to again — ` +
      `<a href="${dashboard}">continue to your dashboard</a>, or ` +
      `<button type="button" class="link-button" data-logout>log out</button>.`;
    card.insertBefore(note, card.firstElementChild);

    note.querySelector('[data-logout]').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        await SA.api('/api/auth/logout', { method: 'POST' });
      } catch {
        /* session may already be gone */
      }
      window.location.href = '/login';
    });
  }

  showSignedInNote();

  /* ------------------------------------------------------------- login --- */
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    let expectedRole = 'client';

    document.querySelectorAll('.segment').forEach((seg) => {
      seg.addEventListener('click', () => {
        document.querySelectorAll('.segment').forEach((s) => {
          const active = s === seg;
          s.classList.toggle('is-active', active);
          s.setAttribute('aria-selected', String(active));
        });
        expectedRole = seg.dataset.role;
      });
    });

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErrors(loginForm);

      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;
      let ok = true;

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setError('email', 'Please enter a valid email address.');
        ok = false;
      }
      if (!password) {
        setError('password', 'Please enter your password.');
        ok = false;
      }
      if (!ok) {
        SA.toast('Please complete all required fields.', 'warning');
        return;
      }

      const submit = document.getElementById('login-submit');
      SA.setLoading(submit, true, 'Signing in…');

      try {
        const res = await SA.api('/api/auth/login', { method: 'POST', body: { email, password } });
        const role = res.data.user.role;

        if (role !== expectedRole) {
          SA.toast(
            role === 'admin'
              ? 'This is an administrator account — signing you in to the admin panel.'
              : 'This is a client account — signing you in to your project portal.',
            'warning'
          );
        } else {
          SA.toast(res.message || 'Signed in successfully.', 'success');
        }

        window.setTimeout(() => {
          window.location.href = res.data.redirect;
        }, 500);
      } catch (err) {
        const message = err.message || 'Unable to sign in.';
        // 401 / 403 are credential problems — flag the password field as well
        // as the toast so the failure is impossible to miss.
        if (err.status === 401 || err.status === 403) setError('password', message);
        SA.toast(message, 'error');
        SA.setLoading(submit, false);
        document.getElementById('password').focus();
      }
    });
  }

  /* ---------------------------------------------------------- register --- */
  const registerForm = document.getElementById('register-form');
  if (registerForm) {
    initStrength('password');

    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErrors(registerForm);

      const value = (id) => document.getElementById(id).value.trim();
      const name = value('name');
      const email = value('email');
      const phone = value('phone');
      const password = document.getElementById('password').value;
      const confirm = document.getElementById('confirm').value;
      const terms = document.getElementById('terms').checked;

      let ok = true;

      if (name.length < 2) {
        setError('name', 'Please enter your full name.');
        ok = false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setError('email', 'Please enter a valid email address.');
        ok = false;
      }
      if (!phone) {
        setError('phone', 'Please enter your phone number.');
        ok = false;
      }
      if (!STRONG.test(password)) {
        setError('password', 'Password does not meet the requirements below.');
        ok = false;
      }
      if (password !== confirm) {
        setError('confirm', 'Passwords do not match.');
        ok = false;
      }
      if (!terms) {
        setError('terms', 'Please confirm to continue.');
        ok = false;
      }

      if (!ok) {
        SA.toast('Please complete all required fields.', 'warning');
        return;
      }

      const submit = document.getElementById('register-submit');
      SA.setLoading(submit, true, 'Creating account…');

      try {
        // NOTE: no role field is ever sent — the server creates a client.
        const res = await SA.api('/api/auth/register', {
          method: 'POST',
          body: {
            name,
            email,
            phone,
            password,
            address: value('address'),
            city: value('city'),
            state: value('state')
          }
        });
        SA.toast(res.message || 'Account created.', 'success');
        window.setTimeout(() => {
          window.location.href = '/login?registered=1';
        }, 900);
      } catch (err) {
        SA.toast(err.message || 'Unable to create your account.', 'error');
        SA.setLoading(submit, false);
      }
    });
  }

  /* ------------------------------------------------------ forgot password - */
  const forgotForm = document.getElementById('forgot-form');
  if (forgotForm) {
    forgotForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErrors(forgotForm);

      const email = document.getElementById('email').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setError('email', 'Please enter a valid email address.');
        return;
      }

      const submit = document.getElementById('forgot-submit');
      SA.setLoading(submit, true, 'Sending…');

      try {
        const res = await SA.api('/api/auth/forgot-password', { method: 'POST', body: { email } });
        SA.toast(res.message, 'success');

        const slot = document.getElementById('dev-note-slot');
        if (slot && res.data && res.data.devResetUrl) {
          // DEVELOPMENT MODE: no mail service configured — show the link
          // instead of pretending an email was sent.
          slot.innerHTML =
            `<div class="dev-note"><strong>Development mode:</strong> no email service is ` +
            `configured, so your reset link is shown here instead of being sent. ` +
            `<a href="${SA.escapeHtml(res.data.devResetUrl)}">Open reset link</a></div>`;
        }
        SA.setLoading(submit, false);
      } catch (err) {
        SA.toast(err.message || 'Unable to process your request.', 'error');
        SA.setLoading(submit, false);
      }
    });
  }

  /* ----------------------------------------------------- reset password --- */
  const resetForm = document.getElementById('reset-form');
  if (resetForm) {
    const tokenInput = document.getElementById('token');
    const token = SA.qs('token') || '';
    tokenInput.value = token;

    const tokenSlot = document.getElementById('token-note-slot');
    if (!token && tokenSlot) {
      tokenSlot.innerHTML =
        `<div class="dev-note">This password reset link is invalid or has expired. ` +
        `<a href="/forgot-password">Request a new link</a>.</div>`;
      resetForm.querySelector('button[type="submit"]').disabled = true;
    }

    initStrength('password');

    resetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErrors(resetForm);

      const password = document.getElementById('password').value;
      const confirm = document.getElementById('confirm').value;
      let ok = true;

      if (!STRONG.test(password)) {
        setError('password', 'Password does not meet the requirements below.');
        ok = false;
      }
      if (password !== confirm) {
        setError('confirm', 'Passwords do not match.');
        ok = false;
      }
      if (!ok) {
        SA.toast('Please check the password fields.', 'warning');
        return;
      }

      const submit = document.getElementById('reset-submit');
      SA.setLoading(submit, true, 'Updating…');

      try {
        const res = await SA.api('/api/auth/reset-password', {
          method: 'POST',
          body: { token, password }
        });
        SA.toast(res.message || 'Password updated.', 'success');
        window.setTimeout(() => {
          window.location.href = res.data?.redirect || '/login';
        }, 900);
      } catch (err) {
        SA.toast(err.message || 'Unable to reset your password.', 'error');
        SA.setLoading(submit, false);
      }
    });
  }
})();
