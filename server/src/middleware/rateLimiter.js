/**
 * rateLimiter.js — Request Rate Limiting
 *
 * Rate limiting protects the server from:
 *  - Brute force attacks (especially on auth endpoints)
 *  - Denial of Service (DoS) by overwhelming the server with requests
 *  - API abuse
 *
 * We define multiple limiters:
 *  1. globalRateLimiter  — all routes (generous limit)
 *  2. authRateLimiter    — login/register (strict, anti-brute-force)
 *
 * Engineering note: express-rate-limit stores counters in memory by default.
 * In a multi-instance production deployment, you'd use a Redis store
 * (rate-limit-redis) so all instances share the same counter.
 */

'use strict';

const rateLimit = require('express-rate-limit');

// ──────────────────────────────────────────────
// Global limiter — applied to all routes
// ──────────────────────────────────────────────

const globalRateLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,               // 100 req/window
  standardHeaders: true,  // Return rate limit info in RateLimit-* headers
  legacyHeaders: false,   // Disable X-RateLimit-* headers (deprecated)
  message: {
    success: false,
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests. Please try again later.',
    },
  },
  handler: (req, res, next, options) => {
    res.status(429).json(options.message);
  },
});

// ──────────────────────────────────────────────
// Auth limiter — stricter limit for auth routes
// ──────────────────────────────────────────────

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.AUTH_RATE_LIMIT_MAX) || 10, // Only 10 auth attempts per window
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'TOO_MANY_AUTH_ATTEMPTS',
      message: 'Too many authentication attempts. Please try again in 15 minutes.',
    },
  },
  handler: (req, res, next, options) => {
    res.status(429).json(options.message);
  },
});

// ──────────────────────────────────────────────
// Write limiter — limit sensitive state mutations
// ──────────────────────────────────────────────

const writeRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.WRITE_RATE_LIMIT_MAX) || 30, // Max 30 writes per 15 min
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'TOO_MANY_WRITE_REQUESTS',
      message: 'Write request limit exceeded. Please try again later.',
    },
  },
  handler: (req, res, next, options) => {
    res.status(429).json(options.message);
  },
});

module.exports = { globalRateLimiter, authRateLimiter, writeRateLimiter };
