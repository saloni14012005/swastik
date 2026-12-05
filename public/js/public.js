/* ==========================================================================
   Swastik Architects — public website behaviour
   · project gallery (load / filter / loading · empty · error states)
   · testimonials (published client feedback)
   · contact form (client-side validation + API submit)
   ========================================================================== */

'use strict';

(() => {
  const grid = document.getElementById('projects-grid');
  const filterBar = document.querySelector('.filter-bar');
  let currentFilter = 'All';

  function projectCard(p) {
    const image = p.cover_image || '/images/project-1.svg';
    return `
      <article class="project-card" data-reveal>
        <div class="project-thumb">
          <img src="${SA.escapeHtml(image)}" alt="Illustration for ${SA.escapeHtml(p.project_name)}" loading="lazy" width="1200" height="800">
          <span class="project-type-tag">${SA.escapeHtml(p.project_type)}</span>
        </div>
        <div class="project-body">
          <h3>${SA.escapeHtml(p.project_name)}</h3>
          <p class="project-loc">
            <i class="fa-solid fa-location-dot" aria-hidden="true"></i>
            ${SA.escapeHtml(p.location)}
          </p>
          <p>${SA.escapeHtml(p.description || '')}</p>
          <a class="learn-more link-accent" href="/#contact" style="margin-top: .8rem; font-size: .78rem; letter-spacing: .14em; text-transform: uppercase;">
            View Project <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
          </a>
        </div>
      </article>`;
  }

  async function loadProjects() {
    if (!grid) return;
    grid.innerHTML = SA.loadingState('Loading projects…');

    try {
      const res = await SA.api(`/api/projects?category=${encodeURIComponent(currentFilter)}`);
      const projects = res?.data?.projects || [];

      if (!projects.length) {
        grid.innerHTML = SA.emptyState({
          title: 'No projects found',
          text:
            currentFilter === 'All'
              ? 'Featured projects will appear here shortly.'
              : `No ${currentFilter.toLowerCase()} projects have been published yet.`,
          icon: 'fa-compass-drafting'
        });
        return;
      }

      grid.innerHTML = projects.map(projectCard).join('');
      SA.initReveal();
    } catch (err) {
      grid.innerHTML = SA.errorState(err.message);
      const retry = grid.querySelector('[data-retry]');
      if (retry) retry.addEventListener('click', loadProjects);
    }
  }

  if (filterBar) {
    filterBar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-filter]');
      if (!btn) return;
      filterBar.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('is-active', b === btn);
        b.setAttribute('aria-pressed', String(b === btn));
      });
      currentFilter = btn.dataset.filter;
      loadProjects();
    });
  }

  /* ----------------------------------------------------- testimonials --- */
  const testimonialsGrid = document.getElementById('testimonials-grid');

  function starIcons(rating) {
    const value = Math.max(0, Math.min(5, Number(rating) || 0));
    let html = '';
    for (let i = 1; i <= 5; i++) {
      html += `<i class="${i <= value ? 'fa-solid' : 'fa-regular'} fa-star" aria-hidden="true"></i>`;
    }
    return html;
  }

  function initialsOf(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'C';
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function testimonialCard(t) {
    const project = t.project_type
      ? `<span class="testimonial-project">${SA.escapeHtml(t.project_type)}</span>`
      : '';

    return `
      <figure class="testimonial-card" data-reveal>
        <div class="testimonial-stars" role="img" aria-label="${Number(t.rating)} out of 5 stars">
          ${starIcons(t.rating)}
        </div>
        <blockquote class="testimonial-quote">“${SA.escapeHtml(t.message)}”</blockquote>
        <figcaption class="testimonial-author">
          <span class="testimonial-avatar" aria-hidden="true">${SA.escapeHtml(initialsOf(t.client_name))}</span>
          <span>
            <strong>${SA.escapeHtml(t.client_name)}</strong>
            ${project}
          </span>
        </figcaption>
      </figure>`;
  }

  async function loadTestimonials() {
    if (!testimonialsGrid) return;

    try {
      const res = await SA.api('/api/testimonials?limit=9');
      const testimonials = res?.data?.testimonials || [];

      if (!testimonials.length) {
        // Nothing published yet — fold the whole section away rather than
        // showing an empty block to visitors.
        const section = document.getElementById('testimonials');
        if (section) section.hidden = true;
        return;
      }

      testimonialsGrid.innerHTML = testimonials.map(testimonialCard).join('');
      SA.initReveal();
    } catch (err) {
      // Testimonials are decorative — never surface an error state for them.
      const section = document.getElementById('testimonials');
      if (section) section.hidden = true;
    }
  }

  /* ------------------------------------------------------------ contact -- */
  const form = document.getElementById('contact-form');

  function setError(id, message) {
    const input = document.getElementById(id);
    const slot = document.querySelector(`[data-error-for="${id}"]`);
    if (slot) slot.textContent = message || '';
    if (input) input.classList.toggle('is-invalid', Boolean(message));
  }

  function validateContact() {
    let ok = true;
    const name = document.getElementById('c-name');
    const email = document.getElementById('c-email');
    const subject = document.getElementById('c-subject');
    const message = document.getElementById('c-message');

    if (!name.value.trim()) {
      setError('c-name', 'Please enter your name.');
      ok = false;
    } else setError('c-name', '');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) {
      setError('c-email', 'Please enter a valid email address.');
      ok = false;
    } else setError('c-email', '');

    if (!subject.value.trim()) {
      setError('c-subject', 'Please enter a subject.');
      ok = false;
    } else setError('c-subject', '');

    if (!message.value.trim()) {
      setError('c-message', 'Please enter a message.');
      ok = false;
    } else setError('c-message', '');

    return ok;
  }

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!validateContact()) {
        SA.toast('Please complete all required fields.', 'warning');
        return;
      }

      const submit = document.getElementById('contact-submit');
      SA.setLoading(submit, true, 'Sending…');

      try {
        const payload = {
          name: document.getElementById('c-name').value.trim(),
          email: document.getElementById('c-email').value.trim(),
          phone: document.getElementById('c-phone').value.trim(),
          subject: document.getElementById('c-subject').value.trim(),
          message: document.getElementById('c-message').value.trim()
        };
        const res = await SA.api('/api/contact', { method: 'POST', body: payload });
        SA.toast(res.message || 'Your enquiry has been submitted.', 'success');
        form.reset();
      } catch (err) {
        SA.toast(err.message || 'Unable to submit your enquiry.', 'error');
      } finally {
        SA.setLoading(submit, false);
      }
    });

    // clear a field error as soon as the visitor starts typing
    form.addEventListener('input', (e) => {
      const slot = document.querySelector(`[data-error-for="${e.target.id}"]`);
      if (slot) {
        slot.textContent = '';
        e.target.classList.remove('is-invalid');
      }
    });
  }

  loadProjects();
  loadTestimonials();
})();
