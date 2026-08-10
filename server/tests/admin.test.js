/**
 * tests/admin.test.js — Admin Dashboard API Integration Tests
 *
 * Tests:
 *   ✅ GET /api/admin/dashboard/stats — Executive stats breakdown
 *   ✅ GET /api/admin/analytics/top-products — Top selling products analytics
 *   ✅ GET /api/admin/analytics/category-sales — Category sales aggregation
 *   ✅ GET /api/admin/system/health — System & database connection pool health
 *   ✅ GET /api/admin/users — Paginated user listing with spending metrics
 *   ✅ GET /api/admin/users/:id — Specific user profile and order history
 *   ✅ RBAC Enforcement — 401 for unauthenticated, 403 for regular users
 */

'use strict';

process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const request = require('supertest');
const app     = require('../src/app');
const db      = require('../src/db');

let adminToken;
let userToken;
let aliceUserId;

beforeAll(async () => {
  // Login admin
  const adminRes = await request(app).post('/api/auth/login')
    .send({ email: 'admin@shopflow.com', password: 'Password123!' });
  adminToken = adminRes.body.data.accessToken;

  // Login regular user (alice)
  const userRes = await request(app).post('/api/auth/login')
    .send({ email: 'alice@example.com', password: 'Password123!' });
  userToken   = userRes.body.data.accessToken;
  aliceUserId = userRes.body.data.user.id;
});

afterAll(async () => {
  await db.end();
});

// ──────────────────────────────────────────────
// RBAC Guards
// ──────────────────────────────────────────────

describe('RBAC Protection — Admin Endpoints', () => {
  it('should return 401 for unauthenticated access', async () => {
    const res = await request(app).get('/api/admin/dashboard/stats');
    expect(res.statusCode).toBe(401);
  });

  it('should return 403 for non-admin user access', async () => {
    const res = await request(app)
      .get('/api/admin/dashboard/stats')
      .set('Authorization', `Bearer ${userToken}`);
    expect(res.statusCode).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});

// ──────────────────────────────────────────────
// GET /api/admin/dashboard/stats
// ──────────────────────────────────────────────

describe('GET /api/admin/dashboard/stats', () => {
  it('should return executive stats for admin', async () => {
    const res = await request(app)
      .get('/api/admin/dashboard/stats')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('revenue');
    expect(res.body.data).toHaveProperty('orders');
    expect(res.body.data).toHaveProperty('inventory');
    expect(res.body.data).toHaveProperty('users');
    expect(Array.isArray(res.body.data.recentOrders)).toBe(true);

    expect(res.body.data.orders).toHaveProperty('total');
    expect(res.body.data.orders).toHaveProperty('pending');
    expect(res.body.data.inventory).toHaveProperty('totalProducts');
    expect(res.body.data.users).toHaveProperty('total');
  });

  it('should respect custom lowStockThreshold parameter', async () => {
    const res = await request(app)
      .get('/api/admin/dashboard/stats?lowStockThreshold=50')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.inventory.lowStockThreshold).toBe(50);
  });
});

// ──────────────────────────────────────────────
// GET /api/admin/analytics/top-products
// ──────────────────────────────────────────────

describe('GET /api/admin/analytics/top-products', () => {
  it('should return top products analytics', async () => {
    const res = await request(app)
      .get('/api/admin/analytics/top-products?limit=3')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.limit).toBe(3);
    expect(Array.isArray(res.body.data.products)).toBe(true);
  });
});

// ──────────────────────────────────────────────
// GET /api/admin/analytics/category-sales
// ──────────────────────────────────────────────

describe('GET /api/admin/analytics/category-sales', () => {
  it('should return category sales aggregation', async () => {
    const res = await request(app)
      .get('/api/admin/analytics/category-sales')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.categories)).toBe(true);
    if (res.body.data.categories.length > 0) {
      const cat = res.body.data.categories[0];
      expect(cat).toHaveProperty('category');
      expect(cat).toHaveProperty('productCount');
      expect(cat).toHaveProperty('itemsSold');
      expect(cat).toHaveProperty('totalRevenue');
    }
  });
});

// ──────────────────────────────────────────────
// GET /api/admin/system/health
// ──────────────────────────────────────────────

describe('GET /api/admin/system/health', () => {
  it('should return database pool metrics and system status', async () => {
    const res = await request(app)
      .get('/api/admin/system/health')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.status).toBe('HEALTHY');
    expect(res.body.data.database.connected).toBe(true);
    expect(res.body.data.database.pool).toHaveProperty('totalCount');
    expect(res.body.data.systemMemory).toHaveProperty('rssMb');
    expect(res.body.data.auditTrail).toHaveProperty('totalInventoryAdjustments');
  });
});

// ──────────────────────────────────────────────
// User Management Endpoints
// ──────────────────────────────────────────────

describe('GET /api/admin/users', () => {
  it('should return paginated users list with order spend summaries', async () => {
    const res = await request(app)
      .get('/api/admin/users?page=1&limit=10')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body.data.users)).toBe(true);
    expect(res.body.data.users.length).toBeGreaterThan(0);

    const user = res.body.data.users[0];
    expect(user).toHaveProperty('id');
    expect(user).toHaveProperty('email');
    expect(user).toHaveProperty('orderCount');
    expect(user).toHaveProperty('totalSpent');
  });

  it('should filter users by search query', async () => {
    const res = await request(app)
      .get('/api/admin/users?search=alice')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.users.length).toBeGreaterThan(0);
    expect(res.body.data.users[0].email).toContain('alice');
  });
});

describe('GET /api/admin/users/:id', () => {
  it('should return detailed profile and order history for a valid user', async () => {
    const res = await request(app)
      .get(`/api/admin/users/${aliceUserId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.user.id).toBe(aliceUserId);
    expect(Array.isArray(res.body.data.recentOrders)).toBe(true);
  });

  it('should return 404 for non-existent user ID', async () => {
    const res = await request(app)
      .get('/api/admin/users/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(404);
    expect(res.body.error.code).toBe('USER_NOT_FOUND');
  });
});
