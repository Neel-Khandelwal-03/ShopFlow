/**
 * server.js — HTTP Server Entry Point
 *
 * Responsibilities:
 *  1. Load environment variables FIRST (before any other module that reads process.env)
 *  2. Import the configured Express app
 *  3. Connect to external services (DB, Redis) — future checkpoints
 *  4. Start listening on the configured port
 *  5. Handle graceful shutdown signals
 *
 * Engineering decision: Graceful shutdown (SIGTERM/SIGINT handling) is critical in
 * production. It allows in-flight requests to finish before the process exits,
 * preventing data loss. Container orchestrators (Kubernetes, ECS) send SIGTERM
 * before killing a container.
 */

'use strict';

// IMPORTANT: dotenv must be loaded before any other imports that read process.env
require('dotenv').config();

const app = require('./app');
const logger = require('./utils/logger');

const PORT = process.env.PORT || 5000;
const NODE_ENV = process.env.NODE_ENV || 'development';

// ──────────────────────────────────────────────
// Start HTTP server
// ──────────────────────────────────────────────

const server = app.listen(PORT, () => {
  logger.info(`🚀 ShopFlow API server started`, {
    port: PORT,
    environment: NODE_ENV,
    pid: process.pid,
  });
  logger.info(`📋 Health check: http://localhost:${PORT}/api/health`);
});

// ──────────────────────────────────────────────
// Graceful shutdown
// ──────────────────────────────────────────────

/**
 * Graceful shutdown handler.
 * Called on SIGTERM (container stop) or SIGINT (Ctrl+C).
 * 
 * What it does:
 *  - Stops accepting new connections
 *  - Waits for active connections to close
 *  - Closes DB pool and Redis connection (added in later checkpoints)
 *  - Exits with code 0 (success) or 1 (error)
 */
const gracefulShutdown = (signal) => {
  logger.info(`Received ${signal}. Shutting down gracefully...`);

  server.close(async () => {
    logger.info('HTTP server closed. No longer accepting connections.');

    // Future checkpoints will add:
    // await pool.end();      // Close PostgreSQL connection pool
    // await redisClient.quit(); // Close Redis connection

    logger.info('All connections closed. Process exiting.');
    process.exit(0);
  });

  // Force exit if graceful shutdown takes too long (10 seconds)
  setTimeout(() => {
    logger.error('Graceful shutdown timed out. Forcing exit.');
    process.exit(1);
  }, 10_000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// ──────────────────────────────────────────────
// Unhandled promise/exception safety net
// ──────────────────────────────────────────────

/**
 * These handlers catch bugs that slipped through: unhandled promise rejections
 * or synchronous exceptions that propagate to the top level.
 * In production, after logging, we exit and let the process manager restart us.
 * A crashed but still-running Node process can be in an unpredictable state.
 */
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Promise Rejection', { reason, promise });
  // In production, exit so a process manager can restart cleanly
  if (NODE_ENV === 'production') {
    gracefulShutdown('unhandledRejection');
  }
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception - process will exit', { error: error.message, stack: error.stack });
  gracefulShutdown('uncaughtException');
});

module.exports = server; // exported for testing if needed
