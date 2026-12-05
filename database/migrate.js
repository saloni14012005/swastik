'use strict';

/**
 * Idempotent database migration (PostgreSQL / Supabase).
 *
 * 1. Applies database/schema.sql — every statement is create-if-not-exists,
 *    so the script is safe to run repeatedly and NEVER drops a table or
 *    deletes a row.
 * 2. Verifies that every canonical table exists and reports row counts.
 *
 * There is no legacy MySQL upgrade path here: this deployment starts fresh
 * on Supabase (the MySQL schema was converted 1:1 in database/schema.sql).
 *
 *   npm run db:migrate
 */

const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { pool } = require('../config/database');

const EXPECTED_TABLES = [
  'appointments',
  'bookings',
  'contact_messages',
  'designs',
  'documents',
  'feedback',
  'notifications',
  'password_resets',
  'project_updates',
  'projects',
  'queries',
  'users'
];

async function main() {
  console.log('[migrate] starting…');

  /* 1. canonical schema ------------------------------------------------- */
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  // Multi-statement script: run it on the raw pool (no parameters -> the
  // simple query protocol allows several commands in one call).
  await pool.query(sql);
  console.log('[migrate] schema.sql applied (create-if-not-exists)');

  /* 2. verification ------------------------------------------------------ */
  const { rows } = await pool.query(
    "SELECT table_name FROM information_schema.tables " +
      "WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name"
  );
  const found = rows.map((r) => r.table_name);
  const missing = EXPECTED_TABLES.filter((t) => !found.includes(t));
  if (missing.length) throw new Error(`missing tables: ${missing.join(', ')}`);

  console.log(`[migrate] done — ${found.length} tables: ${found.join(', ')}`);

  const { rows: users } = await pool.query('SELECT COUNT(*)::int AS c FROM users');
  console.log(`[migrate] users rows preserved: ${users[0].c}`);

  await pool.end();
}

main().catch((err) => {
  console.error('[migrate] FAILED');
  console.error(err);
  process.exit(1);
});
