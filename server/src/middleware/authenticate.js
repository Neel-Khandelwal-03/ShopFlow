/**
 * middleware/authenticate.js — JWT Authentication & RBAC Middleware
 *
 * authenticate     — Requires a valid Bearer token. Attaches req.user.
 * requireRole(...) — Role-based access control guard (used after authenticate).
 * optionalAuthenticate — Attaches user if token present; continues if not.
 *
 * Why stateless JWT for access tokens?
 *   Every API request is verified locally (no DB lookup). Scales horizontally
 *   with zero inter-service coordination. The trade-off is you can't revoke
 *   an access token before it expires — that's why access tokens are SHORT (15m).
 *   Refresh tokens (long-lived) are stored in the DB and CAN be revoked.
 */

'use strict';

const { verifyAccessToken } = require('../utils/tokens');
const { AppError }          = require('./errorHandler');

// ──────────────────────────────────────────────
// authenticate — Required authentication
// ──────────────────────────────────────────────

/**
 * authenticate(req, res, next)
 *
 * Expects: Authorization: Bearer <access_token>
 *
 * On success: attaches req.user = { id, role } and calls next()
 * On failure: passes AppError to the error handler (401)
 *
 * We store ONLY id and role on req.user — not name, email, etc.
 * For profile data, the controller must query the DB with req.user.id.
 * This prevents stale data (e.g., user changed email but old JWT still valid).
 */
async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(
        'Access token required. Include Authorization: Bearer <token> header.',
        401,
        'NO_ACCESS_TOKEN'
      );
    }

    const token = authHeader.slice(7); // Strip "Bearer " prefix

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch (jwtErr) {
      if (jwtErr.name === 'TokenExpiredError') {
        throw new AppError('Access token has expired', 401, 'TOKEN_EXPIRED');
      }
      throw new AppError('Invalid access token', 401, 'INVALID_ACCESS_TOKEN');
    }

    // Check if access token has been explicitly revoked via logout/security event
    const cacheService = require('../services/cache.service');
    const isRevoked    = await cacheService.isTokenRevoked(token);
    if (isRevoked) {
      throw new AppError('Access token has been revoked', 401, 'TOKEN_REVOKED');
    }

    // Attach decoded identity to the request object
    req.user = {
      id:   payload.sub,
      role: payload.role,
    };

    next();
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────
// requireRole — RBAC guard (use after authenticate)
// ──────────────────────────────────────────────

/**
 * requireRole('ADMIN') or requireRole('ADMIN', 'USER')
 *
 * Usage:
 *   router.delete('/products/:id', authenticate, requireRole('ADMIN'), handler)
 *
 * The separation of authenticate and requireRole is intentional:
 *   - authenticate is "who are you?"
 *   - requireRole is "are you allowed?"
 *   They can be mixed independently (e.g., some routes check role, some don't).
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      // Developer error: requireRole used without authenticate upstream
      return next(new AppError('Authentication required', 401, 'UNAUTHENTICATED'));
    }
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError(
          `Access denied. Required role: ${roles.join(' or ')}`,
          403,
          'FORBIDDEN'
        )
      );
    }
    next();
  };
}

// ──────────────────────────────────────────────
// optionalAuthenticate — Soft authentication
// ──────────────────────────────────────────────

/**
 * optionalAuthenticate(req, res, next)
 *
 * Used on public routes that behave differently for logged-in users.
 * Example: GET /products — guests see list, authenticated users see personalized results.
 *
 * If token is absent or invalid, req.user is simply not set (no error).
 */
async function optionalAuthenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(); // No token — continue as guest
  }
  // Has a token — run full authentication (will error if token is malformed)
  return authenticate(req, res, next);
}

module.exports = { authenticate, requireRole, optionalAuthenticate };
