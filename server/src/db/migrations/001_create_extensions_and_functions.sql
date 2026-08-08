-- ============================================================
-- Migration 001: Extensions and Shared Functions
-- ============================================================
-- Why pgcrypto / gen_random_uuid()?
--   UUIDs as primary keys eliminate sequential ID enumeration attacks
--   (attackers can't guess /api/orders/1, /api/orders/2, ...).
--   gen_random_uuid() produces cryptographically random UUIDs v4.
--   In PostgreSQL 14+ this is available via the built-in function
--   without the pgcrypto extension, but we enable it for compatibility.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ──────────────────────────────────────────────
-- Shared trigger function: auto-update updated_at
-- ──────────────────────────────────────────────
-- Instead of updating updated_at manually in every UPDATE statement,
-- we attach this trigger to every table that has an updated_at column.
-- The trigger fires BEFORE each UPDATE and sets the column automatically.

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
