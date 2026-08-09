/**
 * health.test.js — Health Check Integration Test
 *
 * Uses Supertest to make HTTP requests to the Express app WITHOUT binding
 * to a real port. This pattern works for all routes that don't need the DB.
 *
 * The health test doesn't need a real PostgreSQL instance because:
 *  - GET /api/health is a synchronous, no-DB endpoint
 *  - GET /api/health/detailed falls back gracefully when DB isn't available
 *  - We test structure/format, not DB connectivity (that's a separate concern)
 *
 * For tests that DO need the DB (Checkpoints 3–7), we'll use a test DB
 * configured via environment variables (NODE_ENV=test).
 */

'use strict';

process.env.NODE_ENV = 'test'; // Suppress Morgan logs during tests

// Load .env so process.env is populated (even if DB is not running)
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const request = require('supertest');

// Import app directly (not server.js) — avoids DB connection attempt
// app.js does NOT call db.testConnection(); server.js does.
// This is THE reason we separate app.js from server.js.
const app = require('../src/app');

// Close the pg pool after all tests so Jest exits cleanly.
// The health route lazily requires the db module, which keeps the
// pool's idle connection timer alive. Without this, Jest hangs for ~30s.
afterAll(async () => {
  try {
    const db = require('../src/db');
    await db.end();
  } catch (_) {
    // Pool may not have been initialized if DB was unavailable — that's fine
  }
});

describe('GET /api/health', () => {
  it('should return 200 with healthy status', async () => {
    const response = await request(app).get('/api/health');

    expect(response.statusCode).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe('healthy');
    expect(response.body.data.service).toBe('ShopFlow API');
    expect(response.body.data).toHaveProperty('timestamp');
    expect(response.body.data).toHaveProperty('uptime');
    expect(response.body.data).toHaveProperty('environment');
  });

  it('should return the correct content-type', async () => {
    const response = await request(app).get('/api/health');

    expect(response.headers['content-type']).toMatch(/application\/json/);
  });
});

describe('GET /api/health/detailed', () => {
  it('should return dependency statuses (DB may be not_configured in CI)', async () => {
    const response = await request(app).get('/api/health/detailed');

    // Either 200 (DB up) or 503 (DB down) — both are valid in test environment.
    // What we test is the response SHAPE, not whether DB is actually running.
    expect([200, 503]).toContain(response.statusCode);
    expect(response.body).toHaveProperty('data');
    expect(response.body.data).toHaveProperty('dependencies');
    expect(response.body.data.dependencies).toHaveProperty('database');
    expect(response.body.data.dependencies).toHaveProperty('redis');
    expect(response.body.data).toHaveProperty('responseTimeMs');
    expect(typeof response.body.data.responseTimeMs).toBe('number');

    // Database dependency must have a valid status value
    const validStatuses = ['healthy', 'unhealthy', 'not_configured'];
    expect(validStatuses).toContain(response.body.data.dependencies.database.status);
  });

  it('should include system information', async () => {
    const response = await request(app).get('/api/health/detailed');

    expect(response.body.data).toHaveProperty('system');
    expect(response.body.data.system).toHaveProperty('nodeVersion');
    expect(response.body.data.system).toHaveProperty('memoryUsage');
    expect(response.body.data.system).toHaveProperty('cpuCount');
  });
});

describe('GET /api/nonexistent', () => {
  it('should return 404 for unknown routes', async () => {
    const response = await request(app).get('/api/this-route-does-not-exist');

    expect(response.statusCode).toBe(404);
    expect(response.body.success).toBe(false);
    expect(response.body.error).toHaveProperty('code', 'ROUTE_NOT_FOUND');
    expect(response.body.error).toHaveProperty('message');
  });
});
