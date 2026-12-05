'use strict';

/**
 * Local PostgreSQL for development/testing — no Supabase account needed.
 *
 * Starts a real PostgreSQL server (PGlite, compiled to WASM) on a TCP port
 * so the app, migrations and tests can run against it exactly as they would
 * against Supabase. The data lives in memory: it resets on restart.
 *
 *   npm run db:local        # terminal 1 — keeps running
 *   DATABASE_URL=postgresql://postgres@127.0.0.1:5433/postgres \
 *     npm run db:migrate    # terminal 2
 *
 * Not used in production: Render connects to Supabase via DATABASE_URL.
 */

const { PGlite } = require('@electric-sql/pglite');
const { PGLiteSocketServer } = require('@electric-sql/pglite-socket');

async function main() {
  const port = Number(process.env.LOCAL_PG_PORT) || 5433;
  const db = await PGlite.create();
  // PGlite is single-connection internally; the server multiplexes clients
  // and serialises queries through its queue. The app's pg pool opens up to
  // 10 connections, so allow more than the default of 1.
  const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 20 });
  await server.start();

  console.log(`[local-pg] PostgreSQL (PGlite) listening on 127.0.0.1:${port}`);
  console.log(`[local-pg] export DATABASE_URL=postgresql://postgres@127.0.0.1:${port}/postgres`);
  console.log('[local-pg] in-memory: data is discarded when this process stops');

  const shutdown = async () => {
    try {
      await server.stop();
      await db.close();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[local-pg] FAILED');
  console.error(err);
  process.exit(1);
});
