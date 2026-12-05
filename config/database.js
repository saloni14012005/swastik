'use strict';

/**
 * Central PostgreSQL connection pool (Supabase).
 *
 * The public API — `query`, `execute`, `get`, `ping`, `pool` — is identical
 * to the previous MySQL version, so controllers and services keep working
 * unchanged. Under the hood this module:
 *
 *   - connects with `pg` using DATABASE_URL (Supabase Session-pooler URI)
 *   - translates MySQL-style `?` placeholders to PostgreSQL $1..$n
 *   - translates `LIKE` / `NOT LIKE` into `ILIKE` / `NOT ILIKE` so searches
 *     stay case-insensitive (MySQL utf8mb4_unicode_ci behaviour)
 *   - converts backtick-quoted identifiers (`x`) to "double quotes"
 *   - appends `RETURNING id` to INSERTs so `execute()` keeps returning
 *     `{ insertId, affectedRows }` exactly like mysql2's OkPacket
 *   - parses DATE columns as 'YYYY-MM-DD' strings and BIGINT (COUNT(*),
 *     SUM(...)) as numbers, matching mysql2's result shapes
 *
 * All queries must stay parameterised (`?` placeholders) — never string
 * concatenation — which is what protects the application from SQL injection.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Pool, types } = require('pg');

/* ------------------------------------------------------------ result shapes */
// DATE -> 'YYYY-MM-DD' (mysql2 `dateStrings: true` behaviour).
types.setTypeParser(1082, (v) => v);
// BIGINT (COUNT(*), SUM(...)) -> number, as mysql2 returns it.
types.setTypeParser(20, (v) => Number(v));
// TIMESTAMP WITH TIME ZONE stays a JS Date: JSON serialises it to ISO-8601,
// which every view already renders correctly through `new Date(value)`.

/* ---------------------------------------------------------- SQL translation */
/**
 * Rewrite MySQL-flavoured SQL into PostgreSQL SQL:
 *   ?            -> $1, $2, ...   (only outside string literals)
 *   LIKE / NOT LIKE -> ILIKE / NOT ILIKE  (outside literals)
 *   `identifier` -> "identifier"
 * Comments and quoted strings are copied verbatim.
 */
function translate(sql) {
  let out = '';
  let idx = 0;
  let paramNo = 0;
  const len = sql.length;

  /** Consume a quoted region up to and including its closing quote. */
  function readQuoted(close) {
    const start = idx;
    idx += 1; // skip opening quote
    while (idx < len) {
      if (sql[idx] === close) {
        if (close === "'" && sql[idx + 1] === "'") {
          idx += 2; // escaped '' inside a string literal
          continue;
        }
        idx += 1;
        return sql.slice(start, idx);
      }
      idx += 1;
    }
    return sql.slice(start); // unterminated — pass through unchanged
  }

  while (idx < len) {
    const c = sql[idx];

    if (c === "'" || c === '"' || c === '`') {
      const chunk = readQuoted(c);
      out += c === '`' ? `"${chunk.slice(1, -1)}"` : chunk;
      continue;
    }

    if (c === '-' && sql[idx + 1] === '-') {
      const nl = sql.indexOf('\n', idx);
      const end = nl === -1 ? len : nl;
      out += sql.slice(idx, end);
      idx = end;
      continue;
    }

    if (c === '/' && sql[idx + 1] === '*') {
      const close = sql.indexOf('*/', idx + 2);
      const end = close === -1 ? len : close + 2;
      out += sql.slice(idx, end);
      idx = end;
      continue;
    }

    if (c === '?') {
      paramNo += 1;
      out += `$${paramNo}`;
      idx += 1;
      continue;
    }

    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(sql.slice(idx));
      const word = m[0];
      out += /^LIKE$/i.test(word) ? 'ILIKE' : word;
      idx += word.length;
      continue;
    }

    out += c;
    idx += 1;
  }

  return { text: out, params: paramNo };
}

const WRITE_RE = /^\s*(INSERT|UPDATE|DELETE)\b/i;

/**
 * Run one statement and return a mysql2-shaped result:
 *   SELECT / WITH / …  -> Array<row>
 *   INSERT             -> { insertId, affectedRows }
 *   UPDATE / DELETE    -> { affectedRows, insertId: 0 }
 */
async function run(sql, params = []) {
  const { text, params: expected } = translate(sql);

  if (expected !== params.length) {
    throw new Error(
      `SQL parameter mismatch: statement expects ${expected}, received ${params.length}\n  ${sql.trim()}`
    );
  }

  const isInsert = /^\s*INSERT\b/i.test(text) && !/\bRETURNING\b/i.test(text);
  const finalSql = isInsert ? `${text} RETURNING id` : text;

  // No parameters -> simple query protocol (also allows multi-statement
  // scripts such as database/schema.sql to run in one call).
  const res = expected > 0 ? await pool.query(finalSql, params) : await pool.query(finalSql);

  if (isInsert) {
    return { insertId: res.rows[0] ? res.rows[0].id : 0, affectedRows: res.rows.length };
  }
  if (WRITE_RE.test(text)) {
    return { affectedRows: res.rowCount, insertId: 0 };
  }
  return res.rows;
}

/* ---------------------------------------------------------------- pool setup */
function buildConnectionString() {
  const url = process.env.DATABASE_URL && process.env.DATABASE_URL.trim();
  if (url) return url;

  // Fallback: individual DB_* variables (a local PostgreSQL instance).
  const user = process.env.DB_USER || 'postgres';
  const pass = process.env.DB_PASSWORD || '';
  const host = process.env.DB_HOST || 'localhost';
  const port = process.env.DB_PORT || '5432';
  const name = process.env.DB_NAME || 'swastik_architects';
  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}:${port}/${name}`;
}

function buildSsl(connectionString) {
  const m = /[?&]sslmode=([^&]+)/i.exec(connectionString);
  if (m) {
    const mode = m[1].toLowerCase();
    if (mode === 'disable') return false;
    if (mode === 'require' || mode === 'prefer') return { rejectUnauthorized: false };
    return true; // verify-ca / verify-full
  }
  // Local PostgreSQL usually speaks plain TCP; everything else (Supabase)
  // requires TLS. Supabase's pooler is not in Node's bundled CA store, so
  // certificate verification is skipped by default (connection is still
  // encrypted). Set DB_SSL_REJECT_UNAUTHORIZED=true to enforce it.
  if (/@(localhost|127\.0\.0\.1|\[::1\])[:/]/i.test(connectionString)) return false;
  return process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true' ? true : { rejectUnauthorized: false };
}

const CONNECTION_STRING = buildConnectionString();

const pool = new Pool({
  connectionString: CONNECTION_STRING,
  ssl: buildSsl(CONNECTION_STRING),
  max: Number(process.env.DB_POOL_MAX) || 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000,
  application_name: 'swastik-architects'
});

// Idle-client errors (network blips) must never crash the process.
pool.on('error', (err) => console.error('[db] idle client error:', err.message));

/* ------------------------------------------------------------------- public */
/** Run a single parameterised SELECT/UPDATE query. */
async function query(sql, params = []) {
  return run(sql, params);
}

/** Run a query and return the affected-row count + insert id. */
async function execute(sql, params = []) {
  return run(sql, params);
}

/** Fetch exactly one row (or null). */
async function get(sql, params = []) {
  const rows = await run(sql, params);
  return rows.length ? rows[0] : null;
}

/** Lightweight health probe used by the startup log. */
async function ping() {
  await pool.query('SELECT 1');
  return true;
}

module.exports = { pool, query, execute, get, ping };
