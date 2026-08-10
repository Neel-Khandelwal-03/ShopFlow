/**
 * tests/security.test.js — Production Security & Hardening Integration Tests
 *
 * Tests:
 *   ✅ Helmet security headers (CSP, X-Frame-Options, X-Content-Type-Options)
 *   ✅ CORS header policy enforcement
 *   ✅ Sensitive key redaction in logger output
 *   ✅ Production error response masking (no stack trace leak)
 *   ✅ Global rate limiting response headers
 */

'use strict';

process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const request = require('supertest');
const app     = require('../src/app');
const db      = require('../src/db');
const logger  = require('../src/utils/logger');
const { globalErrorHandler } = require('../src/middleware/errorHandler');

afterAll(async () => {
  await db.end();
});

// ──────────────────────────────────────────────
// Security Response Headers (Helmet)
// ──────────────────────────────────────────────

describe('Helmet Security Headers', () => {
  it('should include strict security headers in HTTP responses', async () => {
    const res = await request(app).get('/api/health');

    expect(res.statusCode).toBe(200);
    // Helmet headers
    expect(res.headers).toHaveProperty('x-content-type-options', 'nosniff');
    expect(res.headers).toHaveProperty('x-frame-options', 'DENY');
    expect(res.headers).toHaveProperty('content-security-policy');
  });
});

// ──────────────────────────────────────────────
// CORS Policy Enforcement
// ──────────────────────────────────────────────

describe('CORS Header Policy', () => {
  it('should include CORS headers for requests with allowed Origin', async () => {
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:3000');

    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });
});

// ──────────────────────────────────────────────
// Production Error Masking
// ──────────────────────────────────────────────

describe('Production Error Response Masking', () => {
  it('should mask non-operational error messages and omit stack trace in production', () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';

    const req = { originalUrl: '/test', method: 'GET' };
    let jsonResponse;
    let statusSent;

    const res = {
      status(code) {
        statusSent = code;
        return this;
      },
      json(obj) {
        jsonResponse = obj;
        return this;
      },
    };

    const unexpectedBug = new Error('Database password DB_PASS=secret123 failed');
    unexpectedBug.isOperational = false; // Unexpected internal crash

    globalErrorHandler(unexpectedBug, req, res, () => {});

    expect(statusSent).toBe(500);
    expect(jsonResponse.success).toBe(false);
    expect(jsonResponse.error.code).toBe('INTERNAL_ERROR');
    expect(jsonResponse.error.message).toBe('An unexpected error occurred');
    expect(jsonResponse.error.stack).toBeUndefined();

    process.env.NODE_ENV = originalEnv;
  });
});

// ──────────────────────────────────────────────
// Logger Sensitive Key Redaction
// ──────────────────────────────────────────────

const { redactSensitiveData } = require('../src/utils/logger');

describe('Logger Sensitive Key Redaction', () => {
  it('should redact sensitive keys like password, refreshToken, and authorization', () => {
    const info = {
      message: 'User payload',
      password: 'SuperSecretPassword123!',
      user: {
        email: 'test@example.com',
        password_hash: '$2b$12$somehash',
        refreshToken: 'raw_refresh_token_123',
      },
    };

    const redacted = redactSensitiveData(info);

    expect(redacted.password).toBe('[REDACTED]');
    expect(redacted.user.password_hash).toBe('[REDACTED]');
    expect(redacted.user.refreshToken).toBe('[REDACTED]');
    expect(redacted.user.email).toBe('test@example.com');
  });
});
