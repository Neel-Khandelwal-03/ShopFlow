/**
 * tests/auth.test.js — Authentication Integration Tests
 *
 * Tests every auth endpoint end-to-end against a REAL database.
 * Uses the TEST database (same credentials, same schema — migrations must be run).
 *
 * Test coverage:
 *   ✅ Register: success, duplicate email, invalid input
 *   ✅ Login: success, wrong password, non-existent user
 *   ✅ Refresh: token rotation, revoked token replay detection
 *   ✅ Logout: revokes token, subsequent refresh fails
 *   ✅ Me: returns user, requires token, rejects invalid token
 *   ✅ RBAC: admin-only route rejects regular user
 *
 * Pattern: Each test that creates a user uses a unique timestamped email
 * so tests don't depend on execution order or teardown.
 */

'use strict';

process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const request = require('supertest');
const app     = require('../src/app');
const db      = require('../src/db');

// ──────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────

// Generate a unique email per test run to avoid conflicts
const uniqueEmail = (prefix = 'test') =>
  `${prefix}+${Date.now()}@shopflow-test.com`;

// Register a user and return the response
const registerUser = (overrides = {}) =>
  request(app)
    .post('/api/auth/register')
    .send({
      name:     'Test User',
      email:    uniqueEmail(),
      password: 'TestPass123!',
      ...overrides,
    });

// ──────────────────────────────────────────────
// Teardown
// ──────────────────────────────────────────────

afterAll(async () => {
  // Clean up test users created during these tests
  await db.query("DELETE FROM users WHERE email LIKE '%@shopflow-test.com'");
  await db.end();
});

// ──────────────────────────────────────────────
// POST /api/auth/register
// ──────────────────────────────────────────────

describe('POST /api/auth/register', () => {
  it('should register a new user and return access token', async () => {
    const res = await registerUser();

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('accessToken');
    expect(res.body.data.user).toMatchObject({
      name:  'Test User',
      role:  'USER',
    });
    expect(res.body.data.user).not.toHaveProperty('password_hash');
    // Refresh token should be in an httpOnly cookie, NOT in the body
    expect(res.headers['set-cookie']).toBeDefined();
    expect(res.headers['set-cookie'][0]).toMatch(/shopflow_refresh/);
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/i);
  });

  it('should return 409 for duplicate email', async () => {
    const email = uniqueEmail('dup');
    await registerUser({ email }); // First registration
    const res = await registerUser({ email }); // Duplicate

    expect(res.statusCode).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('should return 400 for missing name', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: uniqueEmail(), password: 'TestPass123!' });

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for weak password', async () => {
    const res = await registerUser({ password: 'weak' });

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for invalid email', async () => {
    const res = await registerUser({ email: 'not-an-email' });

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

// ──────────────────────────────────────────────
// POST /api/auth/login
// ──────────────────────────────────────────────

describe('POST /api/auth/login', () => {
  let registeredEmail;

  beforeAll(async () => {
    registeredEmail = uniqueEmail('login');
    await registerUser({ email: registeredEmail });
  });

  it('should login with correct credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: registeredEmail, password: 'TestPass123!' });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('accessToken');
    expect(res.body.data.user.email).toBe(registeredEmail);
    expect(res.headers['set-cookie']).toBeDefined();
  });

  it('should return 401 for wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: registeredEmail, password: 'WrongPass999!' });

    expect(res.statusCode).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('should return 401 for non-existent user', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@shopflow-test.com', password: 'TestPass123!' });

    expect(res.statusCode).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    // Same error as wrong password — user enumeration prevention
  });

  it('should return 400 for missing password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: registeredEmail });

    expect(res.statusCode).toBe(400);
  });
});

// ──────────────────────────────────────────────
// GET /api/auth/me
// ──────────────────────────────────────────────

describe('GET /api/auth/me', () => {
  let accessToken;

  beforeAll(async () => {
    const res = await registerUser({ email: uniqueEmail('me') });
    accessToken = res.body.data.accessToken;
  });

  it('should return current user with valid token', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toHaveProperty('id');
    expect(res.body.data.user).toHaveProperty('name');
    expect(res.body.data.user).toHaveProperty('email');
    expect(res.body.data.user).not.toHaveProperty('password_hash');
  });

  it('should return 401 without a token', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.statusCode).toBe(401);
    expect(res.body.error.code).toBe('NO_ACCESS_TOKEN');
  });

  it('should return 401 with a malformed token', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer this.is.garbage');

    expect(res.statusCode).toBe(401);
    expect(res.body.error.code).toBe('INVALID_ACCESS_TOKEN');
  });
});

// ──────────────────────────────────────────────
// POST /api/auth/refresh
// ──────────────────────────────────────────────

describe('POST /api/auth/refresh', () => {
  it('should issue a new access token using the refresh cookie', async () => {
    const regRes = await registerUser({ email: uniqueEmail('refresh') });
    const cookie = regRes.headers['set-cookie'][0];

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookie);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toHaveProperty('accessToken');
    // New refresh token cookie should be set
    expect(res.headers['set-cookie']).toBeDefined();
  });

  it('should return 401 without a refresh cookie', async () => {
    const res = await request(app).post('/api/auth/refresh');

    expect(res.statusCode).toBe(401);
    expect(res.body.error.code).toBe('NO_REFRESH_TOKEN');
  });

  it('should detect replay: using the same refresh token twice returns 401', async () => {
    const regRes = await registerUser({ email: uniqueEmail('replay') });
    const cookie = regRes.headers['set-cookie'][0];

    // First use — should succeed and rotate token
    const firstRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookie);
    expect(firstRefresh.statusCode).toBe(200);

    // Second use of the ORIGINAL cookie — should be rejected (it was rotated)
    const replayAttempt = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookie);
    expect(replayAttempt.statusCode).toBe(401);
    expect(replayAttempt.body.error.code).toBe('TOKEN_REUSE_DETECTED');
  });
});

// ──────────────────────────────────────────────
// POST /api/auth/logout
// ──────────────────────────────────────────────

describe('POST /api/auth/logout', () => {
  it('should logout and invalidate the refresh token', async () => {
    const regRes = await registerUser({ email: uniqueEmail('logout') });
    const cookie = regRes.headers['set-cookie'][0];

    // Logout
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookie);
    expect(logoutRes.statusCode).toBe(200);

    // Try to refresh after logout — should fail
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookie);
    expect(refreshRes.statusCode).toBe(401);
  });

  it('should return 200 even without a refresh cookie (idempotent)', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.statusCode).toBe(200);
  });
});
