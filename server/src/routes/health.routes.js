/**
 * health.routes.js — Health Check Endpoint
 *
 * Health check endpoints are important for:
 *  - Load balancers (AWS ALB, nginx) to know if this instance is alive
 *  - Container orchestrators (Kubernetes) liveness and readiness probes
 *  - Monitoring systems to detect outages
 *  - CI/CD pipelines to verify a deployment succeeded
 *
 * GET /api/health          — basic liveness check (is the server responding?)
 * GET /api/health/detailed — checks all dependencies (DB, Redis)
 *
 * Checkpoint 2: DB check is now live. Redis check added in Checkpoint 10.
 */

'use strict';

const express = require('express');
const router = express.Router();
const os = require('os');

// DB module is required lazily — routes file loads before the pool is
// created at server startup, but query() calls happen at request time (after pool is ready).
let db;
try {
  db = require('../db');
} catch (_) {
  db = null;
}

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

  // ── Database ping ──────────────────────────────────────────────
  let dbStatus;
  if (db) {
    try {
      const dbStart = Date.now();
      await db.query('SELECT 1');
      dbStatus = { status: 'healthy', responseTimeMs: Date.now() - dbStart };
    } catch (err) {
      dbStatus = { status: 'unhealthy', message: err.message };
    }
  } else {
    dbStatus = { status: 'not_configured', message: 'DB module not loaded' };
  }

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
      database: dbStatus,
      redis: { status: 'not_configured', message: 'Redis — configured in Checkpoint 10' },
    },
    responseTimeMs: 0,
  };

  health.responseTimeMs = Date.now() - startTime;

  // Overall health: degraded only if something is *unhealthy* (not just not_configured)
  const allHealthy = Object.values(health.dependencies).every(
    (dep) => dep.status === 'healthy' || dep.status === 'not_configured'
  );

  const httpStatus = allHealthy ? 200 : 503;
  if (!allHealthy) health.status = 'degraded';

  res.status(httpStatus).json({ success: allHealthy, data: health });
});

module.exports = router;
