/**
 * tests/order.test.js — Orders API Integration Tests
 *
 * Tests the complete order lifecycle:
 *   ✅ Place order from cart (atomic transaction)
 *   ✅ Cart empty → 400 CART_EMPTY
 *   ✅ Inactive product in cart → 400 PRODUCTS_UNAVAILABLE
 *   ✅ Insufficient stock → 409 INSUFFICIENT_STOCK
 *   ✅ Order items contain snapshot prices (not current price)
 *   ✅ Inventory reserved_quantity increases after order placement
 *   ✅ Cart cleared after successful order
 *   ✅ List orders (user sees own; admin sees all)
 *   ✅ Get order by ID (user: own; admin: any; cross-user: 404)
 *   ✅ Cancel order: PENDING → CANCELLED, inventory restored
 *   ✅ Cancel shipped order → 400 CANNOT_CANCEL
 *   ✅ Admin status transitions: PENDING → CONFIRMED → PROCESSING → SHIPPED
 *   ✅ Invalid status transition → 400 INVALID_TRANSITION
 *   ✅ SHIPPED transition decrements physical inventory
 *   ✅ Concurrent orders for the same last-stock item (SELECT FOR UPDATE)
 *   ✅ Authentication: all routes require JWT
 */

'use strict';

process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const request = require('supertest');
const app     = require('../src/app');
const db      = require('../src/db');

// ──────────────────────────────────────────────
// State
// ──────────────────────────────────────────────

let adminToken;
let aliceToken;
let aliceUserId;
let bobToken;
let testProductId;   // Product with 20 stock
let scarceProductId; // Product with exactly 1 stock (for concurrency test)
const createdOrderIds   = [];
const createdProductIds = [];

// ──────────────────────────────────────────────
// Setup
// ──────────────────────────────────────────────

beforeAll(async () => {
  // Login admin
  const adminRes = await request(app).post('/api/auth/login')
    .send({ email: 'admin@shopflow.com', password: 'Password123!' });
  adminToken = adminRes.body.data.accessToken;

  // Login alice
  const aliceRes = await request(app).post('/api/auth/login')
    .send({ email: 'alice@example.com', password: 'Password123!' });
  aliceToken  = aliceRes.body.data.accessToken;
  aliceUserId = aliceRes.body.data.user.id;

  // Login bob (second user)
  const bobRes = await request(app).post('/api/auth/login')
    .send({ email: 'bob@example.com', password: 'Password123!' });
  bobToken = bobRes.body.data.accessToken;

  // Create test product (ample stock)
  const p1 = await request(app).post('/api/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: `Order Test P1 ${Date.now()}`, price: 30.00, category: 'Test', initialStock: 20 });
  testProductId = p1.body.data.product.id;
  createdProductIds.push(testProductId);

  // Create scarce product (only 1 in stock — for concurrency test)
  const p2 = await request(app).post('/api/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: `Scarce ${Date.now()}`, price: 99.99, category: 'Test', initialStock: 1 });
  scarceProductId = p2.body.data.product.id;
  createdProductIds.push(scarceProductId);

  // Clear any leftover cart items from other test suites
  await db.query('DELETE FROM cart_items');
});

afterAll(async () => {
  if (createdProductIds.length > 0) {
    await db.query(
      'UPDATE inventory SET reserved_quantity = 0 WHERE product_id = ANY($1::uuid[])',
      [createdProductIds]
    );
    await db.query(
      'DELETE FROM cart_items WHERE product_id = ANY($1::uuid[])',
      [createdProductIds]
    );
    await db.query(
      'DELETE FROM order_items WHERE product_id = ANY($1::uuid[])',
      [createdProductIds]
    );
    if (createdOrderIds.length > 0) {
      await db.query(
        'DELETE FROM orders WHERE id = ANY($1::uuid[])',
        [createdOrderIds]
      );
    }
    await db.query(
      'DELETE FROM products WHERE id = ANY($1::uuid[])',
      [createdProductIds]
    );
  }
  await db.end();
});

// Helper: put a product in alice's cart
const addToAliceCart = (productId, quantity = 1) =>
  request(app).post('/api/cart/items')
    .set('Authorization', `Bearer ${aliceToken}`)
    .send({ productId, quantity });

// Helper: clear alice's cart
const clearAliceCart = () =>
  request(app).delete('/api/cart').set('Authorization', `Bearer ${aliceToken}`);

// Helper: place order as alice
const alicePlaceOrder = () =>
  request(app).post('/api/orders').set('Authorization', `Bearer ${aliceToken}`);

// ──────────────────────────────────────────────
// Authentication
// ──────────────────────────────────────────────

describe('Authentication', () => {
  it('POST /api/orders should return 401 without token', async () => {
    const res = await request(app).post('/api/orders');
    expect(res.statusCode).toBe(401);
  });

  it('GET /api/orders should return 401 without token', async () => {
    const res = await request(app).get('/api/orders');
    expect(res.statusCode).toBe(401);
  });
});

// ──────────────────────────────────────────────
// POST /api/orders — place order
// ──────────────────────────────────────────────

describe('POST /api/orders — place order', () => {
  beforeEach(async () => {
    await clearAliceCart();
  });

  it('should place an order successfully from a non-empty cart', async () => {
    await addToAliceCart(testProductId, 2);

    const res = await alicePlaceOrder();

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.order.status).toBe('PENDING');
    expect(res.body.data.order.totalAmount).toBe(60.00); // 2 × 30.00
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].unitPrice).toBe(30.00);
    expect(res.body.data.items[0].itemTotal).toBe(60.00);

    createdOrderIds.push(res.body.data.order.id);
  });

  it('should return 400 for an empty cart', async () => {
    // Cart was cleared in beforeEach
    const res = await alicePlaceOrder();

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('CART_EMPTY');
  });

  it('should clear the cart after successful order placement', async () => {
    await addToAliceCart(testProductId, 1);
    const orderRes = await alicePlaceOrder();
    createdOrderIds.push(orderRes.body.data.order.id);

    const cartRes = await request(app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(cartRes.body.data.cart.items).toHaveLength(0);
    expect(cartRes.body.data.cart.itemCount).toBe(0);
  });

  it('should store unit_price as snapshot of price at purchase time', async () => {
    await addToAliceCart(testProductId, 1);
    const orderRes = await alicePlaceOrder();
    const orderId = orderRes.body.data.order.id;
    createdOrderIds.push(orderId);

    // Admin changes product price
    await request(app)
      .patch(`/api/products/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ price: 999.00 });

    // Get order — unit_price should still be the original 30.00
    const getRes = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(getRes.body.data.order.items[0].unitPrice).toBe(30.00);

    // Restore price
    await request(app)
      .patch(`/api/products/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ price: 30.00 });
  });

  it('should increment reserved_quantity after order placement', async () => {
    // Get inventory before
    const beforeRes = await request(app)
      .get(`/api/inventory/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    const reservedBefore = beforeRes.body.data.inventory.reservedQuantity;

    await addToAliceCart(testProductId, 3);
    const orderRes = await alicePlaceOrder();
    createdOrderIds.push(orderRes.body.data.order.id);

    // Get inventory after
    const afterRes = await request(app)
      .get(`/api/inventory/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    const reservedAfter = afterRes.body.data.inventory.reservedQuantity;

    expect(reservedAfter).toBe(reservedBefore + 3);
  });

  it('should return 409 for insufficient stock', async () => {
    // Try to add more than available to cart, then place order
    // First check available stock
    const invRes = await request(app)
      .get(`/api/inventory/${scarceProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    const available = invRes.body.data.inventory.availableQuantity;

    // Add exactly available units (success)
    await addToAliceCart(scarceProductId, available);

    // Now manually decrement available via direct DB manipulation to force conflict
    // (simulating another order snapping up the stock between cart-add and checkout)
    // In real life, SELECT FOR UPDATE handles this
    await db.query(
      'UPDATE inventory SET reserved_quantity = quantity WHERE product_id = $1',
      [scarceProductId]
    );

    const res = await alicePlaceOrder();

    // Restore
    await db.query(
      'UPDATE inventory SET reserved_quantity = 0 WHERE product_id = $1',
      [scarceProductId]
    );

    expect(res.statusCode).toBe(409);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
    await clearAliceCart();
  });

  it('should return 400 when a product in the cart becomes inactive', async () => {
    await addToAliceCart(testProductId, 1);

    // Admin soft-deletes the product
    await request(app)
      .delete(`/api/products/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    const res = await alicePlaceOrder();

    // Re-activate product
    await request(app)
      .patch(`/api/products/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: true });

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('PRODUCTS_UNAVAILABLE');
    await clearAliceCart();
  });
});

// ──────────────────────────────────────────────
// GET /api/orders — list orders
// ──────────────────────────────────────────────

describe('GET /api/orders', () => {
  it('user should only see their own orders', async () => {
    const res = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(res.statusCode).toBe(200);
    const customerIds = res.body.data.orders.map((o) => o.customer?.id);
    customerIds.forEach((id) => {
      if (id) expect(id).toBe(aliceUserId);
    });
  });

  it('admin should see all orders', async () => {
    const res = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.orders.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data).toHaveProperty('pagination');
  });

  it('admin can filter orders by status', async () => {
    const res = await request(app)
      .get('/api/orders?status=PENDING')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    res.body.data.orders.forEach((o) => {
      expect(o.status).toBe('PENDING');
    });
  });
});

// ──────────────────────────────────────────────
// GET /api/orders/:id
// ──────────────────────────────────────────────

describe('GET /api/orders/:id', () => {
  let aliceOrderId;

  beforeAll(async () => {
    await clearAliceCart();
    await addToAliceCart(testProductId, 1);
    const res = await alicePlaceOrder();
    aliceOrderId = res.body.data.order.id;
    createdOrderIds.push(aliceOrderId);
  });

  it('user can retrieve their own order with items', async () => {
    const res = await request(app)
      .get(`/api/orders/${aliceOrderId}`)
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.order.id).toBe(aliceOrderId);
    expect(res.body.data.order.items).toBeDefined();
    expect(res.body.data.order.items.length).toBeGreaterThan(0);
  });

  it('admin can retrieve any user\'s order', async () => {
    const res = await request(app)
      .get(`/api/orders/${aliceOrderId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.order.customer).toBeDefined();
    expect(res.body.data.order.customer.email).toBe('alice@example.com');
  });

  it('another user cannot see alice\'s order (gets 404)', async () => {
    const res = await request(app)
      .get(`/api/orders/${aliceOrderId}`)
      .set('Authorization', `Bearer ${bobToken}`);

    expect(res.statusCode).toBe(404); // Not 403 — don't leak order existence
  });
});

// ──────────────────────────────────────────────
// POST /api/orders/:id/cancel
// ──────────────────────────────────────────────

describe('POST /api/orders/:id/cancel', () => {
  it('user can cancel a PENDING order and inventory is restored', async () => {
    await clearAliceCart();
    await addToAliceCart(testProductId, 2);
    const orderRes = await alicePlaceOrder();
    const orderId = orderRes.body.data.order.id;
    createdOrderIds.push(orderId);

    // Check reserved before cancel
    const invBefore = await request(app)
      .get(`/api/inventory/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    const reservedBefore = invBefore.body.data.inventory.reservedQuantity;

    // Cancel
    const cancelRes = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.body.data.order.status).toBe('CANCELLED');

    // Inventory should be restored (reserved_quantity decreased by 2)
    const invAfter = await request(app)
      .get(`/api/inventory/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(invAfter.body.data.inventory.reservedQuantity).toBe(reservedBefore - 2);
  });

  it('user cannot cancel someone else\'s order', async () => {
    await clearAliceCart();
    await addToAliceCart(testProductId, 1);
    const orderRes = await alicePlaceOrder();
    const orderId = orderRes.body.data.order.id;
    createdOrderIds.push(orderId);

    const res = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${bobToken}`);

    expect(res.statusCode).toBe(404);
  });

  it('user cannot cancel a SHIPPED order', async () => {
    await clearAliceCart();
    await addToAliceCart(testProductId, 1);
    const orderRes = await alicePlaceOrder();
    const orderId = orderRes.body.data.order.id;
    createdOrderIds.push(orderId);

    // Admin advances to SHIPPED
    await request(app).patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CONFIRMED' });
    await request(app).patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PROCESSING' });
    await request(app).patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SHIPPED' });

    // Try to cancel
    const res = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('CANNOT_CANCEL');
  });
});

// ──────────────────────────────────────────────
// PATCH /api/orders/:id/status — Admin lifecycle
// ──────────────────────────────────────────────

describe('PATCH /api/orders/:id/status — Admin lifecycle', () => {
  let orderId;

  beforeAll(async () => {
    await clearAliceCart();
    await addToAliceCart(testProductId, 1);
    const res = await alicePlaceOrder();
    orderId = res.body.data.order.id;
    createdOrderIds.push(orderId);
  });

  it('admin can advance PENDING → CONFIRMED', async () => {
    const res = await request(app)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CONFIRMED' });

    expect(res.statusCode).toBe(200);
    expect(res.body.data.order.status).toBe('CONFIRMED');
  });

  it('admin can advance CONFIRMED → PROCESSING', async () => {
    const res = await request(app)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PROCESSING' });

    expect(res.statusCode).toBe(200);
    expect(res.body.data.order.status).toBe('PROCESSING');
  });

  it('admin can advance PROCESSING → SHIPPED and inventory is decremented', async () => {
    const invBefore = await request(app)
      .get(`/api/inventory/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    const qtyBefore      = invBefore.body.data.inventory.quantity;
    const reservedBefore = invBefore.body.data.inventory.reservedQuantity;

    const res = await request(app)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SHIPPED' });

    expect(res.statusCode).toBe(200);
    expect(res.body.data.order.status).toBe('SHIPPED');

    // Physical stock decremented, reserved quantity released
    const invAfter = await request(app)
      .get(`/api/inventory/${testProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(invAfter.body.data.inventory.quantity).toBe(qtyBefore - 1);
    expect(invAfter.body.data.inventory.reservedQuantity).toBe(reservedBefore - 1);
  });

  it('admin can advance SHIPPED → DELIVERED', async () => {
    const res = await request(app)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'DELIVERED' });

    expect(res.statusCode).toBe(200);
    expect(res.body.data.order.status).toBe('DELIVERED');
  });

  it('should return 400 for an invalid transition (DELIVERED → CANCELLED)', async () => {
    const res = await request(app)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CANCELLED' });

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TRANSITION');
  });

  it('should return 400 for an invalid status value', async () => {
    const res = await request(app)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'REFUNDED' });

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('regular user cannot update order status', async () => {
    const res = await request(app)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ status: 'CONFIRMED' });

    expect(res.statusCode).toBe(403);
  });
});

// ──────────────────────────────────────────────
// Concurrent order placement (SELECT FOR UPDATE demo)
// ──────────────────────────────────────────────

describe('Concurrent order placement — SELECT FOR UPDATE prevents overselling', () => {
  it('only ONE of two concurrent orders for the last scarce item should succeed', async () => {
    // Reset scarce product to exactly 1 available unit
    await db.query(
      'UPDATE inventory SET quantity = 1, reserved_quantity = 0 WHERE product_id = $1',
      [scarceProductId]
    );

    // Both alice and bob add the scarce item to their carts
    await clearAliceCart();
    await request(app).delete('/api/cart').set('Authorization', `Bearer ${bobToken}`);

    await addToAliceCart(scarceProductId, 1);
    await request(app).post('/api/cart/items')
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ productId: scarceProductId, quantity: 1 });

    // Fire both orders simultaneously
    const [aliceRes, bobRes] = await Promise.all([
      request(app).post('/api/orders').set('Authorization', `Bearer ${aliceToken}`),
      request(app).post('/api/orders').set('Authorization', `Bearer ${bobToken}`),
    ]);

    const statuses = [aliceRes.statusCode, bobRes.statusCode].sort();

    // One should succeed (201), one should fail (409 INSUFFICIENT_STOCK)
    expect(statuses).toEqual([201, 409]);

    // Verify final inventory — reserved should be exactly 1 (one order succeeded)
    const invRes = await request(app)
      .get(`/api/inventory/${scarceProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(invRes.body.data.inventory.reservedQuantity).toBe(1);

    // Track the successful order for cleanup
    if (aliceRes.statusCode === 201) createdOrderIds.push(aliceRes.body.data.order.id);
    if (bobRes.statusCode   === 201) createdOrderIds.push(bobRes.body.data.order.id);
  });
});
