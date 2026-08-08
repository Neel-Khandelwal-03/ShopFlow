/**
 * db/index.js — PostgreSQL Connection Pool
 *
 * Uses pg.Pool to manage a pool of persistent connections to PostgreSQL.
 * The pool is created once when this module is first require()'d and
 * reused for the lifetime of the process.
 */

'use strict';

const { Pool } = require('pg');
const logger = require('../utils/logger');

// ──────────────────────────────────────────────
// Pool configuration
// ──────────────────────────────────────────────

const poolConfig = {
  host:     process.env.DB_HOST     || 'localhost',
  port:     parseInt(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME     || 'shopflow_db',
  user:     process.env.DB_USER     || 'shopflow_user',
  password: process.env.DB_PASSWORD || 'shopflow_password',

  // Connection pool settings
  max:              parseInt(process.env.DB_POOL_MAX) || 20,       // Max simultaneous connections
  idleTimeoutMillis: parseInt(process.env.DB_POOL_IDLE_TIMEOUT) || 30_000, // Release idle connections after 30s
  connectionTimeoutMillis: parseInt(process.env.DB_POOL_CONNECTION_TIMEOUT) || 2_000, // Error if no conn in 2s

  // SSL — enable in production
  ssl: process.env.NODE_ENV === 'production'
    ? { rejectUnauthorized: true }
    : false,
};

const pool = new Pool(poolConfig);

// ──────────────────────────────────────────────
// Pool-level event handlers
// ──────────────────────────────────────────────

/**
 * 'error' fires when an idle client in the pool encounters an unexpected error
 * (e.g. the PostgreSQL server restarts). Without this handler the process would crash.
 * The pool automatically removes the broken client and creates a new one.
 */
pool.on('error', (err) => {
  logger.error('Unexpected error on idle PostgreSQL client', {
    message: err.message,
    code: err.code,
  });
});

pool.on('connect', () => {
  logger.debug('New PostgreSQL client connected to pool');
});

pool.on('remove', () => {
  logger.debug('PostgreSQL client removed from pool');
});

// ──────────────────────────────────────────────
// Connection test
// ──────────────────────────────────────────────

/**
 * testConnection()
 * Called during server startup to verify the database is reachable.
 * Fails fast with a clear message if credentials or host are wrong.
 */
async function testConnection() {
  const client = await pool.connect();
  try {
    const result = await client.query('SELECT NOW() AS server_time, current_database() AS db_name');
    const { server_time, db_name } = result.rows[0];
    logger.info('PostgreSQL connection established', {
      database: db_name,
      serverTime: server_time,
      poolMax: poolConfig.max,
    });
    return true;
  } finally {
    client.release(); // ALWAYS release the client back to the pool
  }
}

// ──────────────────────────────────────────────
// Transaction helper
// ──────────────────────────────────────────────

/**
 * withTransaction(callback)
 *
 * Wraps a series of queries inside a BEGIN/COMMIT/ROLLBACK block.
 * The callback receives a `client` — use it for all queries in the transaction.
 *
 * Usage:
 *   const result = await withTransaction(async (client) => {
 *     await client.query('UPDATE inventory ...');
 *     await client.query('INSERT INTO orders ...');
 *     return orderId;
 *   });
 *
 * If the callback throws, the transaction is rolled back automatically.
 * The client is always released back to the pool.
 *
 * This is critical for order creation: inventory decrement + order insert
 * must be atomic. If anything fails, neither change persists.
 */
async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err; // Re-throw so the calling service can handle it
  } finally {
    client.release();
  }
}

// ──────────────────────────────────────────────
// Exports
// ──────────────────────────────────────────────

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params), // Shorthand for non-transactional queries
  withTransaction,
  testConnection,
  end: () => pool.end(), // For graceful shutdown
};
