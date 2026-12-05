'use strict';

/**
 * Email service — outgoing transactional email over SMTP (nodemailer).
 *
 * DESIGN NOTES
 *  - Email is strictly BEST EFFORT. Nothing in this module ever rejects, so a
 *    missing or broken SMTP configuration can never break the request that
 *    triggered it. The in-app notification (notificationService) stays the
 *    source of truth; email is a courtesy copy of the same event.
 *  - Outgoing mail is disabled until SMTP_HOST is set in .env — the app keeps
 *    working exactly as before with email off (local development default).
 *  - Every user-supplied value is HTML-escaped before it reaches a body.
 */

const nodemailer = require('nodemailer');
const company = require('../config/company');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const COLORS = {
  dark: '#1C1C1C',
  accent: '#a88a55',
  text: '#444444',
  muted: '#8a8a8a',
  line: '#e6e3dd',
  surface: '#ffffff',
  softBg: '#faf9f7'
};

let transporter = null;

/** True once a real SMTP relay has been configured. */
function isConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_HOST.trim());
}

/** Absolute URL for links inside emails (reset links, portal shortcuts). */
function appUrl(path = '') {
  const base = (process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).trim();
  return `${base.replace(/\/+$/, '')}${path}`;
}

function fromAddress() {
  const configured = process.env.SMTP_FROM && process.env.SMTP_FROM.trim();
  if (configured) return configured;

  const user = process.env.SMTP_USER && process.env.SMTP_USER.trim();
  return user ? `${company.companyName} <${user}>` : `${company.companyName} <no-reply@localhost>`;
}

function getTransporter() {
  if (transporter) return transporter;

  const port = Number(process.env.SMTP_PORT) || 587;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST.trim(),
    port,
    secure: port === 465, // 465 = implicit TLS; 587/25 upgrade with STARTTLS
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD || '' }
      : undefined
  });

  return transporter;
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ------------------------------------------------------------ body blocks */

const P = 'margin:0 0 14px;font-size:15px;line-height:1.65;color:#444;';

function paragraph(text) {
  return `<p style="${P}">${escapeHtml(text)}</p>`;
}

function paragraphHtml(html) {
  // Only for markup produced by THIS module — never for user input.
  return `<p style="${P}">${html}</p>`;
}

/** Definition-style rows (label / value) used for booking & query details. */
function detailRows(rows) {
  const cells = rows
    .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
    .map(
      ([label, value]) => `
        <tr>
          <td style="padding:9px 0;font-size:13px;color:#8a8a8a;width:42%;vertical-align:top;">${escapeHtml(label)}</td>
          <td style="padding:9px 0;font-size:14px;color:#1C1C1C;vertical-align:top;">${escapeHtml(value)}</td>
        </tr>`
    )
    .join('');

  if (!cells) return '';
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 18px;border-top:1px solid ${COLORS.line};">${cells}</table>`;
}

function button(label, href) {
  return `
    <p style="margin:22px 0 6px;">
      <a href="${escapeHtml(href)}"
         style="display:inline-block;background:${COLORS.dark};color:#fff;text-decoration:none;font-size:14px;font-weight:bold;letter-spacing:.04em;padding:13px 26px;border-radius:4px;">
        ${escapeHtml(label)}
      </a>
    </p>`;
}

/* ------------------------------------------------------------------ layout */

function layout({ preheader = '', heading, blocks = [], footer }) {
  const body = blocks.filter(Boolean).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(heading)}</title></head>
<body style="margin:0;padding:0;background:#f1f0ec;font-family:Arial,Helvetica,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f0ec;padding:24px 10px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${COLORS.surface};border-radius:8px;overflow:hidden;border:1px solid ${COLORS.line};">
          <tr>
            <td style="background:${COLORS.dark};padding:20px 28px;">
              <span style="font-size:16px;font-weight:bold;color:#fff;">${escapeHtml(company.companyName)}</span>
              <span style="display:block;margin-top:5px;font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:${COLORS.accent};">${escapeHtml(company.tagline)}</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 16px;font-size:20px;line-height:1.35;color:${COLORS.dark};font-weight:bold;">${escapeHtml(heading)}</h1>
              ${body}
            </td>
          </tr>
          <tr>
            <td style="background:${COLORS.softBg};padding:16px 28px;border-top:1px solid ${COLORS.line};font-size:12px;line-height:1.7;color:${COLORS.muted};">
              ${escapeHtml(footer || `${company.companyName} · ${company.phone} · ${company.email}`)}
              <br>You received this message because an action was taken on your ${escapeHtml(company.companyName)} account.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/* --------------------------------------------------------------- delivery */

/**
 * Send one message. Resolves with `{ sent, reason? }` and NEVER throws —
 * SMTP failures are logged so they are visible without breaking requests.
 */
async function sendMail({ to, subject, html, text }) {
  if (!to || !EMAIL_REGEX.test(String(to).trim())) {
    return { sent: false, reason: 'invalid_recipient' };
  }

  if (!isConfigured()) {
    console.log(`[email] skipped (SMTP_HOST not set) — "${subject}" for ${to}`);
    return { sent: false, reason: 'smtp_not_configured' };
  }

  try {
    const info = await getTransporter().sendMail({
      from: fromAddress(),
      to: String(to).trim(),
      subject,
      html,
      text
    });
    console.log(`[email] sent "${subject}" → ${to} (${info.messageId})`);
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    console.error(`[email] FAILED "${subject}" → ${to}: ${err.message}`);
    return { sent: false, reason: err.message };
  }
}

/* ------------------------------------------------------------- templates */

/** Password reset — carries the single-use, 30 minute token link. */
function sendPasswordReset({ to, name, token }) {
  const resetUrl = appUrl(`/reset-password?token=${token}`);

  return sendMail({
    to,
    subject: `Reset your ${company.companyName} password`,
    html: layout({
      preheader: 'Use the button below to choose a new password. The link expires in 30 minutes.',
      heading: `Hello ${name || 'there'},`,
      blocks: [
        paragraph(`We received a request to reset the password for your account (${to}).`),
        paragraph('This link can only be used once and expires in 30 minutes. If you did not request this, you can safely ignore this email.'),
        button('Choose a new password', resetUrl),
        paragraphHtml(`<span style="font-size:13px;color:#8a8a8a;">Or paste this link into your browser:<br>${escapeHtml(resetUrl)}</span>`)
      ]
    }),
    text: `Hello ${name || 'there'},\n\nWe received a request to reset the password for your account (${to}).\n\nChoose a new password: ${resetUrl}\n\nThe link can only be used once and expires in 30 minutes. If you did not request this, ignore this email.\n`
  });
}

/** Welcome email sent right after a client registers. */
function sendWelcome({ to, name }) {
  return sendMail({
    to,
    subject: `Welcome to ${company.companyName}`,
    html: layout({
      preheader: 'Your client portal is ready — book a consultation, track projects and download documents.',
      heading: `Welcome, ${name || 'there'}!`,
      blocks: [
        paragraph(`Your ${company.companyName} account has been created. Your portal keeps every project update, design, document and appointment in one place.`),
        detailRows([
          ['Book a consultation', 'Request a design consultation in a couple of clicks'],
          ['Track your project', 'Live progress, updates and 3D designs'],
          ['Documents', 'Drawings and reports, downloadable any time']
        ]),
        button('Open your dashboard', appUrl('/client/dashboard')),
        paragraph(`Need help? Reply to this email or call us on ${company.phone}.`)
      ]
    }),
    text: `Welcome, ${name || 'there'}!\n\nYour ${company.companyName} account is ready. Open your dashboard: ${appUrl('/client/dashboard')}\n\nBook a consultation, track project progress and download documents from one place.\n`
  });
}

/** Booking request received (sent to the client who submitted it). */
function sendBookingReceived({ to, name, booking }) {
  return sendMail({
    to,
    subject: `We received your booking request — ${company.companyName}`,
    html: layout({
      preheader: `Your ${booking.project_type} consultation request is pending confirmation.`,
      heading: 'Your booking request is in',
      blocks: [
        paragraph(`Thank you ${name || ''} — we have your consultation request and our team will confirm it shortly.`),
        detailRows([
          ['Project type', booking.project_type],
          ['Location', booking.project_location],
          ['Preferred date', booking.preferred_date],
          ['Preferred time', booking.preferred_time],
          ['Budget range', booking.budget],
          ['Status', 'Pending']
        ]),
        paragraph('You will receive another email as soon as the request is confirmed, rescheduled or declined.'),
        button('View my bookings', appUrl('/client/appointments'))
      ]
    }),
    text: `Thank you ${name || ''} — we received your ${booking.project_type} consultation request for ${booking.preferred_date} at ${booking.preferred_time}. It is pending confirmation.\n\nView your bookings: ${appUrl('/client/appointments')}\n`
  });
}

/** Booking decision made by the admin (confirm / reject / reschedule / …). */
function sendBookingUpdate({ to, name, status, message, detail }) {
  return sendMail({
    to,
    subject: `Booking ${String(status).toLowerCase()} — ${company.companyName}`,
    html: layout({
      preheader: message,
      heading: `Your booking is ${String(status).toLowerCase()}`,
      blocks: [
        paragraph(`Hello ${name || 'there'},`),
        paragraph(message),
        detailRows([
          ['Project type', detail && detail.project_type],
          ['New date', detail && detail.date],
          ['New time', detail && detail.time],
          ['Status', status]
        ]),
        button('View my appointments', appUrl('/client/appointments'))
      ]
    }),
    text: `Hello ${name || 'there'},\n\n${message}\n\nView your appointments: ${appUrl('/client/appointments')}\n`
  });
}

/** Acknowledgement for a public contact-form enquiry. */
function sendContactAcknowledgement({ to, name, subject }) {
  return sendMail({
    to,
    subject: `We received your enquiry — ${company.companyName}`,
    html: layout({
      preheader: 'Thank you for contacting us — we will get back to you shortly.',
      heading: `Thank you, ${name || 'there'}!`,
      blocks: [
        paragraph(`Your message has reached the ${company.companyName} team. We aim to respond within one working day.`),
        detailRows([['Your subject', subject]]),
        paragraph(`While you wait, feel free to explore our work or reach us directly on ${company.phone}.`),
        button('Explore our projects', appUrl('/#projects'))
      ]
    }),
    text: `Thank you ${name || 'there'} — we received your enquiry ("${subject}") and will get back to you within one working day.\n\n${company.companyName} · ${company.phone}\n`
  });
}

/** Answer to a client support query, sent to the email on the query. */
function sendQueryResponse({ to, name, subject, response }) {
  return sendMail({
    to,
    subject: `Response to your query — ${company.companyName}`,
    html: layout({
      preheader: String(response).slice(0, 120),
      heading: 'We have replied to your query',
      blocks: [
        paragraph(`Hello ${name || 'there'},`),
        detailRows([['Query', subject]]),
        paragraph('Our team responded with the following:'),
        `<div style="margin:0 0 18px;padding:14px 16px;background:${COLORS.softBg};border-left:3px solid ${COLORS.accent};border-radius:4px;font-size:14px;line-height:1.65;color:#444;white-space:pre-wrap;">${escapeHtml(response)}</div>`,
        button('Open my queries', appUrl('/client/queries'))
      ]
    }),
    text: `Hello ${name || 'there'},\n\nWe responded to your query "${subject}":\n\n${response}\n\nOpen your queries: ${appUrl('/client/queries')}\n`
  });
}

module.exports = {
  isConfigured,
  appUrl,
  sendMail,
  sendPasswordReset,
  sendWelcome,
  sendBookingReceived,
  sendBookingUpdate,
  sendContactAcknowledgement,
  sendQueryResponse
};
