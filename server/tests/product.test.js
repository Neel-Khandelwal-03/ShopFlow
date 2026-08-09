/**
 * tests/product.test.js — Products API Integration Tests
 *
 * Tests every endpoint against the real database.
 *
 * Test structure:
 *   - Seed an admin user and a regular user (beforeAll)
 *   - Login each and store their tokens
 *   - Test all CRUD operations with correct auth/no auth/wrong role
 *   - Clean up created products after all tests (afterAll)
 *
 * Important pattern: Admin operations are tested with an ADMIN token.
 * Regular user attempts to create/update/delete should get 403.
 */

'use strict';

process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const request = require('supertest');
const app     = require('../src/app');
const db      = require('../src/db');

// ──────────────────────────────────────────────
// Test state
// ──────────────────────────────────────────────

let adminToken;
let userToken;
const createdProductIds = [];
const TEST_TAG = `test_${Date.now()}`;

// ──────────────────────────────────────────────
// Setup: login as admin and as regular user
// ──────────────────────────────────────────────

beforeAll(async () => {
  // The seed script creates admin@shopflow.com and alice@example.com
  // Login as admin
  const adminRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@shopflow.com', password: 'Password123!' });

  if (adminRes.statusCode !== 200) {
    throw new Error(`Admin login failed: ${JSON.stringify(adminRes.body)}`);
  }
  adminToken = adminRes.body.data.accessToken;

  // Login as regular user
  const userRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'alice@example.com', password: 'Password123!' });

  if (userRes.statusCode !== 200) {
    throw new Error(`User login failed: ${JSON.stringify(userRes.body)}`);
  }
  userToken = userRes.body.data.accessToken;
});

// ──────────────────────────────────────────────
// Teardown: remove test products
// ──────────────────────────────────────────────

afterAll(async () => {
  if (createdProductIds.length > 0) {
    await db.query(
      'DELETE FROM products WHERE id = ANY($1::uuid[])',
      [createdProductIds]
    );
  }
  await db.end();
});

// Helper: create a product as admin and track its id for cleanup
const createTestProduct = (overrides = {}) =>
  request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name:         `Test Product ${TEST_TAG}`,
      description:  'A test product',
      price:        29.99,
      category:     'Test Category',
      initialStock: 50,
      ...overrides,
    });

// ──────────────────────────────────────────────
// GET /api/products — List products
// ──────────────────────────────────────────────

describe('GET /api/products', () => {
  it('should return paginated product list (public — no auth needed)', async () => {
    const res = await request(app).get('/api/products');

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('products');
    expect(res.body.data).toHaveProperty('pagination');
    expect(Array.isArray(res.body.data.products)).toBe(true);

    const { pagination } = res.body.data;
    expect(pagination).toHaveProperty('page');
    expect(pagination).toHaveProperty('limit');
    expect(pagination).toHaveProperty('total');
    expect(pagination).toHaveProperty('totalPages');
    expect(pagination).toHaveProperty('hasNext');
    expect(pagination).toHaveProperty('hasPrev');
  });

  it('should filter by category', async () => {
    const res = await request(app).get('/api/products?category=Electronics');

    expect(res.statusCode).toBe(200);
    res.body.data.products.forEach((p) => {
      expect(p.category.toLowerCase()).toBe('electronics');
    });
  });

  it('should search by name', async () => {
    const res = await request(app).get('/api/products?search=headphones');

    expect(res.statusCode).toBe(200);
    expect(res.body.data.products.length).toBeGreaterThan(0);
    // All results should mention headphones in name or description
  });

  it('should filter by price range', async () => {
    const res = await request(app).get('/api/products?minPrice=10&maxPrice=50');

    expect(res.statusCode).toBe(200);
    res.body.data.products.forEach((p) => {
      expect(p.price).toBeGreaterThanOrEqual(10);
      expect(p.price).toBeLessThanOrEqual(50);
    });
  });

  it('should filter in-stock products only', async () => {
    const res = await request(app).get('/api/products?inStock=true');

    expect(res.statusCode).toBe(200);
    res.body.data.products.forEach((p) => {
      expect(p.inStock).toBe(true);
      expect(p.availableQuantity).toBeGreaterThan(0);
    });
  });

  it('should respect limit and page params', async () => {
    const res = await request(app).get('/api/products?page=1&limit=2');

    expect(res.statusCode).toBe(200);
    expect(res.body.data.products.length).toBeLessThanOrEqual(2);
    expect(res.body.data.pagination.limit).toBe(2);
    expect(res.body.data.pagination.page).toBe(1);
  });

  it('should sort by price ascending', async () => {
    const res = await request(app).get('/api/products?sortBy=price_asc');

    expect(res.statusCode).toBe(200);
    const prices = res.body.data.products.map((p) => p.price);
    for (let i = 1; i < prices.length; i++) {
      expect(prices[i]).toBeGreaterThanOrEqual(prices[i - 1]);
    }
  });

  it('should cap limit at 100', async () => {
    const res = await request(app).get('/api/products?limit=9999');

    expect(res.statusCode).toBe(200);
    expect(res.body.data.pagination.limit).toBe(100);
  });
});

// ──────────────────────────────────────────────
// GET /api/products/categories
// ──────────────────────────────────────────────

describe('GET /api/products/categories', () => {
  it('should return an array of distinct categories', async () => {
    const res = await request(app).get('/api/products/categories');

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.categories)).toBe(true);
    expect(res.body.data.categories.length).toBeGreaterThan(0);
  });
});

// ──────────────────────────────────────────────
// GET /api/products/:id
// ──────────────────────────────────────────────

describe('GET /api/products/:id', () => {
  it('should return a product with inventory data', async () => {
    // Get a product ID from the seeded data
    const listRes = await request(app).get('/api/products?limit=1');
    const productId = listRes.body.data.products[0].id;

    const res = await request(app).get(`/api/products/${productId}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.product).toHaveProperty('id', productId);
    expect(res.body.data.product).toHaveProperty('price');
    expect(res.body.data.product).toHaveProperty('availableQuantity');
    expect(res.body.data.product).toHaveProperty('inStock');
    // Sensitive fields should not be present
    expect(res.body.data.product).not.toHaveProperty('password_hash');
  });

  it('should return 404 for a non-existent product', async () => {
    const fakeId = '00000000-0000-0000-0000-000000000000';
    const res = await request(app).get(`/api/products/${fakeId}`);

    expect(res.statusCode).toBe(404);
    expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');
  });
});

// ──────────────────────────────────────────────
// POST /api/products — Admin only
// ──────────────────────────────────────────────

describe('POST /api/products', () => {
  it('should create a product as admin', async () => {
    const res = await createTestProduct();

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.product).toMatchObject({
      name:              `Test Product ${TEST_TAG}`,
      price:             29.99,
      category:          'Test Category',
      stockQuantity:     50,
      availableQuantity: 50,
      inStock:           true,
    });

    createdProductIds.push(res.body.data.product.id);
  });

  it('should return 403 for a regular user', async () => {
    const res = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Hack', price: 1, category: 'Bad', initialStock: 0 });

    expect(res.statusCode).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('should return 401 without authentication', async () => {
    const res = await request(app)
      .post('/api/products')
      .send({ name: 'Unauth', price: 1, category: 'Bad' });

    expect(res.statusCode).toBe(401);
  });

  it('should return 400 for missing required fields', async () => {
    const res = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'No Price' }); // Missing price and category

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for negative price', async () => {
    const res = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Bad', price: -10, category: 'Test' });

    expect(res.statusCode).toBe(400);
  });
});

// ──────────────────────────────────────────────
// PATCH /api/products/:id — Admin only
// ──────────────────────────────────────────────

describe('PATCH /api/products/:id', () => {
  let productId;

  beforeAll(async () => {
    const res = await createTestProduct({ name: `Patch Test ${TEST_TAG}` });
    productId = res.body.data.product.id;
    createdProductIds.push(productId);
  });

  it('should update product fields as admin', async () => {
    const res = await request(app)
      .patch(`/api/products/${productId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ price: 49.99, name: 'Updated Name' });

    expect(res.statusCode).toBe(200);
    expect(res.body.data.product.price).toBe(49.99);
    expect(res.body.data.product.name).toBe('Updated Name');
  });

  it('should return 403 for regular user', async () => {
    const res = await request(app)
      .patch(`/api/products/${productId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ price: 1 });

    expect(res.statusCode).toBe(403);
  });

  it('should return 400 for empty update body', async () => {
    const res = await request(app)
      .patch(`/api/products/${productId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});

    expect(res.statusCode).toBe(400);
  });

  it('should return 404 for non-existent product', async () => {
    const res = await request(app)
      .patch('/api/products/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ price: 99 });

    expect(res.statusCode).toBe(404);
  });
});

// ──────────────────────────────────────────────
// DELETE /api/products/:id — Admin only (soft delete)
// ──────────────────────────────────────────────

describe('DELETE /api/products/:id', () => {
  let productId;

  beforeAll(async () => {
    const res = await createTestProduct({ name: `Delete Test ${TEST_TAG}` });
    productId = res.body.data.product.id;
    createdProductIds.push(productId);
  });

  it('should soft-delete a product as admin', async () => {
    const res = await request(app)
      .delete(`/api/products/${productId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.id).toBe(productId);
  });

  it('should hide deleted product from public listing', async () => {
    const res = await request(app).get('/api/products');
    const ids = res.body.data.products.map((p) => p.id);
    expect(ids).not.toContain(productId);
  });

  it('should return 404 for deleted product (non-admin)', async () => {
    const res = await request(app).get(`/api/products/${productId}`);
    expect(res.statusCode).toBe(404);
  });

  it('should return 403 for regular user attempting delete', async () => {
    const listRes = await request(app).get('/api/products?limit=1');
    const someId = listRes.body.data.products[0].id;

    const res = await request(app)
      .delete(`/api/products/${someId}`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.statusCode).toBe(403);
  });
});
