/**
 * services/inventory.service.js — Inventory Business Logic
 *
 * The most critical service in the system from a concurrency standpoint.
 *
 * Key pattern: SELECT FOR UPDATE
 *   When adjusting stock, we must LOCK the inventory row before reading it.
 *   Without the lock, two concurrent transactions can both read quantity=10,
 *   both decide -8 is fine, and write 2 and 2 — leaving quantity at 2 instead
 *   of blocking the second adjustment (which would have left 2 - 8 = invalid).
 *
 *   SELECT FOR UPDATE tells PostgreSQL: "I'm about to modify this row.
 *   Nobody else can read-and-modify it until I COMMIT or ROLLBACK."
 *   The second transaction's SELECT FOR UPDATE BLOCKS until the first commits.
 *
 * The lock scope is per-product:
 *   Two admins adjusting DIFFERENT products don't block each other.
 *   Two admins adjusting the SAME product do.
 *   This is row-level locking — fine-grained and efficient.
 *
 * Functions:
 *   adjustStock       — atomic stock change with audit trail (SELECT FOR UPDATE)
 *   getInventory      — current stock levels for one product
 *   listInventory     — paginated inventory table (admin dashboard)
 *   getLowStockAlerts — products below a threshold
 *   getAdjustmentHistory — audit trail for one product
 */

'use strict';

const db           = require('../db');
const cacheService = require('./cache.service');
const { AppError }  = require('../middleware/errorHandler');
const logger       = require('../utils/logger');

// Default low-stock threshold (can be overridden per-request)
const DEFAULT_LOW_STOCK_THRESHOLD = 10;

// ──────────────────────────────────────────────
// adjustStock — the core of this checkpoint
// ──────────────────────────────────────────────

/**
 * adjustStock({ productId, delta, reason, adjustedBy, adjustmentType })
 *
 * @param {string}  productId      — UUID of the product
 * @param {number}  delta          — signed integer: +N adds stock, -N removes stock
 * @param {string}  reason         — human-readable explanation for the audit trail
 * @param {string}  adjustedBy     — UUID of the admin performing the adjustment
 * @param {string}  adjustmentType — 'MANUAL_ADD' | 'MANUAL_REMOVE' | ...
 *
 * Critical concurrency flow:
 *
 *   T1 (Admin A, -8 units)      T2 (Admin B, -5 units, same product)
 *   ─────────────────────       ────────────────────────────────────
 *   BEGIN                       BEGIN
 *   SELECT ... FOR UPDATE       SELECT ... FOR UPDATE  ← BLOCKS (waits for T1)
 *   reads quantity = 10
 *   10 - 8 = 2 >= 0  ✅
 *   UPDATE quantity = 2
 *   INSERT audit record
 *   COMMIT                      ← T2 UNBLOCKS
 *                               reads quantity = 2 (the new value!)
 *                               2 - 5 = -3 < 0  ❌
 *                               ROLLBACK → 400 INSUFFICIENT_STOCK
 *
 * Without SELECT FOR UPDATE (no lock):
 *   Both T1 and T2 read 10, both pass the >= 0 check,
 *   last writer wins: quantity = 10 - 5 = 5 (T1's update lost).
 *   Or worse: both write 2, losing one adjustment entirely.
 */
async function adjustStock({ productId, delta, reason, adjustedBy, adjustmentType = 'MANUAL_ADD' }) {
  if (delta === 0) {
    throw new AppError('Delta cannot be zero', 400, 'INVALID_DELTA');
  }

  // Infer adjustmentType if not provided
  if (!adjustmentType) {
    adjustmentType = delta > 0 ? 'MANUAL_ADD' : 'MANUAL_REMOVE';
  }

  return db.withTransaction(async (client) => {
    // ── Step 1: Verify product exists ──────────────────────────────────────
    const { rows: [product] } = await client.query(
      'SELECT id, name FROM products WHERE id = $1',
      [productId]
    );
    if (!product) {
      throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
    }

    // ── Step 2: Lock inventory row (SELECT FOR UPDATE) ─────────────────────
    // This is the ONLY place in the codebase that uses SELECT FOR UPDATE on inventory.
    // The lock is held until the transaction commits or rolls back.
    // All other concurrent adjustments for this product BLOCK here.
    const { rows: [inv] } = await client.query(
      `SELECT quantity, reserved_quantity
       FROM   inventory
       WHERE  product_id = $1
       FOR UPDATE`,   // ← row-level lock acquired here
      [productId]
    );

    if (!inv) {
      throw new AppError('Inventory record not found for this product', 404, 'INVENTORY_NOT_FOUND');
    }

    const stockBefore = inv.quantity;
    const stockAfter  = stockBefore + delta;

    // ── Step 3: Validate the resulting stock levels ────────────────────────

    // Cannot have negative total stock
    if (stockAfter < 0) {
      throw new AppError(
        `Cannot reduce stock by ${Math.abs(delta)}. Available: ${stockBefore}, Reserved: ${inv.reserved_quantity}`,
        400,
        'INSUFFICIENT_STOCK'
      );
    }

    // Cannot reduce below reserved (reserved units belong to pending orders)
    if (stockAfter < inv.reserved_quantity) {
      throw new AppError(
        `Cannot reduce stock to ${stockAfter} — ${inv.reserved_quantity} units are reserved by active orders`,
        400,
        'STOCK_BELOW_RESERVED'
      );
    }

    // ── Step 4: Apply the update ───────────────────────────────────────────
    await client.query(
      'UPDATE inventory SET quantity = $1 WHERE product_id = $2',
      [stockAfter, productId]
    );

    // ── Step 5: Write the audit trail (append-only) ────────────────────────
    await client.query(
      `INSERT INTO inventory_adjustments
         (product_id, adjusted_by, delta, stock_before, stock_after, reason, adjustment_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [productId, adjustedBy, delta, stockBefore, stockAfter, reason, adjustmentType]
    );

    logger.info('Stock adjusted', {
      productId,
      productName: product.name,
      delta,
      stockBefore,
      stockAfter,
      adjustedBy,
    });

    await cacheService.invalidateProductCache(productId);

    const result = {
      productId,
      productName: product.name,
      delta,
      stockBefore,
      stockAfter,
      availableAfter: stockAfter - inv.reserved_quantity,
      reason,
      adjustmentType,
    };

    return result;
  });

  // Post-Commit Async Job: Check for low stock alert
  if (result.availableAfter <= DEFAULT_LOW_STOCK_THRESHOLD) {
    const { enqueueLowStockAlert } = require('../jobs/queues');
    enqueueLowStockAlert({
      productId:         result.productId,
      productName:       result.productName,
      availableQuantity: result.availableAfter,
      threshold:         DEFAULT_LOW_STOCK_THRESHOLD,
    }).catch((err) => logger.warn('Failed to enqueue low stock alert job', { message: err.message }));
  }

  return result;
}

// ──────────────────────────────────────────────
// getInventory — current levels for one product
// ──────────────────────────────────────────────

async function getInventory(productId) {
  const { rows: [row] } = await db.query(
    `SELECT
       p.id             AS product_id,
       p.name,
       p.category,
       p.is_active,
       i.quantity,
       i.reserved_quantity,
       i.quantity - i.reserved_quantity AS available_quantity,
       i.updated_at     AS inventory_updated_at
     FROM   inventory i
     JOIN   products p ON p.id = i.product_id
     WHERE  i.product_id = $1`,
    [productId]
  );

  if (!row) {
    throw new AppError('Inventory not found for this product', 404, 'INVENTORY_NOT_FOUND');
  }

  return formatInventoryRow(row);
}

// ──────────────────────────────────────────────
// listInventory — paginated admin view
// ──────────────────────────────────────────────

async function listInventory({ page = 1, limit = 20, includeInactive = false } = {}) {
  const safePage  = Math.max(1, parseInt(page)  || 1);
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit) || 20));
  const offset    = (safePage - 1) * safeLimit;

  const activeFilter = includeInactive ? '' : 'WHERE p.is_active = TRUE';

  const [countResult, dataResult] = await Promise.all([
    db.query(
      `SELECT COUNT(*) AS total FROM inventory i JOIN products p ON p.id = i.product_id ${activeFilter}`
    ),
    db.query(
      `SELECT
         p.id             AS product_id,
         p.name,
         p.category,
         p.is_active,
         i.quantity,
         i.reserved_quantity,
         i.quantity - i.reserved_quantity AS available_quantity,
         i.updated_at     AS inventory_updated_at
       FROM   inventory i
       JOIN   products p ON p.id = i.product_id
       ${activeFilter}
       ORDER BY available_quantity ASC, p.name ASC
       LIMIT  $1 OFFSET $2`,
      [safeLimit, offset]
    ),
  ]);

  const total = parseInt(countResult.rows[0].total);

  return {
    inventory:  dataResult.rows.map(formatInventoryRow),
    pagination: {
      page:       safePage,
      limit:      safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
      hasNext:    safePage < Math.ceil(total / safeLimit),
      hasPrev:    safePage > 1,
    },
  };
}

// ──────────────────────────────────────────────
// getLowStockAlerts
// ──────────────────────────────────────────────

async function getLowStockAlerts(threshold = DEFAULT_LOW_STOCK_THRESHOLD) {
  const safeThreshold = Math.max(0, parseInt(threshold) || DEFAULT_LOW_STOCK_THRESHOLD);

  const { rows } = await db.query(
    `SELECT
       p.id             AS product_id,
       p.name,
       p.category,
       i.quantity,
       i.reserved_quantity,
       i.quantity - i.reserved_quantity AS available_quantity,
       i.updated_at     AS inventory_updated_at
     FROM   inventory i
     JOIN   products p ON p.id = i.product_id
     WHERE  p.is_active = TRUE
       AND  (i.quantity - i.reserved_quantity) <= $1
     ORDER BY available_quantity ASC, p.name ASC`,
    [safeThreshold]
  );

  return {
    threshold:   safeThreshold,
    count:       rows.length,
    alerts:      rows.map(formatInventoryRow),
  };
}

// ──────────────────────────────────────────────
// getAdjustmentHistory — audit trail for a product
// ──────────────────────────────────────────────

async function getAdjustmentHistory(productId, { page = 1, limit = 20 } = {}) {
  const safePage  = Math.max(1, parseInt(page)  || 1);
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit) || 20));
  const offset    = (safePage - 1) * safeLimit;

  // Verify product exists
  const { rows: [product] } = await db.query(
    'SELECT id, name FROM products WHERE id = $1',
    [productId]
  );
  if (!product) {
    throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
  }

  const [countResult, dataResult] = await Promise.all([
    db.query(
      'SELECT COUNT(*) AS total FROM inventory_adjustments WHERE product_id = $1',
      [productId]
    ),
    db.query(
      `SELECT
         ia.id,
         ia.delta,
         ia.stock_before,
         ia.stock_after,
         ia.reason,
         ia.adjustment_type,
         ia.created_at,
         u.id   AS admin_id,
         u.name AS admin_name
       FROM   inventory_adjustments ia
       JOIN   users u ON u.id = ia.adjusted_by
       WHERE  ia.product_id = $1
       ORDER BY ia.created_at DESC
       LIMIT  $2 OFFSET $3`,
      [productId, safeLimit, offset]
    ),
  ]);

  const total = parseInt(countResult.rows[0].total);

  return {
    productId,
    productName: product.name,
    adjustments: dataResult.rows.map((r) => ({
      id:             r.id,
      delta:          r.delta,
      stockBefore:    r.stock_before,
      stockAfter:     r.stock_after,
      reason:         r.reason,
      adjustmentType: r.adjustment_type,
      adjustedBy:     { id: r.admin_id, name: r.admin_name },
      createdAt:      r.created_at,
    })),
    pagination: {
      page:       safePage,
      limit:      safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
      hasNext:    safePage < Math.ceil(total / safeLimit),
      hasPrev:    safePage > 1,
    },
  };
}

// ──────────────────────────────────────────────
// Internal formatter
// ──────────────────────────────────────────────

function formatInventoryRow(row) {
  return {
    productId:          row.product_id,
    productName:        row.name,
    category:           row.category,
    isActive:           row.is_active,
    quantity:           parseInt(row.quantity),
    reservedQuantity:   parseInt(row.reserved_quantity),
    availableQuantity:  parseInt(row.available_quantity),
    inStock:            parseInt(row.available_quantity) > 0,
    inventoryUpdatedAt: row.inventory_updated_at,
  };
}

module.exports = {
  adjustStock,
  getInventory,
  listInventory,
  getLowStockAlerts,
  getAdjustmentHistory,
};
