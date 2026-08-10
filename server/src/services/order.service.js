/**
 * services/order.service.js — Order Business Logic
 *
 * This is the most critical service in ShopFlow. It orchestrates a
 * multi-step, multi-table transaction that touches 5 tables atomically:
 *   1. orders          — creates the order record
 *   2. order_items     — creates one row per cart item (with snapshot price)
 *   3. inventory       — increments reserved_quantity for each product
 *   4. inventory_adjustments — audit trail for inventory reservation
 *   5. cart_items      — clears the cart
 *
 * ═══════════════════════════════════════════════════════════════
 * CHECKOUT TRANSACTION FLOW (placeOrder)
 * ═══════════════════════════════════════════════════════════════
 *
 *   BEGIN
 *     1. Fetch cart items + current product prices
 *     2. Validate: cart not empty, all products active
 *     3. SELECT inventory WHERE product_id = ANY($ids) ORDER BY product_id FOR UPDATE
 *        └─ ORDER BY prevents deadlocks when two transactions lock different products
 *        └─ FOR UPDATE prevents a concurrent order from reading stale stock counts
 *     4. Validate available stock for EACH item
 *        available = quantity - reserved_quantity >= requested quantity
 *     5. INSERT INTO orders — create the order record
 *     6. INSERT INTO order_items — snapshot unit_price from DB, not from client
 *     7. UPDATE inventory SET reserved_quantity += qty for each item
 *     8. INSERT INTO inventory_adjustments (ORDER_RESERVE, delta=0)
 *     9. DELETE FROM cart_items — clear cart
 *   COMMIT
 *
 *   On ANY failure: ROLLBACK — nothing persists.
 *
 * ═══════════════════════════════════════════════════════════════
 * STATUS LIFECYCLE
 * ═══════════════════════════════════════════════════════════════
 *
 *   PENDING → CONFIRMED → PROCESSING → SHIPPED → DELIVERED
 *      ↓           ↓           ↓
 *   CANCELLED   CANCELLED   CANCELLED
 *
 *   PENDING/CONFIRMED/PROCESSING: reserved (reserved_quantity elevated)
 *   SHIPPED:  fulfilled (quantity -= amount, reserved_quantity -= amount)
 *   CANCELLED: released (reserved_quantity -= amount, quantity unchanged)
 *   DELIVERED: terminal, no inventory action
 *
 * ═══════════════════════════════════════════════════════════════
 * DEADLOCK PREVENTION
 * ═══════════════════════════════════════════════════════════════
 *
 *   When locking multiple rows with SELECT FOR UPDATE, ALWAYS do it
 *   in a consistent order (ORDER BY product_id ASC).
 *
 *   Without ORDER BY:
 *     T1 locks product A, then tries to lock product B  →  waits for T2
 *     T2 locks product B, then tries to lock product A  →  waits for T1
 *     DEADLOCK — PostgreSQL detects this and aborts one transaction
 *
 *   With ORDER BY product_id:
 *     T1 locks product A (ID: 111), then B (ID: 222)
 *     T2 also tries A first → blocks → then B after T1 commits
 *     No deadlock — consistent acquisition order eliminates the cycle
 */

'use strict';

const db          = require('../db');
const { AppError } = require('../middleware/errorHandler');
const logger      = require('../utils/logger');

// ──────────────────────────────────────────────
// State machine: valid status transitions
// ──────────────────────────────────────────────

const VALID_TRANSITIONS = {
  PENDING:    ['CONFIRMED', 'CANCELLED'],
  CONFIRMED:  ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['SHIPPED', 'CANCELLED'],
  SHIPPED:    ['DELIVERED'],
  DELIVERED:  [],   // terminal
  CANCELLED:  [],   // terminal
};

// Statuses from which cancellation is allowed (items still reserved, not shipped)
const CANCELLABLE_STATES = new Set(['PENDING', 'CONFIRMED', 'PROCESSING']);

// ──────────────────────────────────────────────
// placeOrder — the main checkout transaction
// ──────────────────────────────────────────────

async function placeOrder(userId) {
  return db.withTransaction(async (client) => {

    // ── Step 1: Get the user's cart ────────────────────────────────────────
    const { rows: [cart] } = await client.query(
      'SELECT id FROM carts WHERE user_id = $1',
      [userId]
    );
    if (!cart) {
      throw new AppError('Cart is empty', 400, 'CART_EMPTY');
    }

    // ── Step 2: Fetch cart items with current prices ───────────────────────
    const { rows: cartItems } = await client.query(
      `SELECT
         ci.product_id,
         ci.quantity,
         p.name,
         p.price,
         p.is_active
       FROM   cart_items ci
       JOIN   products p ON p.id = ci.product_id
       WHERE  ci.cart_id = $1`,
      [cart.id]
    );

    if (cartItems.length === 0) {
      throw new AppError('Cart is empty', 400, 'CART_EMPTY');
    }

    // ── Step 3: Validate all products are still active ─────────────────────
    const unavailable = cartItems.filter((item) => !item.is_active);
    if (unavailable.length > 0) {
      const names = unavailable.map((p) => `"${p.name}"`).join(', ');
      throw new AppError(
        `The following products are no longer available: ${names}`,
        400,
        'PRODUCTS_UNAVAILABLE'
      );
    }

    // ── Step 4: Lock inventory rows (ORDER BY product_id = deadlock prevention) ──
    const productIds = cartItems.map((item) => item.product_id);

    const { rows: inventoryRows } = await client.query(
      `SELECT product_id, quantity, reserved_quantity
       FROM   inventory
       WHERE  product_id = ANY($1::uuid[])
       ORDER  BY product_id ASC   -- CRITICAL: consistent lock order prevents deadlocks
       FOR UPDATE`,               // Row-level lock: concurrent orders block here
      [productIds]
    );

    const inventoryMap = new Map(
      inventoryRows.map((row) => [row.product_id, row])
    );

    // ── Step 5: Validate available stock for each item ─────────────────────
    const stockErrors = [];
    for (const item of cartItems) {
      const inv = inventoryMap.get(item.product_id);
      if (!inv) {
        throw new AppError(
          `Inventory record missing for "${item.name}"`,
          500,
          'INVENTORY_ERROR'
        );
      }
      const available = inv.quantity - inv.reserved_quantity;
      if (item.quantity > available) {
        stockErrors.push(
          `"${item.name}": requested ${item.quantity}, available ${available}`
        );
      }
    }

    if (stockErrors.length > 0) {
      throw new AppError(
        `Insufficient stock: ${stockErrors.join('; ')}`,
        409,     // 409 Conflict — state conflict between request and server state
        'INSUFFICIENT_STOCK'
      );
    }

    // ── Step 6: Calculate total from DB prices (never from client) ─────────
    const totalAmount = cartItems.reduce(
      (sum, item) => sum + parseFloat(item.price) * item.quantity,
      0
    );
    const roundedTotal = Math.round(totalAmount * 100) / 100;

    // ── Step 7: Create the order ───────────────────────────────────────────
    const { rows: [order] } = await client.query(
      `INSERT INTO orders (user_id, total_amount, status)
       VALUES ($1, $2, 'PENDING')
       RETURNING id, status, total_amount, created_at, updated_at`,
      [userId, roundedTotal]
    );

    // ── Step 8: Create order_items with snapshot prices ────────────────────
    // unit_price = current product price = the price at this exact moment.
    // If the product price changes tomorrow, this order still shows today's price.
    for (const item of cartItems) {
      await client.query(
        `INSERT INTO order_items (order_id, product_id, quantity, unit_price)
         VALUES ($1, $2, $3, $4)`,
        [order.id, item.product_id, item.quantity, item.price]
      );
    }

    // ── Step 9: Reserve inventory (increment reserved_quantity) ────────────
    for (const item of cartItems) {
      await client.query(
        `UPDATE inventory
         SET reserved_quantity = reserved_quantity + $1
         WHERE product_id = $2`,
        [item.quantity, item.product_id]
      );
    }

    // ── Step 10: Audit trail — ORDER_RESERVE entries ───────────────────────
    // Stock quantity doesn't change on reserve — only reserved_quantity rises.
    // delta = 0 because physical stock is unchanged; we record this as a
    // reservation event for traceability.
    for (const item of cartItems) {
      const inv = inventoryMap.get(item.product_id);
      await client.query(
        `INSERT INTO inventory_adjustments
           (product_id, adjusted_by, delta, stock_before, stock_after, reason, adjustment_type, order_id)
         VALUES ($1, $2, 0, $3, $3, $4, 'ORDER_RESERVE', $5)`,
        [
          item.product_id,
          userId,
          inv.quantity,
          `Reserved ${item.quantity} unit(s) for order ${order.id}`,
          order.id,
        ]
      );
    }

    // ── Step 11: Clear the cart ────────────────────────────────────────────
    await client.query('DELETE FROM cart_items WHERE cart_id = $1', [cart.id]);

    logger.info('Order placed', {
      orderId:     order.id,
      userId,
      totalAmount: roundedTotal,
      itemCount:   cartItems.length,
    });

    return {
      order: {
        id:          order.id,
        status:      order.status,
        totalAmount: parseFloat(order.total_amount),
        createdAt:   order.created_at,
        updatedAt:   order.updated_at,
      },
      items: cartItems.map((item) => ({
        productId:  item.product_id,
        name:       item.name,
        quantity:   item.quantity,
        unitPrice:  parseFloat(item.price),
        itemTotal:  Math.round(parseFloat(item.price) * item.quantity * 100) / 100,
      })),
    };
  });

  // ── Post-Commit Async Jobs ───────────────────────────────────────────────
  // CRITICAL: Jobs are queued ONLY AFTER the database transaction has committed.
  // If the transaction failed or rolled back above, execution never reaches here.
  const { enqueueOrderConfirmationEmail, enqueuePostOrderProcessing } = require('../jobs/queues');

  // Fetch customer email for notification
  db.query('SELECT email FROM users WHERE id = $1', [userId]).then(({ rows: [u] }) => {
    const customerEmail = u?.email || 'customer@example.com';

    enqueueOrderConfirmationEmail({
      orderId:       result.order.id,
      userId,
      customerEmail,
      totalAmount:   result.order.totalAmount,
      items:         result.items,
    }).catch((err) => logger.warn('Failed to enqueue order confirmation job', { message: err.message }));

    enqueuePostOrderProcessing({
      orderId:     result.order.id,
      userId,
      totalAmount: result.order.totalAmount,
      itemCount:   result.items.length,
    }).catch((err) => logger.warn('Failed to enqueue post-order processing job', { message: err.message }));
  }).catch((err) => logger.warn('Error fetching customer email for post-order job', { message: err.message }));

  return result;
}

// ──────────────────────────────────────────────
// getOrder — single order with items
// ──────────────────────────────────────────────

async function getOrder(orderId, userId, role) {
  const { rows: [order] } = await db.query(
    `SELECT
       o.id,
       o.status,
       o.total_amount,
       o.created_at,
       o.updated_at,
       u.id    AS customer_id,
       u.name  AS customer_name,
       u.email AS customer_email
     FROM   orders o
     JOIN   users u ON u.id = o.user_id
     WHERE  o.id = $1`,
    [orderId]
  );

  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
  }

  // Users can only see their own orders; admins can see all
  if (role !== 'ADMIN' && order.customer_id !== userId) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND'); // 404 not 403 — don't leak existence
  }

  const { rows: items } = await db.query(
    `SELECT
       oi.id,
       oi.product_id,
       oi.quantity,
       oi.unit_price,
       oi.quantity * oi.unit_price AS item_total,
       p.name,
       p.category,
       p.image_url
     FROM   order_items oi
     JOIN   products p ON p.id = oi.product_id
     WHERE  oi.order_id = $1
     ORDER  BY oi.id ASC`,
    [orderId]
  );

  return formatOrder(order, items);
}

// ──────────────────────────────────────────────
// listOrders — paginated order history
// ──────────────────────────────────────────────

async function listOrders(userId, role, { page = 1, limit = 20, status = null, targetUserId = null } = {}) {
  const safePage  = Math.max(1, parseInt(page)  || 1);
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit) || 20));
  const offset    = (safePage - 1) * safeLimit;

  const conditions = [];
  const params     = [];

  // Scope: regular users only see their own orders
  if (role !== 'ADMIN') {
    params.push(userId);
    conditions.push(`o.user_id = $${params.length}`);
  } else if (targetUserId) {
    // Admin can filter by a specific user
    params.push(targetUserId);
    conditions.push(`o.user_id = $${params.length}`);
  }

  if (status) {
    params.push(status.toUpperCase());
    conditions.push(`o.status = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countResult, dataResult] = await Promise.all([
    db.query(`SELECT COUNT(*) AS total FROM orders o ${whereClause}`, params),
    db.query(
      `SELECT
         o.id,
         o.status,
         o.total_amount,
         o.created_at,
         o.updated_at,
         u.id    AS customer_id,
         u.name  AS customer_name,
         u.email AS customer_email
       FROM   orders o
       JOIN   users u ON u.id = o.user_id
       ${whereClause}
       ORDER  BY o.created_at DESC
       LIMIT  $${params.length + 1}
       OFFSET $${params.length + 2}`,
      [...params, safeLimit, offset]
    ),
  ]);

  const total = parseInt(countResult.rows[0].total);

  return {
    orders: dataResult.rows.map((row) => formatOrder(row, [])),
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
// cancelOrder — user cancels their own order
// ──────────────────────────────────────────────

async function cancelOrder(orderId, userId) {
  return db.withTransaction(async (client) => {

    // Lock the order row so concurrent cancellations serialize
    const { rows: [order] } = await client.query(
      'SELECT id, status, user_id FROM orders WHERE id = $1 FOR UPDATE',
      [orderId]
    );

    // 404 for missing or not owned — same error to prevent information leakage
    if (!order || order.user_id !== userId) {
      throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    }

    if (!CANCELLABLE_STATES.has(order.status)) {
      throw new AppError(
        `Order cannot be cancelled. Current status is "${order.status}". ` +
        `Only PENDING, CONFIRMED, and PROCESSING orders can be cancelled.`,
        400,
        'CANNOT_CANCEL'
      );
    }

    // Restore reserved inventory
    await _releaseReservedInventory(orderId, userId, client);

    // Update status
    const { rows: [updated] } = await client.query(
      `UPDATE orders SET status = 'CANCELLED' WHERE id = $1
       RETURNING id, status, total_amount, created_at, updated_at`,
      [orderId]
    );

    logger.info('Order cancelled', { orderId, userId });

    return formatOrder(updated, []);
  });
}

// ──────────────────────────────────────────────
// updateOrderStatus — admin advances the order lifecycle
// ──────────────────────────────────────────────

async function updateOrderStatus(orderId, newStatus, adminId) {
  return db.withTransaction(async (client) => {

    const { rows: [order] } = await client.query(
      'SELECT id, status FROM orders WHERE id = $1 FOR UPDATE',
      [orderId]
    );
    if (!order) {
      throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    }

    const validNext = VALID_TRANSITIONS[order.status] || [];
    if (!validNext.includes(newStatus)) {
      throw new AppError(
        `Cannot transition from "${order.status}" to "${newStatus}". ` +
        (validNext.length > 0
          ? `Valid next statuses: ${validNext.join(', ')}`
          : `"${order.status}" is a terminal state.`),
        400,
        'INVALID_TRANSITION'
      );
    }

    // Handle side effects of specific transitions
    if (newStatus === 'CANCELLED') {
      await _releaseReservedInventory(orderId, adminId, client);
    }

    if (newStatus === 'SHIPPED') {
      // Items have physically left the warehouse:
      // Decrement both quantity (actual stock) AND reserved_quantity
      await _fulfillInventory(orderId, adminId, client);
    }

    const { rows: [updated] } = await client.query(
      `UPDATE orders SET status = $1 WHERE id = $2
       RETURNING id, status, total_amount, created_at, updated_at`,
      [newStatus, orderId]
    );

    logger.info('Order status updated', {
      orderId,
      from:    order.status,
      to:      newStatus,
      adminId,
    });

    return formatOrder(updated, []);
  });
}

// ──────────────────────────────────────────────
// Internal: release reserved inventory on cancellation
// ──────────────────────────────────────────────

async function _releaseReservedInventory(orderId, actorId, client) {
  const { rows: items } = await client.query(
    'SELECT product_id, quantity FROM order_items WHERE order_id = $1',
    [orderId]
  );

  for (const item of items) {
    // Lock inventory row before modifying reserved_quantity
    const { rows: [inv] } = await client.query(
      'SELECT quantity, reserved_quantity FROM inventory WHERE product_id = $1 FOR UPDATE',
      [item.product_id]
    );
    if (!inv) continue;

    const newReserved = Math.max(0, inv.reserved_quantity - item.quantity);

    await client.query(
      'UPDATE inventory SET reserved_quantity = $1 WHERE product_id = $2',
      [newReserved, item.product_id]
    );

    // Audit trail
    await client.query(
      `INSERT INTO inventory_adjustments
         (product_id, adjusted_by, delta, stock_before, stock_after, reason, adjustment_type, order_id)
       VALUES ($1, $2, 0, $3, $3, $4, 'ORDER_RELEASE', $5)`,
      [
        item.product_id,
        actorId,
        inv.quantity,
        `Released ${item.quantity} reserved unit(s) — order ${orderId} cancelled`,
        orderId,
      ]
    );
  }
}

// ──────────────────────────────────────────────
// Internal: fulfill inventory on shipment
// ──────────────────────────────────────────────

async function _fulfillInventory(orderId, adminId, client) {
  const { rows: items } = await client.query(
    'SELECT product_id, quantity FROM order_items WHERE order_id = $1',
    [orderId]
  );

  for (const item of items) {
    const { rows: [inv] } = await client.query(
      'SELECT quantity, reserved_quantity FROM inventory WHERE product_id = $1 FOR UPDATE',
      [item.product_id]
    );
    if (!inv) continue;

    const newQuantity  = Math.max(0, inv.quantity          - item.quantity);
    const newReserved  = Math.max(0, inv.reserved_quantity - item.quantity);

    await client.query(
      'UPDATE inventory SET quantity = $1, reserved_quantity = $2 WHERE product_id = $3',
      [newQuantity, newReserved, item.product_id]
    );

    // Audit trail — actual stock reduction
    await client.query(
      `INSERT INTO inventory_adjustments
         (product_id, adjusted_by, delta, stock_before, stock_after, reason, adjustment_type, order_id)
       VALUES ($1, $2, $3, $4, $5, $6, 'ORDER_FULFILL', $7)`,
      [
        item.product_id,
        adminId,
        -item.quantity,            // Negative delta: physical stock left the warehouse
        inv.quantity,
        newQuantity,
        `Shipped ${item.quantity} unit(s) — order ${orderId}`,
        orderId,
      ]
    );
  }
}

// ──────────────────────────────────────────────
// Internal: format helpers
// ──────────────────────────────────────────────

function formatOrder(row, items = []) {
  return {
    id:          row.id,
    status:      row.status,
    totalAmount: parseFloat(row.total_amount),
    customer:    row.customer_id
      ? { id: row.customer_id, name: row.customer_name, email: row.customer_email }
      : undefined,
    createdAt:   row.created_at,
    updatedAt:   row.updated_at,
    items:       items.length > 0 ? items.map(formatOrderItem) : undefined,
  };
}

function formatOrderItem(row) {
  return {
    id:        row.id,
    productId: row.product_id,
    name:      row.name,
    category:  row.category,
    imageUrl:  row.image_url,
    quantity:  row.quantity,
    unitPrice: parseFloat(row.unit_price),
    itemTotal: Math.round(parseFloat(row.item_total) * 100) / 100,
  };
}

module.exports = { placeOrder, getOrder, listOrders, cancelOrder, updateOrderStatus };
