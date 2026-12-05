'use strict';

/**
 * Error handling.
 *
 * - `asyncHandler` wraps async route handlers so rejected promises reach
 *   the error middleware instead of crashing the process.
 * - `ApiError` lets controllers throw typed, safe errors.
 * - `errorHandler` logs full detail server-side and returns a generic,
 *   non-leaky message to the client (no SQL text, no stack traces, no paths).
 */

class ApiError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
    this.expose = true;
  }
}

const { render } = require('../services/pageService');
const { publicNav } = require('../services/publicNav');

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

/** 404 for unknown API endpoints and unknown pages. */
function notFound(req, res, next) {
  if (req.originalUrl.startsWith('/api/')) {
    return res.status(404).json({ success: false, message: 'The requested resource could not be found.' });
  }
  /* the not-found screen carries the website's navigation too */
  return render(res, '404.html', { status: 404, locals: publicNav(req) });
}

/* eslint-disable no-unused-vars */
function errorHandler(err, req, res, next) {
  const status = Number(err.statusCode) || 500;

  // Log everything server-side for debugging (full stack only for real bugs).
  if (status >= 500) {
    console.error(`[ERROR] ${req.method} ${req.originalUrl} -> ${status}`);
    console.error(err.stack || err.message || err);
  } else {
    console.warn(`[WARN] ${req.method} ${req.originalUrl} -> ${status}: ${err.message}`);
  }

  if (res.headersSent) return next(err);

  if (req.originalUrl.startsWith('/api/')) {
    const message =
      err.expose || status < 500
        ? err.message || 'Invalid request.'
        : 'Something went wrong. Please try again.';
    return res.status(status).json({ success: false, message });
  }

  // HTML pages: the shared error screen — same navbar as the rest of the
  // website, with the message escaped before it reaches the template.
  const message =
    err.expose || status < 500
      ? err.message || 'Invalid request.'
      : 'Something went wrong. Please try again.';

  try {
    return render(res, 'error.html', {
      status,
      locals: {
        ...publicNav(req),
        errorStatus: status,
        errorMessage: escapeHtml(message)
      }
    });
  } catch (renderErr) {
    /* last resort if the view is missing — never leak details */
    return res
      .status(status)
      .send(
        `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">` +
          `<meta name="viewport" content="width=device-width,initial-scale=1">` +
          `<title>Something went wrong | Swastik Architects</title>` +
          `<link rel="stylesheet" href="/css/variables.css"><link rel="stylesheet" href="/css/global.css">` +
          `</head><body class="error-page"><main class="error-box">` +
          `<p class="eyebrow">Error ${status}</p><h1>${escapeHtml(message)}</h1>` +
          `<a class="btn btn-primary" href="/">Back to home</a></main></body></html>`
      );
  }
}

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}

module.exports = { ApiError, asyncHandler, notFound, errorHandler };
