/**
 * tests/docs.test.js — Swagger & OpenAPI Documentation Integration Tests
 *
 * Tests:
 *   ✅ GET /api/docs — returns 200/301 HTML page serving Swagger UI
 *   ✅ GET /api/docs.json — returns valid OpenAPI 3.0 JSON specification
 */

'use strict';

process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const request = require('supertest');
const app     = require('../src/app');
const db      = require('../src/db');

afterAll(async () => {
  await db.end();
});

describe('Swagger & OpenAPI 3.0 Documentation Endpoints', () => {
  it('GET /api/docs.json should return 200 with valid OpenAPI 3.0 specification JSON', async () => {
    const res = await request(app).get('/api/docs.json');

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.openapi).toBe('3.0.0');
    expect(res.body.info.title).toBe('ShopFlow E-Commerce Platform API');
    expect(res.body.components.securitySchemes).toHaveProperty('bearerAuth');
    expect(res.body.components.schemas).toHaveProperty('Product');
    expect(res.body.components.schemas).toHaveProperty('Order');
    expect(res.body.components.schemas).toHaveProperty('Cart');
  });

  it('GET /api/docs/ should serve the interactive Swagger UI', async () => {
    const res = await request(app).get('/api/docs/');

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('ShopFlow API Documentation');
  });
});
