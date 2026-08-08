-- ============================================================
-- Migration 007: Performance Indexes
-- ============================================================
-- Indexes are B-tree structures that make lookups fast at the cost of
-- slightly slower writes (the index must be updated on INSERT/UPDATE/DELETE).
-- Rule of thumb: index columns used in WHERE, JOIN ON, and ORDER BY clauses.
--
-- PostgreSQL automatically creates indexes for PRIMARY KEY and UNIQUE constraints.
-- This file adds ADDITIONAL indexes for frequent query patterns.
-- ============================================================

-- ──────────────────────────────────────────────
-- products indexes
-- ──────────────────────────────────────────────

-- Category filter: GET /api/products?category=electronics
-- Without this index, every query scans all products rows.
CREATE INDEX IF NOT EXISTS products_category_idx
  ON products (category)
  WHERE is_active = TRUE; -- Partial index: only index active products

-- Price range filter: GET /api/products?minPrice=100&maxPrice=500
CREATE INDEX IF NOT EXISTS products_price_idx
  ON products (price)
  WHERE is_active = TRUE;

-- Full text search on product name.
-- to_tsvector converts a string into a searchable "document" of lexemes.
-- GIN index is optimized for full-text search lookups.
-- Example: search=wireless will match "Wireless Headphones" and "Wireless Mouse".
CREATE INDEX IF NOT EXISTS products_name_fts_idx
  ON products USING GIN (to_tsvector('english', name))
  WHERE is_active = TRUE;

-- created_at for "sort by newest"
CREATE INDEX IF NOT EXISTS products_created_at_idx
  ON products (created_at DESC)
  WHERE is_active = TRUE;

-- ──────────────────────────────────────────────
-- orders indexes
-- ──────────────────────────────────────────────

-- User order history: GET /api/orders (filtered by authenticated user)
CREATE INDEX IF NOT EXISTS orders_user_id_idx
  ON orders (user_id);

-- Admin order management: filter by status
CREATE INDEX IF NOT EXISTS orders_status_idx
  ON orders (status);

-- Recent orders dashboard: ORDER BY created_at DESC
CREATE INDEX IF NOT EXISTS orders_created_at_idx
  ON orders (created_at DESC);

-- Composite index for common admin query: orders by user + sorted by date
CREATE INDEX IF NOT EXISTS orders_user_id_created_at_idx
  ON orders (user_id, created_at DESC);

-- ──────────────────────────────────────────────
-- order_items indexes
-- ──────────────────────────────────────────────

-- Fetch all items for an order
CREATE INDEX IF NOT EXISTS order_items_order_id_idx
  ON order_items (order_id);

-- ──────────────────────────────────────────────
-- cart_items indexes
-- ──────────────────────────────────────────────

-- Fetch cart contents by cart_id
CREATE INDEX IF NOT EXISTS cart_items_cart_id_idx
  ON cart_items (cart_id);
