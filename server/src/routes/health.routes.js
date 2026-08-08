/**
 * health.routes.js — Health Check Endpoint
 *
 * Health check endpoints are important for:
 *  - Load balancers (AWS ALB, nginx) to know if this instance is alive
 *  - Container orchestrators (Kubernetes) liveness and readiness probes
 *  - Monitoring systems to detect outages
 *  - CI/CD pipelines to verify a deployment succeeded
 *
 * GET /api/health — basic liveness check (is the server responding?)
 * GET /api/health/detailed — checks all dependencies (DB, Redis)
 *
 * Checkpoint 1: Only the basic check is active. Detailed check is stubbed
 * and will be connected in later checkpoints once DB/Redis are set up.
 */

'use strict';

const express = require('express');
const router = express.Router();

const os = require('os');

// ──────────────────────────────────────────────
// GET /api/health
// Basic liveness check — just confirms server is running
// ──────────────────────────────────────────────

router.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'healthy',
      service: 'ShopFlow API',
      version: process.env.npm_package_version || '1.0.0',
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
      uptime: `${Math.floor(process.uptime())}s`,
    },
  });
});

// ──────────────────────────────────────────────
// GET /api/health/detailed
// Deep health check — verifies all dependencies
// Returns 200 if all healthy, 503 if any dependency is down
// ──────────────────────────────────────────────

router.get('/detailed', async (req, res) => {
  const startTime = Date.now();

  const health = {
    status: 'healthy',
    service: 'ShopFlow API',
    version: process.env.npm_package_version || '1.0.0',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    uptime: `${Math.floor(process.uptime())}s`,
    system: {
      platform: os.platform(),
      nodeVersion: process.version,
      memoryUsage: {
        heapUsed: `${Math.round(process.memoryUsage().heapUsed / 1024 / 1024)}MB`,
        heapTotal: `${Math.round(process.memoryUsage().heapTotal / 1024 / 1024)}MB`,
        rss: `${Math.round(process.memoryUsage().rss / 1024 / 1024)}MB`,
      },
      cpuCount: os.cpus().length,
    },
    dependencies: {
      // These will be implemented in Checkpoint 2 (PostgreSQL) and Checkpoint 10 (Redis)
      database: { status: 'not_configured', message: 'PostgreSQL — configured in Checkpoint 2' },
      redis: { status: 'not_configured', message: 'Redis — configured in Checkpoint 10' },
    },
    responseTimeMs: 0,
  };

  health.responseTimeMs = Date.now() - startTime;

  // Determine overall health status
  const allHealthy = Object.values(health.dependencies).every(
    (dep) => dep.status === 'healthy' || dep.status === 'not_configured'
  );

  const httpStatus = allHealthy ? 200 : 503;
  if (!allHealthy) health.status = 'degraded';

  res.status(httpStatus).json({ success: allHealthy, data: health });
});

module.exports = router;
