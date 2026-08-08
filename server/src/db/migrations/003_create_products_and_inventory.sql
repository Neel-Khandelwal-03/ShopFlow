-- ============================================================
-- Migration 003: products and inventory tables
-- ============================================================
-- These two tables are created together because inventory has a
-- 1:1 relationship with products and cannot exist without a product.
-- ============================================================

-- ──────────────────────────────────────────────
-- products
-- ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS products (
  id          UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(255)   NOT NULL,
  description TEXT,

  -- NUMERIC(10, 2): exact decimal arithmetic, not floating point.
  -- NEVER use FLOAT for money — floating point can produce results like
  -- $9.999999999 instead of $10.00. NUMERIC stores exact values.
  price       NUMERIC(10, 2) NOT NULL CHECK (price >= 0),

  category    VARCHAR(100)   NOT NULL,
  image_url   TEXT,

  -- Soft delete: instead of destroying product records (which would
  -- break order history foreign keys), we flag them inactive.
  -- Active-only products shown to users; inactive hidden from catalog.
  is_active   BOOLEAN        NOT NULL DEFAULT TRUE,

  created_at  TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE TRIGGER products_updated_at
  BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ──────────────────────────────────────────────
-- inventory
-- ──────────────────────────────────────────────
-- Separating inventory from products follows the Single Responsibility
-- Principle at the database level. Inventory changes very frequently
-- (every order, every restock). Products change rarely. Keeping them
-- separate avoids lock contention on the products table.
--
-- quantity          = total units physically in stock
-- reserved_quantity = units claimed by PENDING/CONFIRMED orders
-- available         = quantity - reserved_quantity (computed, not stored)

CREATE TABLE IF NOT EXISTS inventory (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

  -- ON DELETE CASCADE: if a product is deleted, its inventory record
  -- is automatically deleted too. No orphaned inventory rows.
  product_id        UUID        NOT NULL REFERENCES products(id) ON DELETE CASCADE,

  quantity          INTEGER     NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reserved_quantity INTEGER     NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),

  -- Database-enforced invariant: you cannot reserve more than you have.
  -- Even if the application has a bug, the DB will reject it.
  CONSTRAINT inventory_reserved_lte_quantity
    CHECK (reserved_quantity <= quantity),

  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- One inventory record per product (1:1 relationship)
  CONSTRAINT inventory_product_id_unique UNIQUE (product_id)
);

CREATE TRIGGER inventory_updated_at
  BEFORE UPDATE ON inventory
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
