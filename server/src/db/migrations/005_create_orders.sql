-- ============================================================
-- Migration 005: orders and order_items tables
-- ============================================================

-- ──────────────────────────────────────────────
-- orders
-- ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS orders (
  id           UUID           PRIMARY KEY DEFAULT gen_random_uuid(),

  -- ON DELETE RESTRICT: you cannot delete a user who has orders.
  -- This protects the order history / financial record.
  -- (Contrast with carts which use CASCADE — carts are ephemeral;
  --  orders are permanent financial records.)
  user_id      UUID           NOT NULL REFERENCES users(id) ON DELETE RESTRICT,

  -- Valid order statuses enforced by CHECK constraint.
  -- State machine transitions are enforced in application code (service layer)
  -- but the CHECK ensures no invalid status ever reaches the DB.
  status       VARCHAR(20)    NOT NULL DEFAULT 'PENDING'
               CHECK (status IN ('PENDING','CONFIRMED','PROCESSING','SHIPPED','DELIVERED','CANCELLED')),

  -- NUMERIC(12, 2) to accommodate large order totals accurately.
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),

  created_at   TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE TRIGGER orders_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ──────────────────────────────────────────────
-- order_items
-- ──────────────────────────────────────────────
-- Critical design decision: unit_price stores the price AT TIME OF PURCHASE.
--
-- Why not just JOIN with products.price?
-- Product prices change over time. If we relied on the current price,
-- a customer who paid $50 for a product three months ago would see a
-- different amount if the price changed to $75 today.
-- Storing unit_price creates an immutable financial record.
-- This is also why accountants call it a "snapshot" price.

CREATE TABLE IF NOT EXISTS order_items (
  id         UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id   UUID           NOT NULL REFERENCES orders(id) ON DELETE CASCADE,

  -- ON DELETE RESTRICT: cannot delete a product that is in an order.
  -- The order is a historical financial record — its items must remain intact.
  product_id UUID           NOT NULL REFERENCES products(id) ON DELETE RESTRICT,

  quantity   INTEGER        NOT NULL CHECK (quantity > 0),

  -- Price captured at the moment the order was placed
  unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),

  -- A product appears at most once per order (quantities are aggregated)
  CONSTRAINT order_items_order_product_unique UNIQUE (order_id, product_id)
);
