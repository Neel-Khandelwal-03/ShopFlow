-- ============================================================
-- Migration 006: refresh_tokens table
-- ============================================================
-- We store refresh tokens in the database to support:
--   1. Token rotation  — invalidate the old token on every refresh
--   2. Token revocation — logout invalidates the token immediately
--   3. Replay detection — if a stolen token is used twice, we can detect it
--
-- Security: we store the SHA-256 HASH of the token, not the token itself.
-- If this table is ever leaked, the attacker still cannot use the hashes
-- (they cannot be reversed to the original token — same idea as password hashing).
-- ============================================================

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Cascade delete: if a user is deleted, all their refresh tokens go too.
  user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- SHA-256 hex digest of the raw refresh token (64 hex chars = 255 fits easily)
  token_hash VARCHAR(255) NOT NULL,

  -- When this token was issued (for auditing)
  expires_at TIMESTAMPTZ NOT NULL,

  -- NULL = active token. Set to NOW() on logout or rotation.
  -- We keep revoked tokens briefly to detect replay attacks:
  -- if someone tries to use a revoked token, we know the token was stolen
  -- and can immediately revoke ALL tokens for that user.
  revoked_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- token_hash must be unique — each issued token is distinct
  CONSTRAINT refresh_tokens_hash_unique UNIQUE (token_hash)
);

-- Index for fast lookup by hash during token validation
-- (the most frequent operation: every API request with a soon-expiring access token)
CREATE INDEX IF NOT EXISTS refresh_tokens_hash_idx
  ON refresh_tokens (token_hash)
  WHERE revoked_at IS NULL; -- Partial index: only index active tokens

-- Index to find all tokens for a user (needed for logout-all-devices)
CREATE INDEX IF NOT EXISTS refresh_tokens_user_id_idx
  ON refresh_tokens (user_id);

-- Index for the cleanup job that purges expired tokens
CREATE INDEX IF NOT EXISTS refresh_tokens_expires_at_idx
  ON refresh_tokens (expires_at)
  WHERE revoked_at IS NULL;
