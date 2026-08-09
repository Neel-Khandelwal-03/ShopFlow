-- ============================================================
-- Migration 008: inventory_adjustments audit trail table
-- ============================================================
-- This table records EVERY stock change — who made it, when,
-- why, what the stock was before, and what it became after.
--
-- Why a separate audit table instead of updating inventory in-place?
--   - inventory holds the CURRENT state (fast point-in-time lookups)
--   - inventory_adjustments holds the HISTORY (append-only log)
--   - This split is the "current state + event log" pattern, also
--     known as the basis of Event Sourcing.
--
-- At any point: inventory.quantity == SUM(inventory_adjustments.delta)
-- where all deltas for that product are applied from initial state 0.
--
-- audit_type values:
--   MANUAL_ADD      — admin manually adds stock (restock)
--   MANUAL_REMOVE   — admin manually removes stock (damage, shrinkage)
--   ORDER_RESERVE   — stock reserved when order is placed (Checkpoint 7)
--   ORDER_RELEASE   — reservation released when order is cancelled
--   ORDER_FULFILL   — stock actually decremented on shipment
-- ============================================================

CREATE TABLE IF NOT EXISTS inventory_adjustments (
  id           UUID         PRIMARY KEY DEFAULT gen_random_uuid(),

  product_id   UUID         NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  adjusted_by  UUID         NOT NULL REFERENCES users(id),

  -- delta: signed integer — positive = stock added, negative = stock removed.
  -- Using a single delta field rather than separate add/remove columns lets
  -- us SUM() deltas trivially to verify current inventory correctness.
  delta        INTEGER      NOT NULL,

  -- Snapshot of inventory BEFORE and AFTER this adjustment.
  -- Redundant with delta, but critical for auditing:
  -- if a bug causes wrong deltas, stock_before/stock_after let us catch it.
  stock_before INTEGER      NOT NULL,
  stock_after  INTEGER      NOT NULL,

  reason       VARCHAR(500) NOT NULL,

  -- What type of operation caused this change?
  adjustment_type VARCHAR(50) NOT NULL DEFAULT 'MANUAL_ADD'
    CHECK (adjustment_type IN (
      'MANUAL_ADD', 'MANUAL_REMOVE',
      'ORDER_RESERVE', 'ORDER_RELEASE', 'ORDER_FULFILL',
      'INITIAL_STOCK'
    )),

  -- Link to the order that triggered this change (for ORDER_* types).
  -- NULL for manual adjustments.
  order_id     UUID         REFERENCES orders(id) ON DELETE SET NULL,

  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── Indexes ────────────────────────────────────────────────────
-- Primary use case: admin views adjustment history for a product
CREATE INDEX IF NOT EXISTS inv_adj_product_id_idx
  ON inventory_adjustments (product_id, created_at DESC);

-- Secondary: view all adjustments made by a specific admin user
CREATE INDEX IF NOT EXISTS inv_adj_adjusted_by_idx
  ON inventory_adjustments (adjusted_by, created_at DESC);
