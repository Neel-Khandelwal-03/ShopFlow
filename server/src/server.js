/**
 * server.js — HTTP Server Entry Point
 *
 * Responsibilities:
 *  1. Load environment variables FIRST (before any other module that reads process.env)
 *  2. Import the configured Express app
 *  3. Connect to PostgreSQL and verify connectivity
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
const db = require('./db');

const PORT = process.env.PORT || 5000;
const NODE_ENV = process.env.NODE_ENV || 'development';

// ──────────────────────────────────────────────
// Start HTTP server (after verifying DB)
// ──────────────────────────────────────────────

async function startServer() {
  // Test PostgreSQL connection before accepting traffic.
  // Fail fast: if the DB is unreachable, there is no point starting.
  try {
    await db.testConnection();
  } catch (err) {
    logger.error('Failed to connect to PostgreSQL. Exiting.', {
      message: err.message,
      hint: 'Is PostgreSQL running? Check DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD in .env',
    });
    process.exit(1);
  }

  const server = app.listen(PORT, () => {
    logger.info(`🚀 ShopFlow API server started`, {
      port: PORT,
      environment: NODE_ENV,
      pid: process.pid,
    });
    logger.info(`📋 Health check: http://localhost:${PORT}/api/health`);
  });

  return server;
}

const serverPromise = startServer();

// Export for tests — tests will await this promise
let server;
serverPromise.then((s) => { server = s; });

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
 *  - Closes DB pool and Redis connection
 *  - Exits with code 0 (success) or 1 (error)
 */
const gracefulShutdown = (signal) => {
  logger.info(`Received ${signal}. Shutting down gracefully...`);

  serverPromise.then((httpServer) => {
    httpServer.close(async () => {
      logger.info('HTTP server closed. No longer accepting connections.');

      try {
        await db.end(); // Close PostgreSQL connection pool
        logger.info('PostgreSQL pool closed.');
      } catch (err) {
        logger.error('Error closing PostgreSQL pool', { message: err.message });
      }

      // Checkpoint 10: await redisClient.quit();

      logger.info('All connections closed. Process exiting.');
      process.exit(0);
    });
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

module.exports = serverPromise; // exported for testing if needed
