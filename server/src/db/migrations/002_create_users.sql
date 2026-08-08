-- ============================================================
-- Migration 002: users table
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id            UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  name          VARCHAR(100)  NOT NULL,
  email         VARCHAR(255)  NOT NULL,
  password_hash VARCHAR(255)  NOT NULL,

  -- Role-based access control.
  -- CHECK constraint enforces valid values at the database level —
  -- even if the application has a bug, the DB rejects invalid roles.
  role          VARCHAR(10)   NOT NULL DEFAULT 'USER'
                              CHECK (role IN ('USER', 'ADMIN')),

  created_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW(),

  -- Email must be globally unique (one account per email address).
  -- This also creates a B-tree index on email, which makes
  -- "SELECT * FROM users WHERE email = $1" fast (used during login).
  CONSTRAINT users_email_unique UNIQUE (email)
);

-- Auto-update updated_at on every row change
CREATE TRIGGER users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Lowercase email index for case-insensitive lookup
-- ("User@Example.com" and "user@example.com" should be the same account)
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx
  ON users (LOWER(email));
