/**
 * db/migrate.js — Migration Runner
 *
 * Reads all .sql files from src/db/migrations/ in lexicographic order
 * and applies any that have not yet been recorded in the schema_migrations table.
 *
 * How idempotency works:
 *   - The first thing we do is CREATE TABLE IF NOT EXISTS schema_migrations.
 *   - Before running each migration file, we check if its filename already
 *     exists in schema_migrations. If yes, we skip it.
 *   - After successfully running a migration, we INSERT its filename.
 *   - This means running the script multiple times is safe — already-run
 *     migrations are skipped.
 *
 * Each migration runs inside its own transaction. If migration N fails,
 * it is rolled back cleanly and migrations N+1, N+2, ... are not attempted.
 * The schema stays consistent.
 *
 * Usage:
 *   node src/db/migrate.js
 */

'use strict';

require('dotenv').config();

const fs   = require('fs');
const path = require('path');
const { Pool } = require('pg');

// ──────────────────────────────────────────────
// Standalone pool for the migration script
// ──────────────────────────────────────────────
// We don't reuse the app's pool here because migrate.js runs as a
// standalone script (not inside the web server process).

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     parseInt(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME     || 'shopflow_db',
  user:     process.env.DB_USER     || 'shopflow_user',
  password: process.env.DB_PASSWORD || 'shopflow_password',
});

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

// ──────────────────────────────────────────────
// Migration runner
// ──────────────────────────────────────────────

async function migrate() {
  const client = await pool.connect();

  try {
    console.log('🔄 Starting database migrations...');
    console.log(`   Connected to: ${process.env.DB_NAME}@${process.env.DB_HOST}`);

    // Step 1: Ensure the tracking table exists
    // This table remembers which migrations have already been applied.
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id         SERIAL      PRIMARY KEY,
        filename   VARCHAR(255) NOT NULL UNIQUE,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // Step 2: Read all .sql files sorted lexicographically
    // Lexicographic order = alphabetical = 001_ before 002_ before 003_
    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    if (files.length === 0) {
      console.log('   No migration files found.');
      return;
    }

    // Step 3: Fetch already-applied migration filenames
    const { rows: applied } = await client.query(
      'SELECT filename FROM schema_migrations ORDER BY applied_at'
    );
    const appliedSet = new Set(applied.map((r) => r.filename));

    // Step 4: Apply pending migrations in order
    let appliedCount = 0;
    let skippedCount = 0;

    for (const filename of files) {
      if (appliedSet.has(filename)) {
        console.log(`   ⏭  Skipping  ${filename} (already applied)`);
        skippedCount++;
        continue;
      }

      const filePath = path.join(MIGRATIONS_DIR, filename);
      const sql = fs.readFileSync(filePath, 'utf8');

      try {
        // Run each migration in a transaction so failures are atomic
        await client.query('BEGIN');
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (filename) VALUES ($1)',
          [filename]
        );
        await client.query('COMMIT');
        console.log(`   ✅ Applied   ${filename}`);
        appliedCount++;
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`   ❌ Failed    ${filename}`);
        console.error(`      Error: ${err.message}`);
        throw err; // Stop all further migrations
      }
    }

    console.log('');
    console.log(`✅ Migrations complete.`);
    console.log(`   Applied: ${appliedCount} | Skipped: ${skippedCount} | Total: ${files.length}`);

  } finally {
    client.release();
    await pool.end();
  }
}

// ──────────────────────────────────────────────
// Entry point
// ──────────────────────────────────────────────

migrate().catch((err) => {
  console.error('\n❌ Migration failed:', err.message);
  process.exit(1);
});
