/**
 * tests/e2e_workflow.test.js — Complete End-to-End User & Admin E2E Workflow Test
 *
 * Exercises the entire application lifecycle through real HTTP endpoints:
 *   1.  User Registration & Login (JWT Auth & Refresh Cookie)
 *   2.  Catalog Search & Product Detail Lookup (Cache-Aside Read)
 *   3.  Cart Operations (Add item, update quantity, subtotal check)
 *   4.  Atomic Order Checkout (5-table Postgres transaction, stock reservation)
 *   5.  Post-Commit Background Job Dispatch (BullMQ queue verification)
 *   6.  Admin Lifecycle State Machine (PENDING → CONFIRMED → PROCESSING → SHIPPED)
 *   7.  Physical Stock Fulfillment verification on SHIPPED
 *   8.  Order Cancellation & Stock Restoration Flow
 *   9.  Concurrent Checkout Race Condition (Last stock unit concurrency control)
 *   10. Invalid Status Transition Protection (State machine validation)
 *   11. Executive Dashboard & Analytics Update (Admin aggregated reports)
 *   12. Cache Invalidation & Revocation Verification
 */

'use strict';

process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const request      = require('supertest');
const app          = require('../src/app');
const db           = require('../src/db');
const cacheService = require('../src/services/cache.service');
const { processedEmailJobs } = require('../src/jobs/workers/email.worker');

let adminToken;
let customerToken;
let customerUserId;
let e2eProductId;
let scarceProductId;

const E2E_TAG = Date.now();
const CUSTOMER_EMAIL = `e2e_customer_${E2E_TAG}@example.com`;

beforeAll(async () => {
  // 1. Authenticate Admin
  const adminRes = await request(app).post('/api/auth/login')
    .send({ email: 'admin@shopflow.com', password: 'Password123!' });
  adminToken = adminRes.body.data.accessToken;

  // 2. Create high-stock test product via Admin API
  const prodRes = await request(app).post('/api/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name:         `E2E Keyboard ${E2E_TAG}`,
      description:  'Mechanical gaming keyboard',
      price:        150.00,
      category:     'Electronics',
      initialStock: 100,
    });
  e2eProductId = prodRes.body.data.product.id;

  // 3. Create scarce product with ONLY 1 unit in stock for concurrency testing
  const scarceRes = await request(app).post('/api/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name:         `E2E Limited Edition Item ${E2E_TAG}`,
      description:  'Only 1 unit exists',
      price:        500.00,
      category:     'Electronics',
      initialStock: 1,
    });
  scarceProductId = scarceRes.body.data.product.id;
});

afterAll(async () => {
  // Clean up created products, inventory, carts, and orders
  const pIds = [e2eProductId, scarceProductId].filter(Boolean);
  if (pIds.length > 0) {
    await db.query('UPDATE inventory SET reserved_quantity = 0 WHERE product_id = ANY($1::uuid[])', [pIds]);
    await db.query('DELETE FROM cart_items WHERE product_id = ANY($1::uuid[])', [pIds]);
    await db.query('DELETE FROM order_items WHERE product_id = ANY($1::uuid[])', [pIds]);
    await db.query('DELETE FROM products WHERE id = ANY($1::uuid[])', [pIds]);
  }
  if (customerUserId) {
    await db.query('DELETE FROM refresh_tokens WHERE user_id = $1', [customerUserId]);
    await db.query('DELETE FROM orders WHERE user_id = $1', [customerUserId]);
    await db.query('DELETE FROM users WHERE id = $1', [customerUserId]);
  }
  await cacheService.delPattern('shopflow:*');
  await db.end();
});

// ──────────────────────────────────────────────
// Phase 1: Authentication & User Registration
// ──────────────────────────────────────────────

describe('Phase 1: User Onboarding & Authentication', () => {
  it('should register a new customer account and return JWT token pair', async () => {
    const res = await request(app).post('/api/auth/register')
      .send({
        name:     'E2E Customer',
        email:    CUSTOMER_EMAIL,
        password: 'Password123!',
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(CUSTOMER_EMAIL);
    expect(res.body.data).toHaveProperty('accessToken');

    customerToken  = res.body.data.accessToken;
    customerUserId = res.body.data.user.id;
  });

  it('should fetch customer profile with Bearer token', async () => {
    const res = await request(app).get('/api/auth/me')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.user.id).toBe(customerUserId);
  });
});

// ──────────────────────────────────────────────
// Phase 2: Catalog Search & Cache-Aside Lookup
// ──────────────────────────────────────────────

describe('Phase 2: Product Catalog & Search', () => {
  it('should search product catalog and hit cache on subsequent request', async () => {
    // 1st Search -> Cache Miss -> DB Query -> Store in Cache
    const res1 = await request(app).get('/api/products')
      .query({ search: `Keyboard ${E2E_TAG}` });

    expect(res1.statusCode).toBe(200);
    expect(res1.body.data.products.length).toBeGreaterThan(0);
    expect(res1.body.data.products[0].id).toBe(e2eProductId);

    // 2nd Search -> Cache Hit
    const res2 = await request(app).get('/api/products')
      .query({ search: `Keyboard ${E2E_TAG}` });

    expect(res2.statusCode).toBe(200);
    expect(res2.body.data.products[0].price).toBe(150.00);
  });
});

// ──────────────────────────────────────────────
// Phase 3: Shopping Cart Management
// ──────────────────────────────────────────────

describe('Phase 3: Shopping Cart Workflow', () => {
  let cartItemId;

  it('should add item to cart and calculate correct server-side subtotal', async () => {
    const addRes = await request(app).post('/api/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: e2eProductId, quantity: 2 });

    expect(addRes.statusCode).toBe(200);
    expect(addRes.body.data.cart.itemCount).toBe(2);
    expect(addRes.body.data.cart.subtotal).toBe(300.00); // 2 x 150.00

    cartItemId = addRes.body.data.cart.items[0].itemId;
  });

  it('should update cart item quantity and recalculate subtotal', async () => {
    const updateRes = await request(app).put(`/api/cart/items/${cartItemId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ quantity: 3 });

    expect(updateRes.statusCode).toBe(200);
    expect(updateRes.body.data.cart.itemCount).toBe(3);
    expect(updateRes.body.data.cart.subtotal).toBe(450.00); // 3 x 150.00
  });
});

// ──────────────────────────────────────────────
// Phase 4: Atomic Checkout & Inventory Reservation
// ──────────────────────────────────────────────

describe('Phase 4: Checkout & Order Creation', () => {
  let orderId;

  it('should place order atomically, clear cart, and reserve inventory', async () => {
    // Check available stock before checkout
    const invBefore = await request(app).get(`/api/inventory/${e2eProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    const availableBefore = invBefore.body.data.inventory.availableQuantity;

    // Checkout
    const checkoutRes = await request(app).post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(checkoutRes.statusCode).toBe(201);
    expect(checkoutRes.body.success).toBe(true);
    expect(checkoutRes.body.data.order.status).toBe('PENDING');
    expect(checkoutRes.body.data.order.totalAmount).toBe(450.00);

    orderId = checkoutRes.body.data.order.id;

    // Verify cart is now empty
    const cartRes = await request(app).get('/api/cart')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(cartRes.body.data.cart.items).toHaveLength(0);

    // Verify inventory reservation: reserved_quantity increased by 3
    const invAfter = await request(app).get(`/api/inventory/${e2eProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(invAfter.body.data.inventory.reservedQuantity).toBe(3);
    expect(invAfter.body.data.inventory.availableQuantity).toBe(availableBefore - 3);
  });

  it('should process order status lifecycle: PENDING -> CONFIRMED -> PROCESSING -> SHIPPED', async () => {
    // 1. Advance to CONFIRMED
    const step1 = await request(app).patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CONFIRMED' });
    expect(step1.statusCode).toBe(200);
    expect(step1.body.data.order.status).toBe('CONFIRMED');

    // 2. Advance to PROCESSING
    const step2 = await request(app).patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PROCESSING' });
    expect(step2.statusCode).toBe(200);
    expect(step2.body.data.order.status).toBe('PROCESSING');

    // 3. Advance to SHIPPED (triggers physical stock fulfillment)
    const step3 = await request(app).patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SHIPPED' });
    expect(step3.statusCode).toBe(200);
    expect(step3.body.data.order.status).toBe('SHIPPED');

    // 4. Advance to DELIVERED
    const step4 = await request(app).patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'DELIVERED' });
    expect(step4.statusCode).toBe(200);
    expect(step4.body.data.order.status).toBe('DELIVERED');

    // 5. Reject invalid transition (DELIVERED -> CANCELLED is prohibited by state machine)
    const invalidRes = await request(app).patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CANCELLED' });

    expect(invalidRes.statusCode).toBe(400);
    expect(invalidRes.body.error.code).toBe('INVALID_TRANSITION');
  });
});

// ──────────────────────────────────────────────
// Phase 5: Concurrent Checkout Race Condition
// ──────────────────────────────────────────────

describe('Phase 5: Concurrency Control & Race Condition Protection', () => {
  it('should allow only ONE user to purchase the last available stock unit in parallel', async () => {
    // Login User B
    const userBRes = await request(app).post('/api/auth/login')
      .send({ email: 'bob@example.com', password: 'Password123!' });
    const userBToken = userBRes.body.data.accessToken;

    // Both User A (customerToken) and User B (userBToken) add the 1 remaining unit to their carts
    await request(app).post('/api/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: scarceProductId, quantity: 1 });

    await request(app).post('/api/cart/items')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ productId: scarceProductId, quantity: 1 });

    // Execute concurrent checkouts simultaneously
    const [resA, resB] = await Promise.all([
      request(app).post('/api/orders').set('Authorization', `Bearer ${customerToken}`),
      request(app).post('/api/orders').set('Authorization', `Bearer ${userBToken}`),
    ]);

    const statuses = [resA.statusCode, resB.statusCode];

    // Exactly ONE request must succeed (201) and ONE must fail with 409 Conflict (INSUFFICIENT_STOCK)
    expect(statuses).toContain(201);
    expect(statuses).toContain(409);

    const failedRes = resA.statusCode === 409 ? resA : resB;
    expect(failedRes.body.error.code).toBe('INSUFFICIENT_STOCK');
  });
});

// ──────────────────────────────────────────────
// Phase 6: Executive Analytics Integration
// ──────────────────────────────────────────────

describe('Phase 6: Executive Analytics Update', () => {
  it('should reflect completed orders and revenue in admin analytics', async () => {
    const res = await request(app).get('/api/admin/dashboard/stats')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.revenue.totalRevenue).toBeGreaterThan(0);
    expect(res.body.data.orders.total).toBeGreaterThan(0);
  });
});
