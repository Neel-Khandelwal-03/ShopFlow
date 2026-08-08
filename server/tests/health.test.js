/**
 * health.test.js — Health Check Integration Test
 *
 * This is our first test. It demonstrates:
 *  1. How we use Supertest to make HTTP requests to our Express app
 *     WITHOUT starting a real server (no actual port binding needed)
 *  2. The pattern we'll use for all integration tests going forward
 *
 * Why this test matters:
 *  - Validates the entire middleware stack runs without crashing
 *  - Confirms our response format is consistent
 *  - Serves as a smoke test that the app boots correctly
 */

'use strict';

// Load env variables before importing app (same order as server.js)
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const request = require('supertest');
const app = require('../src/app');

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
  it('should return 200 with dependency statuses', async () => {
    const response = await request(app).get('/api/health/detailed');

    expect(response.statusCode).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toHaveProperty('dependencies');
    expect(response.body.data.dependencies).toHaveProperty('database');
    expect(response.body.data.dependencies).toHaveProperty('redis');
    expect(response.body.data).toHaveProperty('responseTimeMs');
    expect(typeof response.body.data.responseTimeMs).toBe('number');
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
