/**
 * tests/inventory.test.js — Inventory API Integration Tests
 *
 * Tests:
 *   ✅ List all inventory (admin)
 *   ✅ Get inventory for specific product
 *   ✅ Low-stock alerts with custom threshold
 *   ✅ Adjust stock: add, remove, validation errors
 *   ✅ Concurrency simulation: sequential adjustments prove SELECT FOR UPDATE works
 *   ✅ Audit trail: adjustments recorded correctly
 *   ✅ RBAC: all routes blocked for regular users and anonymous
 */

'use strict';

process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const request = require('supertest');
const app     = require('../src/app');
const db      = require('../src/db');

// ──────────────────────────────────────────────
// Setup
// ──────────────────────────────────────────────

let adminToken;
let userToken;
let testProductId;
const TEST_PRODUCT_NAME = `Inv Test ${Date.now()}`;

beforeAll(async () => {
  // Login as admin
  const adminRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@shopflow.com', password: 'Password123!' });
  adminToken = adminRes.body.data.accessToken;

  // Login as regular user
  const userRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'alice@example.com', password: 'Password123!' });
  userToken = userRes.body.data.accessToken;

  // Create a test product to use for inventory operations
  const prodRes = await request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name:         TEST_PRODUCT_NAME,
      price:        19.99,
      category:     'Test',
      initialStock: 100,
    });

  testProductId = prodRes.body.data.product.id;
});

afterAll(async () => {
  // Clean up test product (cascades to inventory + adjustments)
  if (testProductId) {
    await db.query('DELETE FROM products WHERE id = $1', [testProductId]);
  }
  await db.end();
});

// ──────────────────────────────────────────────
// RBAC: all routes require ADMIN
// ──────────────────────────────────────────────

describe('RBAC — inventory routes require ADMIN', () => {
  it('should return 401 for anonymous access to inventory list', async () => {
    const res = await request(app).get('/api/inventory');
    expect(res.statusCode).toBe(401);
  });

  it('should return 403 for regular user accessing inventory list', async () => {
    const res = await request(app)
      .get('/api/inventory')
      .set('Authorization', `Bearer ${userToken}`);
    expect(res.statusCode).toBe(403);
  });

  it('should return 403 for regular user adjusting stock', async () => {
    const res = await request(app)
      .post(`/api/inventory/${testProductId}/adjust`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ delta: 10, reason: 'Hack attempt' });
    expect(res.statusCode).toBe(403);
  });
});

// ──────────────────────────────────────────────
// GET /api/inventory — list all
// ──────────────────────────────────────────────

describe('GET /api/inventory', () => {
  it('should return paginated inventory list for admin', async () => {
    const res = await request(app)
      .get('/api/inventory')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.inventory)).toBe(true);
    expect(res.body.data).toHaveProperty('pagination');

    const item = res.body.data.inventory[0];
    expect(item).toHaveProperty('productId');
    expect(item).toHaveProperty('quantity');
    expect(item).toHaveProperty('reservedQuantity');
    expect(item).toHaveProperty('availableQuantity');
    expect(item).toHaveProperty('inStock');
  });

  it('should default sort by available_quantity ASC (lowest stock first)', async () => {
    const res = await request(app)
      .get('/api/inventory')
      .set('Authorization', `Bearer ${adminToken}`);

    const quantities = res.body.data.inventory.map((i) => i.availableQuantity);
    for (let i = 1; i < quantities.length; i++) {
      expect(quantities[i]).toBeGreaterThanOrEqual(quantities[i - 1]);
    }
  });
});

// ──────────────────────────────────────────────
// GET /api/inventory/:productId
// ──────────────────────────────────────────────

describe('GET /api/inventory/:productId', () => {
  it('should return inventory for a specific product', async () => {
    const res = await request(app)
      .get(`/api/inventory/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.inventory.productId).toBe(testProductId);
    expect(res.body.data.inventory.quantity).toBe(100);
    expect(res.body.data.inventory.availableQuantity).toBe(100);
    expect(res.body.data.inventory.inStock).toBe(true);
  });

  it('should return 404 for non-existent product', async () => {
    const res = await request(app)
      .get('/api/inventory/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(404);
  });
});

// ──────────────────────────────────────────────
// GET /api/inventory/low-stock
// ──────────────────────────────────────────────

describe('GET /api/inventory/low-stock', () => {
  it('should return products at or below the default threshold (10)', async () => {
    const res = await request(app)
      .get('/api/inventory/low-stock')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toHaveProperty('threshold', 10);
    expect(res.body.data).toHaveProperty('count');
    expect(Array.isArray(res.body.data.alerts)).toBe(true);
    res.body.data.alerts.forEach((item) => {
      expect(item.availableQuantity).toBeLessThanOrEqual(10);
    });
  });

  it('should use a custom threshold', async () => {
    const res = await request(app)
      .get('/api/inventory/low-stock?threshold=200')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.threshold).toBe(200);
    // Our test product has 100 stock, so it should appear in the 200 threshold alerts
    const ids = res.body.data.alerts.map((a) => a.productId);
    expect(ids).toContain(testProductId);
  });
});

// ──────────────────────────────────────────────
// POST /api/inventory/:productId/adjust — Stock Adjustment
// ──────────────────────────────────────────────

describe('POST /api/inventory/:productId/adjust', () => {
  it('should add stock successfully', async () => {
    const res = await request(app)
      .post(`/api/inventory/${testProductId}/adjust`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ delta: 50, reason: 'Restock from supplier' });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.stockBefore).toBe(100);
    expect(res.body.data.stockAfter).toBe(150);
    expect(res.body.data.delta).toBe(50);
  });

  it('should remove stock successfully', async () => {
    const res = await request(app)
      .post(`/api/inventory/${testProductId}/adjust`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ delta: -30, reason: 'Damaged goods removed' });

    expect(res.statusCode).toBe(200);
    expect(res.body.data.stockBefore).toBe(150);
    expect(res.body.data.stockAfter).toBe(120);
  });

  it('should return 400 when removing more than available stock', async () => {
    const res = await request(app)
      .post(`/api/inventory/${testProductId}/adjust`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ delta: -999, reason: 'Too much removal' });

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
  });

  it('should return 400 for delta = 0', async () => {
    const res = await request(app)
      .post(`/api/inventory/${testProductId}/adjust`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ delta: 0, reason: 'Zero adjustment' });

    expect(res.statusCode).toBe(400);
  });

  it('should return 400 for missing reason', async () => {
    const res = await request(app)
      .post(`/api/inventory/${testProductId}/adjust`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ delta: 10 });

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for non-integer delta', async () => {
    const res = await request(app)
      .post(`/api/inventory/${testProductId}/adjust`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ delta: 1.5, reason: 'Fractional stock does not make sense' });

    expect(res.statusCode).toBe(400);
  });

  // ── Concurrency simulation ───────────────────────────────────────────────
  // True concurrent transactions require separate DB connections running in parallel.
  // We demonstrate the SELECT FOR UPDATE behavior by simulating the sequential result:
  // if two adjustments run, the second sees the result of the first.
  it('should correctly handle sequential adjustments (SELECT FOR UPDATE guarantee)', async () => {
    // Capture current stock
    const before = await request(app)
      .get(`/api/inventory/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    const currentStock = before.body.data.inventory.quantity;

    // Simulate two "concurrent" adjustments arriving slightly apart
    // Without SELECT FOR UPDATE, both could read the same starting value.
    // With SELECT FOR UPDATE, the second reads the committed result of the first.
    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/inventory/${testProductId}/adjust`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ delta: 10, reason: 'Concurrent adjustment 1' }),
      request(app)
        .post(`/api/inventory/${testProductId}/adjust`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ delta: 20, reason: 'Concurrent adjustment 2' }),
    ]);

    // Both should succeed
    expect(r1.statusCode).toBe(200);
    expect(r2.statusCode).toBe(200);

    // Final stock should be exactly currentStock + 10 + 20 = currentStock + 30
    // If there was a race condition without SELECT FOR UPDATE, we might get +10 or +20 only
    const after = await request(app)
      .get(`/api/inventory/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(after.body.data.inventory.quantity).toBe(currentStock + 30);
  });
});

// ──────────────────────────────────────────────
// GET /api/inventory/:productId/adjustments — Audit Trail
// ──────────────────────────────────────────────

describe('GET /api/inventory/:productId/adjustments', () => {
  it('should return the adjustment history for a product', async () => {
    const res = await request(app)
      .get(`/api/inventory/${testProductId}/adjustments`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.productId).toBe(testProductId);
    expect(Array.isArray(res.body.data.adjustments)).toBe(true);
    expect(res.body.data.adjustments.length).toBeGreaterThan(0);

    const adj = res.body.data.adjustments[0];
    expect(adj).toHaveProperty('delta');
    expect(adj).toHaveProperty('stockBefore');
    expect(adj).toHaveProperty('stockAfter');
    expect(adj).toHaveProperty('reason');
    expect(adj).toHaveProperty('adjustmentType');
    expect(adj).toHaveProperty('adjustedBy');
    expect(adj.adjustedBy).toHaveProperty('name');
  });

  it('should return adjustments in descending chronological order (newest first)', async () => {
    const res = await request(app)
      .get(`/api/inventory/${testProductId}/adjustments`)
      .set('Authorization', `Bearer ${adminToken}`);

    const dates = res.body.data.adjustments.map((a) => new Date(a.createdAt).getTime());
    for (let i = 1; i < dates.length; i++) {
      expect(dates[i]).toBeLessThanOrEqual(dates[i - 1]);
    }
  });

  it('should record stock_before and stock_after correctly', async () => {
    const res = await request(app)
      .get(`/api/inventory/${testProductId}/adjustments`)
      .set('Authorization', `Bearer ${adminToken}`);

    const adjustments = res.body.data.adjustments;
    // Verify that stock_before + delta = stock_after for each record
    adjustments.forEach((adj) => {
      expect(adj.stockBefore + adj.delta).toBe(adj.stockAfter);
    });
  });
});
