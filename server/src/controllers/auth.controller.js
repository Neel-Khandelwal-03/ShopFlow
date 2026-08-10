/**
 * controllers/auth.controller.js — Authentication HTTP Layer
 *
 * Controllers are intentionally thin:
 *   1. Extract request data
 *   2. Call service
 *   3. Set cookie
 *   4. Send response
 *
 * All business logic lives in auth.service.js.
 * Error handling is delegated to next(err) → globalErrorHandler.
 *
 * Refresh token cookie strategy:
 *   - httpOnly:   Cannot be read by JavaScript — blocks XSS token theft
 *   - secure:     HTTPS only in production — blocks network interception
 *   - sameSite:   'strict' blocks CSRF — cookie not sent on cross-site requests
 *   - path:       '/api/auth' — only sent on auth routes, not every request
 *
 * Access token is returned in the response BODY (not a cookie) so the
 * client can read it and attach it to API request headers.
 * Access tokens are short-lived (15m) so XSS impact is limited.
 */

'use strict';

const authService = require('../services/auth.service');

const COOKIE_NAME = 'shopflow_refresh';

function getCookieOptions() {
  return {
    httpOnly: true,
    secure:   process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge:   7 * 24 * 60 * 60 * 1000, // 7 days in milliseconds
    path:     '/api/auth', // Only sent for auth routes
  };
}

// ──────────────────────────────────────────────
// POST /api/auth/register
// ──────────────────────────────────────────────

async function register(req, res, next) {
  try {
    const { user, accessToken, refreshToken } = await authService.register(req.body);

    res.cookie(COOKIE_NAME, refreshToken, getCookieOptions());

    res.status(201).json({
      success: true,
      data: {
        user,
        accessToken,
        expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
      },
    });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────
// POST /api/auth/login
// ──────────────────────────────────────────────

async function login(req, res, next) {
  try {
    const { user, accessToken, refreshToken } = await authService.login(req.body);

    res.cookie(COOKIE_NAME, refreshToken, getCookieOptions());

    res.status(200).json({
      success: true,
      data: {
        user,
        accessToken,
        expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
      },
    });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────
// POST /api/auth/refresh
// ──────────────────────────────────────────────

async function refreshToken(req, res, next) {
  try {
    const rawRefreshToken = req.cookies[COOKIE_NAME];
    const { user, accessToken, refreshToken } = await authService.refresh(rawRefreshToken);

    // Rotate cookie — set new refresh token, old one is now revoked in DB
    res.cookie(COOKIE_NAME, refreshToken, getCookieOptions());

    res.status(200).json({
      success: true,
      data: {
        user,
        accessToken,
        expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
      },
    });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────
// POST /api/auth/logout
// ──────────────────────────────────────────────

async function logout(req, res, next) {
  try {
    const rawRefreshToken = req.cookies[COOKIE_NAME];

    let accessToken = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      accessToken = authHeader.slice(7);
    }

    await authService.logout(rawRefreshToken, accessToken);

    // Clear the cookie on the client
    res.clearCookie(COOKIE_NAME, { path: '/api/auth' });

    res.status(200).json({
      success: true,
      data: { message: 'Logged out successfully' },
    });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────
// GET /api/auth/me — Requires authentication
// ──────────────────────────────────────────────

async function me(req, res, next) {
  try {
    // req.user is populated by the authenticate middleware
    // We do a DB lookup here to get fresh, complete user data
    // (JWT payload only contains id and role)
    const db = require('../db');
    const { rows: [user] } = await db.query(
      'SELECT id, name, email, role, created_at FROM users WHERE id = $1',
      [req.user.id]
    );

    if (!user) {
      // User was deleted after the JWT was issued — rare but possible
      return next(require('../middleware/errorHandler').AppError('User not found', 404, 'USER_NOT_FOUND'));
    }

    res.status(200).json({
      success: true,
      data: { user },
    });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────
// PATCH /api/auth/me — Requires authentication
// ──────────────────────────────────────────────

async function updateProfile(req, res, next) {
  try {
    const user = await authService.updateProfile({
      userId: req.user.id,
      name:   req.body.name,
      email:  req.body.email,
    });

    res.status(200).json({
      success: true,
      data: { user },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { register, login, refreshToken, logout, me, updateProfile };
