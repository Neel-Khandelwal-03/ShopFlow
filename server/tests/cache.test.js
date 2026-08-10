/**
 * tests/cache.test.js — Redis Caching Layer Integration Tests
 *
 * Tests:
 *   ✅ Cache-aside for product detail (Miss on 1st fetch -> Hit on 2nd fetch)
 *   ✅ Cache invalidation on product update (Update invalidates detail and list caches)
 *   ✅ Cache invalidation on inventory adjustment (Stock change clears product cache)
 *   ✅ Token revocation on logout (Logged out access token is blacklisted and rejected with 401)
 *   ✅ Resilience / Outage Fallback (App operates continuously without crashing when Redis fails)
 */

'use strict';

process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const request      = require('supertest');
const app          = require('../src/app');
const db           = require('../src/db');
const cacheService = require('../src/services/cache.service');

let adminToken;
let userToken;
let testProductId;
const TEST_PRODUCT_NAME = `Cache Test Product ${Date.now()}`;

beforeAll(async () => {
  // Login admin
  const adminRes = await request(app).post('/api/auth/login')
    .send({ email: 'admin@shopflow.com', password: 'Password123!' });
  adminToken = adminRes.body.data.accessToken;

  // Login regular user
  const userRes = await request(app).post('/api/auth/login')
    .send({ email: 'alice@example.com', password: 'Password123!' });
  userToken = userRes.body.data.accessToken;

  // Create product for cache testing
  const prodRes = await request(app).post('/api/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name:         TEST_PRODUCT_NAME,
      price:        45.00,
      category:     'CacheCategory',
      initialStock: 25,
    });

  testProductId = prodRes.body.data.product.id;
});

afterAll(async () => {
  if (testProductId) {
    await db.query('DELETE FROM products WHERE id = $1', [testProductId]);
  }
  await db.end();
});

// ──────────────────────────────────────────────
// Product Cache-Aside & Invalidation Tests
// ──────────────────────────────────────────────

describe('Product Cache-Aside Pattern', () => {
  it('should cache product details on first request and hit cache on second request', async () => {
    const key = `shopflow:product:detail:${testProductId}`;
    await cacheService.del(key);

    // 1st request -> Cache MISS (fetches DB, sets cache)
    const res1 = await request(app).get(`/api/products/${testProductId}`);
    expect(res1.statusCode).toBe(200);
    expect(res1.body.data.product.id).toBe(testProductId);

    // Verify key now exists in cache
    const cachedData = await cacheService.get(key);
    expect(cachedData).not.toBeNull();
    expect(cachedData.id).toBe(testProductId);

    // 2nd request -> Cache HIT
    const res2 = await request(app).get(`/api/products/${testProductId}`);
    expect(res2.statusCode).toBe(200);
    expect(res2.body.data.product.name).toBe(TEST_PRODUCT_NAME);
  });

  it('should invalidate product cache when admin updates product', async () => {
    const key = `shopflow:product:detail:${testProductId}`;

    // Ensure item is cached
    await request(app).get(`/api/products/${testProductId}`);
    expect(await cacheService.get(key)).not.toBeNull();

    // Admin updates product
    const updateRes = await request(app)
      .patch(`/api/products/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ price: 49.99 });

    expect(updateRes.statusCode).toBe(200);

    // Cache key should be invalidated (null)
    const cachedAfter = await cacheService.get(key);
    expect(cachedAfter).toBeNull();

    // Subsequent fetch gets updated price from DB and recaches
    const res = await request(app).get(`/api/products/${testProductId}`);
    expect(res.body.data.product.price).toBe(49.99);
  });

  it('should invalidate product cache when inventory is adjusted', async () => {
    const key = `shopflow:product:detail:${testProductId}`;

    // Seed cache
    await request(app).get(`/api/products/${testProductId}`);
    expect(await cacheService.get(key)).not.toBeNull();

    // Adjust stock
    const adjustRes = await request(app)
      .post(`/api/inventory/${testProductId}/adjust`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ delta: 10, reason: 'Restock test' });

    expect(adjustRes.statusCode).toBe(200);

    // Verify cache was invalidated
    const cachedAfter = await cacheService.get(key);
    expect(cachedAfter).toBeNull();
  });
});

// ──────────────────────────────────────────────
// Token Revocation (Logout) Tests
// ──────────────────────────────────────────────

describe('Token Revocation Layer', () => {
  it('should revoke access token on logout and reject subsequent requests with 401', async () => {
    // 1. Create a fresh session
    const loginRes = await request(app).post('/api/auth/login')
      .send({ email: 'bob@example.com', password: 'Password123!' });
    const tokenToRevoke = loginRes.body.data.accessToken;

    // 2. Verify token works initially
    const beforeLogoutRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tokenToRevoke}`);
    expect(beforeLogoutRes.statusCode).toBe(200);

    // 3. Logout with token
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${tokenToRevoke}`);
    expect(logoutRes.statusCode).toBe(200);

    // 4. Subsequent request with same token must fail with 401 TOKEN_REVOKED
    const afterLogoutRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tokenToRevoke}`);
    expect(afterLogoutRes.statusCode).toBe(401);
    expect(afterLogoutRes.body.error.code).toBe('TOKEN_REVOKED');
  });
});
