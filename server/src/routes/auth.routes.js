/**
 * routes/auth.routes.js — Authentication Routes
 *
 * POST   /api/auth/register — Create account
 * POST   /api/auth/login    — Sign in
 * POST   /api/auth/refresh  — Rotate refresh token → new access token
 * POST   /api/auth/logout   — Revoke refresh token
 * GET    /api/auth/me       — Get current user (requires access token)
 *
 * Rate limiting strategy:
 *   Global limiter: 100 req / 15min (applied in app.js for all routes)
 *   Auth limiter:   20  req / 15min (register, refresh, logout)
 *   Login limiter:  10  req / 15min (stricter — brute force target)
 *
 * Why separate login and auth limiters?
 * Login is the highest-value brute-force target — an attacker
 * tries thousands of passwords for a known email. We apply the tightest
 * limit there while allowing normal activity on other auth endpoints.
 */

'use strict';

const express   = require('express');
const rateLimit = require('express-rate-limit');
const router    = express.Router();

const authController = require('../controllers/auth.controller');
const { validate }   = require('../middleware/validate');
const { authenticate } = require('../middleware/authenticate');

// ──────────────────────────────────────────────
// Rate limiters
// ──────────────────────────────────────────────

const makeAuthLimiter = (max, message) =>
  rateLimit({
    windowMs:       15 * 60 * 1000, // 15 minutes
    max,
    standardHeaders: true,
    legacyHeaders:   false,
    message: {
      success: false,
      error: {
        code:    'RATE_LIMIT_EXCEEDED',
        message,
      },
    },
  });

const authLimiter  = makeAuthLimiter(20, 'Too many requests. Please wait 15 minutes.');
const loginLimiter = makeAuthLimiter(10, 'Too many login attempts. Please wait 15 minutes.');

// ──────────────────────────────────────────────
// Routes
// ──────────────────────────────────────────────

// Register: validate body → create user + issue tokens
router.post('/register', authLimiter, validate('register'), authController.register);

// Login: validate body → verify credentials → issue tokens
router.post('/login', loginLimiter, validate('login'), authController.login);

// Refresh: read cookie → rotate token → issue new access token
// No body validation needed — token comes from the cookie
router.post('/refresh', authLimiter, authController.refreshToken);

// Logout: revoke refresh token → clear cookie
router.post('/logout', authController.logout);

// Me: requires valid access token in Authorization header
router.get('/me', authenticate, authController.me);

// Update Profile: requires valid access token
router.patch('/me', authenticate, validate('updateProfile'), authController.updateProfile);

module.exports = router;
