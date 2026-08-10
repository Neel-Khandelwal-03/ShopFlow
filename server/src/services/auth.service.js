/**
 * services/auth.service.js — Authentication Business Logic
 *
 * This layer is responsible for ALL authentication decisions.
 * Controllers are thin — they only handle HTTP (request/response).
 * Services handle business rules — they are HTTP-agnostic and testable.
 *
 * Functions:
 *   register  — Create account, issue tokens
 *   login     — Verify credentials, issue tokens
 *   refresh   — Rotate refresh token, issue new access token
 *   logout    — Revoke refresh token
 *
 * Security patterns implemented here:
 *   - Timing-safe password comparison (prevents user enumeration via timing)
 *   - Refresh token rotation (every refresh issues a new refresh token)
 *   - Replay detection (revoked token reuse → revoke ALL user tokens)
 *   - SHA-256 hashing of refresh tokens at rest
 */

'use strict';

const bcrypt = require('bcrypt');
const db     = require('../db');
const { AppError } = require('../middleware/errorHandler');
const tokens = require('../utils/tokens');
const logger = require('../utils/logger');

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS) || 12;

// ──────────────────────────────────────────────
// register
// ──────────────────────────────────────────────

async function register({ name, email, password }) {
  // Check for duplicate email (case-insensitive)
  const existing = await db.query(
    'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
    [email]
  );
  if (existing.rows.length > 0) {
    throw new AppError('An account with this email already exists', 409, 'EMAIL_TAKEN');
  }

  // Hash password before storing.
  // bcrypt internally handles salt generation. NEVER store plaintext or MD5 passwords.
  // 12 rounds = ~250ms on modern hardware — expensive enough to deter brute force,
  // fast enough for normal usage.
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const { rows: [user] } = await db.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'USER')
     RETURNING id, name, email, role, created_at`,
    [name, email.toLowerCase(), passwordHash]
  );

  const { accessToken, refreshToken } = await issueTokenPair(user.id, user.role);

  logger.info('User registered', { userId: user.id }); // Never log email in prod — PII

  // Enqueue async welcome email after DB transaction succeeds
  const { enqueueWelcomeEmail } = require('../jobs/queues');
  enqueueWelcomeEmail({ userId: user.id, email: user.email, name: user.name }).catch((err) => {
    logger.warn('Failed to dispatch welcome email job', { message: err.message });
  });

  return { user, accessToken, refreshToken };
}

// ──────────────────────────────────────────────
// login
// ──────────────────────────────────────────────

async function login({ email, password }) {
  const { rows: [user] } = await db.query(
    `SELECT id, name, email, password_hash, role
     FROM users
     WHERE LOWER(email) = LOWER($1)`,
    [email]
  );

  // Timing-safe authentication pattern:
  //
  // Naive implementation:
  //   if (!user) return 401;      // Fast — attacker can detect this
  //   if (!bcrypt.compare(...))   // Slow — timing difference leaks user existence
  //
  // Correct pattern: ALWAYS run bcrypt.compare, even for non-existent users.
  // bcrypt.compare against a dummy hash takes the same time as a real comparison.
  // This prevents "user enumeration via timing attacks".
  const DUMMY_HASH = '$2b$12$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const hashToCompare = user ? user.password_hash : DUMMY_HASH;
  const passwordValid = await bcrypt.compare(password, hashToCompare);

  if (!user || !passwordValid) {
    // Same error message whether user doesn't exist OR password is wrong.
    // Telling the client "user not found" leaks account existence information.
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const { accessToken, refreshToken } = await issueTokenPair(user.id, user.role);

  logger.info('User logged in', { userId: user.id });

  // Strip password_hash before returning
  const safeUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };

  return { user: safeUser, accessToken, refreshToken };
}

// ──────────────────────────────────────────────
// refresh
// ──────────────────────────────────────────────

async function refresh(rawRefreshToken) {
  if (!rawRefreshToken) {
    throw new AppError('Refresh token required', 401, 'NO_REFRESH_TOKEN');
  }

  const tokenHash = tokens.hashRefreshToken(rawRefreshToken);

  const { rows: [record] } = await db.query(
    `SELECT
       rt.id,
       rt.user_id,
       rt.expires_at,
       rt.revoked_at,
       u.id    AS uid,
       u.name,
       u.email,
       u.role
     FROM refresh_tokens rt
     JOIN users u ON u.id = rt.user_id
     WHERE rt.token_hash = $1`,
    [tokenHash]
  );

  // Token not found in DB at all
  if (!record) {
    throw new AppError('Invalid refresh token', 401, 'INVALID_REFRESH_TOKEN');
  }

  // ── Replay attack detection ────────────────────────────────────────────────
  // If a token that was already revoked is being presented again, two things
  // could have happened:
  //   1. Normal client bug (unlikely — the client should discard old tokens)
  //   2. Token was stolen and both legitimate user and attacker are trying to use it
  //
  // Response: revoke ALL tokens for this user, forcing a full re-login.
  // This is the "nuclear option" — it secures the account at the cost of UX.
  if (record.revoked_at) {
    logger.warn('Revoked refresh token reused — possible token theft, revoking all user tokens', {
      userId: record.user_id,
    });
    await db.query(
      'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
      [record.user_id]
    );
    throw new AppError(
      'Security alert: refresh token was reused. Please log in again.',
      401,
      'TOKEN_REUSE_DETECTED'
    );
  }

  // Token expired (different from revoked — no security concern, just expired)
  if (new Date(record.expires_at) < new Date()) {
    throw new AppError('Refresh token has expired. Please log in again.', 401, 'TOKEN_EXPIRED');
  }

  // ── Rotation: revoke old token, issue new pair ─────────────────────────────
  // Every successful refresh invalidates the old refresh token.
  // If the old token is ever seen again (replay), we know it was stolen.
  await db.query(
    'UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1',
    [record.id]
  );

  const user = {
    id:    record.uid,
    name:  record.name,
    email: record.email,
    role:  record.role,
  };

  const { accessToken, refreshToken } = await issueTokenPair(user.id, user.role);

  logger.info('Tokens refreshed', { userId: user.id });

  return { user, accessToken, refreshToken };
}

// ──────────────────────────────────────────────
// logout
// ──────────────────────────────────────────────

async function logout(rawRefreshToken, accessToken = null) {
  const cacheService = require('./cache.service');

  if (accessToken) {
    await cacheService.revokeToken(accessToken, cacheService.TTL.ACCESS_TOKEN);
  }

  if (!rawRefreshToken) return; // Already logged out — idempotent

  const tokenHash = tokens.hashRefreshToken(rawRefreshToken);

  await db.query(
    'UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL',
    [tokenHash]
  );
}

// ──────────────────────────────────────────────
// Internal helper: issue a new access + refresh token pair
// ──────────────────────────────────────────────

async function issueTokenPair(userId, role) {
  const accessToken     = tokens.generateAccessToken(userId, role);
  const rawRefreshToken = tokens.generateRefreshToken();
  const tokenHash       = tokens.hashRefreshToken(rawRefreshToken);
  const expiresAt       = tokens.getRefreshTokenExpiry();

  await db.query(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [userId, tokenHash, expiresAt]
  );

  return { accessToken, refreshToken: rawRefreshToken };
}

// ──────────────────────────────────────────────
// updateProfile
// ──────────────────────────────────────────────

async function updateProfile({ userId, name, email }) {
  if (email) {
    const existing = await db.query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id != $2',
      [email, userId]
    );
    if (existing.rows.length > 0) {
      throw new AppError('An account with this email already exists', 409, 'EMAIL_TAKEN');
    }
  }

  const fields = [];
  const values = [];
  let idx = 1;

  if (name) {
    fields.push(`name = $${idx++}`);
    values.push(name);
  }

  if (email) {
    fields.push(`email = $${idx++}`);
    values.push(email.toLowerCase());
  }

  if (fields.length === 0) {
    throw new AppError('At least one field (name or email) is required to update profile', 400, 'VALIDATION_ERROR');
  }

  values.push(userId);
  const query = `
    UPDATE users
    SET ${fields.join(', ')}
    WHERE id = $${idx}
    RETURNING id, name, email, role, created_at
  `;

  const { rows: [user] } = await db.query(query, values);
  return user;
}

module.exports = { register, login, refresh, logout, updateProfile };
