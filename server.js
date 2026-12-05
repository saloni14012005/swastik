'use strict';

/**
 * Swastik Architects — application entry point.
 *
 * Stack: Node.js + Express + Supabase (PostgreSQL) + server-rendered HTML/CSS/JS.
 * Auth: JWT — signed token delivered via an httpOnly cookie (browsers)
 *       or an Authorization: Bearer header (API clients), with
 *       server-side role checks on every request.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const helmet = require('helmet');

const db = require('./config/database');
const { attachUser } = require('./middleware/authMiddleware');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const { handleUploadError } = require('./middleware/uploadMiddleware');
const company = require('./config/company');
const emailService = require('./services/emailService');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

/* ---------------------------------------------------------------- security */
app.disable('x-powered-by');
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        styleSrc: ["'self'", 'https://fonts.googleapis.com', "'unsafe-inline'"],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        scriptSrc: ["'self'"],
        frameSrc: ["'self'", 'https://www.google.com', 'https://maps.google.com'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"]
      }
    },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  })
);

/* ----------------------------------------------------------- body parsing */
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

/* --------------------------------------------------------------- auth ----
 * No server-side session store: attachUser verifies the JWT (Bearer header
 * or swastik_jwt httpOnly cookie) and re-checks the user in the database. */
app.use(attachUser);

/* ----------------------------------------------------------------- static */
app.use(
  express.static(path.join(__dirname, 'public'), {
    index: false,
    maxAge: IS_PROD ? '1d' : 0,
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-store');
    }
  })
);

/* Company placeholders available to every view render. */
app.use((req, res, next) => {
  res.locals.company = company;
  next();
});

/* ------------------------------------------------------------------- APIs */
app.use('/api/health', (req, res) =>
  res.json({ success: true, message: 'Swastik Architects API is running.' })
);
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/client', require('./routes/clientRoutes'));
app.use('/api/bookings', require('./routes/bookingRoutes'));
app.use('/api', require('./routes/projectRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api', require('./routes/publicRoutes'));

/* ----------------------------------------------------------------- pages */
app.use(require('./routes/pageRoutes'));

/* --------------------------------------------------------------- pages 404 */
app.use(notFound);
app.use(handleUploadError);
app.use(errorHandler);

/* ------------------------------------------------------------------ start */
async function start() {
  try {
    await db.ping();
    console.log('[db] PostgreSQL (Supabase) connection OK');
    console.log(
      emailService.isConfigured()
        ? `[email] SMTP configured (${process.env.SMTP_HOST}:${process.env.SMTP_PORT || 587}) — outgoing mail enabled`
        : '[email] SMTP_HOST not set — outgoing mail disabled (set it in .env to enable)'
    );
    app.listen(PORT, () => {
      console.log(`[server] Swastik Architects running at http://localhost:${PORT}`);
      console.log(`[server] Environment: ${process.env.NODE_ENV || 'development'}`);
    });
  } catch (err) {
    console.error('[server] Unable to start — database connection failed.');
    console.error(err.message);
    console.error('Hint: check DATABASE_URL in .env (Supabase pooler URI) or the Render environment variables.');
    process.exit(1);
  }
}

start();

module.exports = app;
