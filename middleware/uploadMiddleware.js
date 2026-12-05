'use strict';

/**
 * Upload middleware — the server-side gate for every file that enters the
 * system (project images, designs, documents).
 *
 * Security rules applied here:
 *  - extension whitelist (executable/script extensions can never arrive)
 *  - MIME-type whitelist (double-checked against the extension)
 *  - size limit from .env
 *  - filename is generated (never trusted from the client)
 *  - files are stored outside the static web root (see fileService.js)
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// UPLOAD_DIR lets Render mount a persistent disk somewhere else
// (e.g. UPLOAD_DIR=/var/data/uploads — see render.yaml). Defaults to the
// classic ./uploads next to the project root.
const UPLOAD_ROOT = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(__dirname, '..', 'uploads');
const MAX_MB = Number(process.env.MAX_UPLOAD_SIZE_MB) || 10;

const ALLOWED = {
  image: {
    ext: ['.jpg', '.jpeg', '.png', '.webp', '.svg'],
    mime: ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']
  },
  document: {
    ext: ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.jpg', '.jpeg', '.png', '.webp'],
    mime: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/octet-stream' // some browsers/proxies strip office MIME types
    ]
  }
};

function makeStorage(subfolder) {
  return multer.diskStorage({
    destination(req, file, cb) {
      // Create the folder on demand — fresh checkouts (Render) don't
      // contain the empty uploads/ directories.
      const dir = path.join(UPLOAD_ROOT, subfolder);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename(req, file, cb) {
      // Never trust the original filename: random, generated name only.
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '');
      const unique = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
      cb(null, `${file.fieldname}-${unique}${ext}`);
    }
  });
}

function makeFilter(kind) {
  const rules = ALLOWED[kind];
  return (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!rules.ext.includes(ext)) {
      return cb(new Error(`File type "${ext || 'unknown'}" is not allowed.`));
    }
    if (file.mimetype && !rules.mime.includes(file.mimetype)) {
      return cb(new Error(`File type "${file.mimetype}" is not allowed.`));
    }
    return cb(null, true);
  };
}

const uploadDesign = multer({
  storage: makeStorage('designs'),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 },
  fileFilter: makeFilter('image')
});

const uploadDocument = multer({
  storage: makeStorage('documents'),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 },
  fileFilter: makeFilter('document')
});

const uploadProjectImage = multer({
  storage: makeStorage('projects'),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 },
  fileFilter: makeFilter('image')
});

/** Normalise multer errors into safe, user-facing messages. */
function handleUploadError(err, req, res, next) {
  if (!err) return next();
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? `File is too large. Maximum size is ${MAX_MB} MB.`
        : 'Unable to upload file. Please try again.';
    if (req.originalUrl.startsWith('/api/')) {
      return res.status(400).json({ success: false, message });
    }
    return res.status(400).send(message);
  }
  if (err.message && err.message.includes('not allowed')) {
    if (req.originalUrl.startsWith('/api/')) {
      return res.status(400).json({ success: false, message: err.message });
    }
    return res.status(400).send(err.message);
  }
  return next(err);
}

module.exports = {
  UPLOAD_ROOT,
  uploadDesign,
  uploadDocument,
  uploadProjectImage,
  handleUploadError
};
