/**
 * db/index.js — PostgreSQL Connection Pool
 *
 * CHECKPOINT 2: This file will be fully implemented when we add the database.
 *
 * Engineering decision: We use a connection pool (pg.Pool) rather than
 * a single client (pg.Client). In a web server, many requests arrive
 * concurrently. With a pool, multiple requests can each borrow a connection,
 * run their query, and return the connection — without waiting for a single
 * connection to be free. Pool size (DB_POOL_MAX) should be tuned based on
 * expected concurrency and your DB server's capacity.
 *
 * Parameterized queries (pool.query('SELECT * FROM users WHERE id = $1', [id]))
 * prevent SQL injection because the driver separates the SQL structure from
 * the data values — the DB server never interprets user input as SQL code.
 */

'use strict';

// Placeholder — will be implemented in Checkpoint 2
// const { Pool } = require('pg');
// module.exports = pool;

module.exports = null; // Remove this in Checkpoint 2
