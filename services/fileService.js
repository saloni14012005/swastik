'use strict';

/**
 * File service — resolves stored files for download and guarantees the
 * resolved path stays inside `uploads/` (no path traversal, no matter what
 * value is currently stored in the database).
 */

const fs = require('fs');
const path = require('path');
const { UPLOAD_ROOT } = require('../middleware/uploadMiddleware');

const { ApiError } = require('../middleware/errorMiddleware');

/**
 * Convert a stored value (`/uploads/documents/x.pdf`, `uploads/documents/x.pdf`
 * or an absolute path) into a verified absolute path inside uploads/.
 */
function resolveStoredFile(storedPath) {
  if (!storedPath) throw new ApiError(404, 'The requested file could not be found.');

  const normalised = String(storedPath).replace(/\\/g, '/');
  const withoutLeading = normalised.replace(/^\/+/, '');
  const absolute = path.resolve(UPLOAD_ROOT, '..', withoutLeading);

  const rootWithSep = path.resolve(UPLOAD_ROOT) + path.sep;
  if (!(absolute + path.sep).startsWith(rootWithSep) && absolute !== path.resolve(UPLOAD_ROOT)) {
    throw new ApiError(404, 'The requested file could not be found.');
  }
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
    throw new ApiError(404, 'The requested file is currently unavailable.');
  }
  return absolute;
}

/** Human readable size used when recording uploads. */
function formatSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = Number(bytes);
  let i = 0;
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i += 1;
  }
  return `${size.toFixed(size < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

/** Best-effort MIME type for a stored file (used when streaming downloads). */
function mimeTypeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return (
    {
      '.pdf': 'application/pdf',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
      '.doc': 'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xls': 'application/vnd.ms-excel',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    }[ext] || 'application/octet-stream'
  );
}

/** Delete a previously stored file, ignoring "already gone" errors. */
function removeStoredFile(storedPath) {
  if (!storedPath) return;
  try {
    const abs = resolveStoredFile(storedPath);
    fs.unlinkSync(abs);
  } catch (err) {
    // Missing files are fine; anything else is logged but never thrown.
    console.warn(`[fileService] could not remove ${storedPath}: ${err.message}`);
  }
}

module.exports = { resolveStoredFile, formatSize, mimeTypeFor, removeStoredFile };
