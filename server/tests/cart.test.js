/**
 * tests/cart.test.js — Shopping Cart Integration Tests
 *
 * Tests:
 *   ✅ GET /api/cart — creates empty cart on first access
 *   ✅ POST /api/cart/items — add item, upsert, inventory validation
 *   ✅ PUT /api/cart/items/:id — update quantity, oversell prevention
 *   ✅ DELETE /api/cart/items/:id — remove specific item
 *   ✅ DELETE /api/cart — clear cart
 *   ✅ Cart totals calculated server-side from DB prices
 *   ✅ User scoping — users can't touch each other's carts
 *   ✅ Unauthenticated access returns 401
 *   ✅ Validation: missing fields, invalid productId, quantity = 0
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
let aliceToken;   // Regular user 1 (alice@example.com)
let bobToken;     // Regular user 2 (bob@example.com — for scoping test)
let testProductId;
let testProduct2Id;

beforeAll(async () => {
  // Login admin
  const adminRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@shopflow.com', password: 'Password123!' });
  adminToken = adminRes.body.data.accessToken;

  // Login alice (regular user)
  const aliceRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'alice@example.com', password: 'Password123!' });
  aliceToken = aliceRes.body.data.accessToken;

  // Login bob (second regular user)
  const bobRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'bob@example.com', password: 'Password123!' });
  bobToken = bobRes.body.data.accessToken;

  // Create two test products with known inventory
  const p1 = await request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: `Cart Test P1 ${Date.now()}`, price: 25.00, category: 'Test', initialStock: 10 });
  testProductId = p1.body.data.product.id;

  const p2 = await request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: `Cart Test P2 ${Date.now()}`, price: 10.50, category: 'Test', initialStock: 5 });
  testProduct2Id = p2.body.data.product.id;

  // Clear all cart items at the start of this test suite for isolation
  await db.query('DELETE FROM cart_items');
});

afterAll(async () => {
  // Clean up test products (delete dependent cart_items and order_items first due to RESTRICT)
  if (testProductId || testProduct2Id) {
    const ids = [testProductId, testProduct2Id].filter(Boolean);
    await db.query('DELETE FROM cart_items WHERE product_id = ANY($1::uuid[])', [ids]);
    await db.query('DELETE FROM order_items WHERE product_id = ANY($1::uuid[])', [ids]);
    await db.query('DELETE FROM products WHERE id = ANY($1::uuid[])', [ids]);
  }
  await db.end();
});

// ──────────────────────────────────────────────
// Authentication
// ──────────────────────────────────────────────

describe('Authentication — cart routes require JWT', () => {
  it('GET /api/cart should return 401 without a token', async () => {
    const res = await request(app).get('/api/cart');
    expect(res.statusCode).toBe(401);
  });

  it('POST /api/cart/items should return 401 without a token', async () => {
    const res = await request(app)
      .post('/api/cart/items')
      .send({ productId: testProductId, quantity: 1 });
    expect(res.statusCode).toBe(401);
  });
});

// ──────────────────────────────────────────────
// GET /api/cart — get or create
// ──────────────────────────────────────────────

describe('GET /api/cart', () => {
  it('should create an empty cart on first access', async () => {
    const res = await request(app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.cart).toHaveProperty('cartId');
    expect(res.body.data.cart.items).toEqual([]);
    expect(res.body.data.cart.itemCount).toBe(0);
    expect(res.body.data.cart.subtotal).toBe(0);
  });

  it('should return the same cart on subsequent calls (idempotent)', async () => {
    const res1 = await request(app)
      .get('/api/cart').set('Authorization', `Bearer ${aliceToken}`);
    const res2 = await request(app)
      .get('/api/cart').set('Authorization', `Bearer ${aliceToken}`);

    expect(res1.body.data.cart.cartId).toBe(res2.body.data.cart.cartId);
  });
});

// ──────────────────────────────────────────────
// POST /api/cart/items — Add item
// ──────────────────────────────────────────────

describe('POST /api/cart/items', () => {
  it('should add a product to the cart', async () => {
    const res = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ productId: testProductId, quantity: 2 });

    expect(res.statusCode).toBe(200);
    expect(res.body.data.cart.items).toHaveLength(1);
    expect(res.body.data.cart.items[0].quantity).toBe(2);
    expect(res.body.data.cart.items[0].product.id).toBe(testProductId);
    expect(res.body.data.cart.itemCount).toBe(2);

    // Cart total must be server-calculated: 2 × 25.00 = 50.00
    expect(res.body.data.cart.subtotal).toBe(50.00);
  });

  it('should accumulate quantity when adding the same product again (upsert)', async () => {
    // Alice already has 2 of testProduct in cart — add 1 more
    const res = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ productId: testProductId, quantity: 1 });

    expect(res.statusCode).toBe(200);
    const item = res.body.data.cart.items.find((i) => i.product.id === testProductId);
    expect(item.quantity).toBe(3); // 2 + 1 accumulated
  });

  it('should add a second product to the cart', async () => {
    const res = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ productId: testProduct2Id, quantity: 2 });

    expect(res.statusCode).toBe(200);
    expect(res.body.data.cart.items).toHaveLength(2);

    // Subtotal: (3 × 25.00) + (2 × 10.50) = 75.00 + 21.00 = 96.00
    expect(res.body.data.cart.subtotal).toBe(96.00);
  });

  it('should return 400 when adding more than available stock', async () => {
    // testProduct has 10 in stock, alice has 3 in cart → max_addable = 7
    const res = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ productId: testProductId, quantity: 8 }); // 3 + 8 = 11 > 10

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
  });

  it('should return 404 for a non-existent product', async () => {
    const res = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ productId: '00000000-0000-0000-0000-000000000000', quantity: 1 });

    expect(res.statusCode).toBe(404);
    expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');
  });

  it('should return 400 for quantity = 0', async () => {
    const res = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ productId: testProductId, quantity: 0 });

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for missing productId', async () => {
    const res = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ quantity: 1 });

    expect(res.statusCode).toBe(400);
  });
});

// ──────────────────────────────────────────────
// PUT /api/cart/items/:itemId — Update quantity
// ──────────────────────────────────────────────

describe('PUT /api/cart/items/:itemId', () => {
  let itemId;

  beforeAll(async () => {
    // Get alice's cart to find an item ID
    const cartRes = await request(app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${aliceToken}`);
    itemId = cartRes.body.data.cart.items[0].itemId;
  });

  it('should update item quantity to a new absolute value', async () => {
    const res = await request(app)
      .put(`/api/cart/items/${itemId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ quantity: 5 });

    expect(res.statusCode).toBe(200);
    const item = res.body.data.cart.items.find((i) => i.itemId === itemId);
    expect(item.quantity).toBe(5); // Absolute set, not additive
  });

  it('should reject quantity exceeding available stock', async () => {
    const res = await request(app)
      .put(`/api/cart/items/${itemId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ quantity: 999 }); // Exceeds stock of 10

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
  });

  it('should remove item when quantity is set to 0', async () => {
    // Get current item count
    const cartBefore = await request(app)
      .get('/api/cart').set('Authorization', `Bearer ${aliceToken}`);
    const countBefore = cartBefore.body.data.cart.items.length;

    await request(app)
      .put(`/api/cart/items/${itemId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ quantity: 0 });

    const cartAfter = await request(app)
      .get('/api/cart').set('Authorization', `Bearer ${aliceToken}`);
    expect(cartAfter.body.data.cart.items.length).toBe(countBefore - 1);
  });

  it('should return 404 for an item that does not belong to the user', async () => {
    // Bob tries to update Alice's item
    const res = await request(app)
      .put(`/api/cart/items/${itemId}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ quantity: 1 });

    expect(res.statusCode).toBe(404); // Not 403 — we don't leak existence info
  });
});

// ──────────────────────────────────────────────
// DELETE /api/cart/items/:itemId — Remove item
// ──────────────────────────────────────────────

describe('DELETE /api/cart/items/:itemId', () => {
  it('should remove an item from the cart', async () => {
    // Add item first so we have something to remove
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ productId: testProductId, quantity: 1 });

    const cartBefore = await request(app)
      .get('/api/cart').set('Authorization', `Bearer ${aliceToken}`);
    const countBefore = cartBefore.body.data.cart.items.length;
    const itemToRemove = cartBefore.body.data.cart.items.find(
      (i) => i.product.id === testProductId
    );

    const res = await request(app)
      .delete(`/api/cart/items/${itemToRemove.itemId}`)
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.cart.items.length).toBe(countBefore - 1);
    expect(res.body.data.cart.items.find((i) => i.product.id === testProductId)).toBeUndefined();
  });

  it('should return 404 for an item belonging to another user', async () => {
    // Bob adds an item to his cart
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ productId: testProductId, quantity: 1 });

    const bobCart = await request(app)
      .get('/api/cart').set('Authorization', `Bearer ${bobToken}`);
    const bobItemId = bobCart.body.data.cart.items[0].itemId;

    // Alice tries to delete Bob's item
    const res = await request(app)
      .delete(`/api/cart/items/${bobItemId}`)
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(res.statusCode).toBe(404); // Not 403 — item not found in Alice's cart
  });
});

// ──────────────────────────────────────────────
// DELETE /api/cart — Clear cart
// ──────────────────────────────────────────────

describe('DELETE /api/cart', () => {
  it('should clear all items from the cart', async () => {
    // Make sure alice has at least one item
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ productId: testProductId, quantity: 1 });

    const res = await request(app)
      .delete('/api/cart')
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.cart.items).toHaveLength(0);
    expect(res.body.data.cart.subtotal).toBe(0);
    expect(res.body.data.cart.itemCount).toBe(0);
  });

  it('should be idempotent — clearing an empty cart returns 200', async () => {
    // Cart already cleared above
    const res = await request(app)
      .delete('/api/cart')
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.cart.items).toHaveLength(0);
  });
});

// ──────────────────────────────────────────────
// Cart total accuracy
// ──────────────────────────────────────────────

describe('Cart total accuracy — server-side calculation', () => {
  it('should compute subtotal using current DB prices, not client prices', async () => {
    // Clear and re-add known quantities
    await request(app).delete('/api/cart').set('Authorization', `Bearer ${aliceToken}`);

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ productId: testProductId, quantity: 3 }); // 3 × 25.00 = 75.00

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ productId: testProduct2Id, quantity: 2 }); // 2 × 10.50 = 21.00

    const res = await request(app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(res.body.data.cart.subtotal).toBe(96.00); // 75.00 + 21.00
    expect(res.body.data.cart.itemCount).toBe(5);   // 3 + 2
  });
});
