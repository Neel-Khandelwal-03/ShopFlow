-- ============================================================
-- Migration 004: carts and cart_items tables
-- ============================================================

-- ──────────────────────────────────────────────
-- carts
-- ──────────────────────────────────────────────
-- One cart per user. The cart is created lazily when the user first
-- adds an item — no cart record is needed until the user acts.

CREATE TABLE IF NOT EXISTS carts (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

  -- ON DELETE CASCADE: user deleted → cart deleted → cart_items deleted.
  -- The cascade propagates automatically through the FK chain.
  user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Enforce the one-cart-per-user invariant at the database level.
  CONSTRAINT carts_user_id_unique UNIQUE (user_id)
);

CREATE TRIGGER carts_updated_at
  BEFORE UPDATE ON carts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ──────────────────────────────────────────────
-- cart_items
-- ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS cart_items (
  id         UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id    UUID    NOT NULL REFERENCES carts(id) ON DELETE CASCADE,

  -- ON DELETE CASCADE: product deleted → cart items for that product removed.
  -- In practice we use soft deletes on products, so this rarely fires,
  -- but the constraint ensures referential integrity.
  product_id UUID    NOT NULL REFERENCES products(id) ON DELETE CASCADE,

  -- quantity must be at least 1 — zero-quantity items are removed, not zeroed.
  quantity   INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),

  -- A product can appear only once per cart. To increase quantity,
  -- UPDATE the existing row — don't INSERT a duplicate.
  CONSTRAINT cart_items_cart_product_unique UNIQUE (cart_id, product_id)
);

-- No updated_at on cart_items — we replace the row on quantity change.
-- The parent cart's updated_at is bumped instead.
