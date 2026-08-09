/**
 * utils/tokens.js — JWT and Refresh Token Utilities
 *
 * Centralizes all token creation and verification in one place.
 * No business logic here — just pure token mechanics.
 *
 * Two-token strategy:
 *   Access token  — JWT, short-lived (15m), stateless, sent in Authorization header
 *   Refresh token — random 40 bytes, long-lived (7d), stored in DB as SHA-256 hash,
 *                   sent as httpOnly cookie
 *
 * Why not JWT for refresh tokens?
 *   JWTs are self-contained — you cannot revoke them before they expire.
 *   A random token stored in the DB can be revoked instantly (logout, theft detection).
 */

'use strict';

const jwt    = require('jsonwebtoken');
const crypto = require('crypto');

const ACCESS_SECRET       = process.env.JWT_ACCESS_SECRET;
const ACCESS_EXPIRY       = process.env.JWT_ACCESS_EXPIRES_IN  || '15m';
const REFRESH_EXPIRY_DAYS = parseInt(process.env.JWT_REFRESH_EXPIRY_DAYS) || 7;

// ──────────────────────────────────────────────
// Access token — JWT
// ──────────────────────────────────────────────

/**
 * generateAccessToken(userId, role)
 *
 * Payload is intentionally minimal:
 *   sub  — the user's UUID (standard JWT "subject" claim)
 *   role — USER or ADMIN (avoids a DB lookup on every request)
 *
 * We deliberately omit name, email, etc. — those change and the token
 * would be stale until it expires. DB lookups for profile data are fine
 * when you need fresh data.
 */
function generateAccessToken(userId, role) {
  if (!ACCESS_SECRET) {
    throw new Error('JWT_ACCESS_SECRET environment variable is not set');
  }
  return jwt.sign(
    { sub: userId, role },
    ACCESS_SECRET,
    {
      expiresIn: ACCESS_EXPIRY,
      issuer:    'shopflow-api',
      audience:  'shopflow-client',
    }
  );
}

/**
 * verifyAccessToken(token)
 * Returns the decoded payload or throws a JsonWebTokenError / TokenExpiredError.
 * The caller is responsible for handling the specific error type.
 */
function verifyAccessToken(token) {
  if (!ACCESS_SECRET) {
    throw new Error('JWT_ACCESS_SECRET environment variable is not set');
  }
  return jwt.verify(token, ACCESS_SECRET, {
    issuer:   'shopflow-api',
    audience: 'shopflow-client',
  });
}

// ──────────────────────────────────────────────
// Refresh token — random bytes
// ──────────────────────────────────────────────

/**
 * generateRefreshToken()
 * Returns a cryptographically random 80-character hex string.
 * 40 bytes = 320 bits of entropy — computationally impossible to guess.
 */
function generateRefreshToken() {
  return crypto.randomBytes(40).toString('hex');
}

/**
 * hashRefreshToken(token)
 * Returns the SHA-256 hex digest of the raw refresh token.
 * This is what we store in the database.
 *
 * Why hash? If the refresh_tokens table is leaked (SQL injection, backup),
 * the attacker gets hashes — not usable tokens. Same principle as password hashing,
 * but SHA-256 is sufficient here because refresh tokens already have 320 bits
 * of entropy (unlike passwords which have low entropy from human choice).
 */
function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * getRefreshTokenExpiry()
 * Returns a Date object N days from now. Stored in the DB with the token.
 */
function getRefreshTokenExpiry() {
  const date = new Date();
  date.setDate(date.getDate() + REFRESH_EXPIRY_DAYS);
  return date;
}

module.exports = {
  generateAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  getRefreshTokenExpiry,
  REFRESH_EXPIRY_DAYS,
};
