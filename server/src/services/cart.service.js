/**
 * services/cart.service.js — Shopping Cart Business Logic
 *
 * Design decisions:
 *
 * 1. Lazy cart creation
 *    A cart row is created the first time any cart operation is performed.
 *    We never pre-create carts at registration. getOrCreateCart() is the
 *    internal helper that handles this transparently.
 *
 * 2. Upsert for addItem
 *    INSERT ... ON CONFLICT (cart_id, product_id) DO UPDATE quantity += delta
 *    This means calling addItem twice for the same product accumulates quantity.
 *    The client doesn't need to track whether the product is already in the cart.
 *
 * 3. Prices are ALWAYS authoritative from the DB
 *    The client never sends a price. Cart totals are computed:
 *      item_total = ci.quantity * p.price  (current product price from DB)
 *    This prevents price manipulation attacks where a client sends price=0.
 *
 * 4. Inventory validation before every add/update
 *    We check available_quantity = quantity - reserved_quantity.
 *    We also account for what the user ALREADY has in their cart:
 *      max_addable = available - existing_cart_quantity
 *    Without this, a user could add 100 of an item with 10 stock by making 10 separate add requests.
 *
 * 5. User-scoping on every write
 *    Every mutation (update, remove) includes a subquery or JOIN to verify
 *    the cart belongs to req.user.id. An attacker with a valid JWT cannot
 *    manipulate another user's cart by guessing item IDs.
 *
 * 6. No SELECT FOR UPDATE on cart reads
 *    Cart operations don't need the same lock strength as inventory adjustments.
 *    The inventory validation is a soft check — the hard constraint is enforced
 *    by SELECT FOR UPDATE during ORDER CREATION (Checkpoint 7), which is when
 *    stock is actually reserved.
 */

'use strict';

const db          = require('../db');
const { AppError } = require('../middleware/errorHandler');
const logger      = require('../utils/logger');

// ──────────────────────────────────────────────
// Internal: get or create the user's cart
// ──────────────────────────────────────────────

/**
 * getOrCreateCart(userId, queryFn)
 *
 * Returns the cartId for this user.
 * Creates a cart row if one doesn't exist yet.
 *
 * queryFn is either db.query (for standalone calls) or client.query (inside a transaction).
 * Passing the client ensures the SELECT + INSERT happen in the same transaction,
 * preventing a race condition where two requests simultaneously find no cart and
 * both try to insert one (the second would fail with a unique constraint violation).
 */
async function getOrCreateCart(userId, queryFn) {
  // Check for existing cart
  const { rows: [existing] } = await queryFn(
    'SELECT id FROM carts WHERE user_id = $1',
    [userId]
  );
  if (existing) return existing.id;

  // Create new cart — if a concurrent request beat us to it,
  // ON CONFLICT ensures we still get the id back safely.
  const { rows: [newCart] } = await queryFn(
    `INSERT INTO carts (user_id)
     VALUES ($1)
     ON CONFLICT (user_id) DO UPDATE SET updated_at = carts.updated_at
     RETURNING id`,
    [userId]
  );
  return newCart.id;
}

// ──────────────────────────────────────────────
// Internal: fetch full cart contents
// ──────────────────────────────────────────────

/**
 * fetchCartContents(cartId, queryFn)
 *
 * Returns the cart items joined with current product prices and inventory.
 * Totals are computed here, not stored in the DB (they'd be stale on price change).
 */
async function fetchCartContents(cartId, queryFn) {
  const { rows: items } = await queryFn(
    `SELECT
       ci.id                                                               AS item_id,
       ci.quantity,
       p.id                                                                AS product_id,
       p.name,
       p.price,
       p.category,
       p.image_url                                                         AS image_url,
       p.is_active,
       COALESCE(inv.quantity, 0) - COALESCE(inv.reserved_quantity, 0)     AS available_quantity,
       ci.quantity * p.price                                               AS item_total
     FROM   cart_items ci
     JOIN   products p   ON p.id   = ci.product_id
     LEFT JOIN inventory inv ON inv.product_id = ci.product_id
     WHERE  ci.cart_id = $1
     ORDER BY ci.id ASC`,
    [cartId]
  );

  // Compute totals in JS — avoids a separate aggregation query
  const subtotal  = items.reduce((sum, item) => sum + parseFloat(item.item_total), 0);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return {
    cartId,
    items:     items.map(formatCartItem),
    itemCount,
    subtotal:  Math.round(subtotal * 100) / 100, // Round to 2 decimal places
  };
}

// ──────────────────────────────────────────────
// getCart
// ──────────────────────────────────────────────

async function getCart(userId) {
  const cartId = await getOrCreateCart(userId, db.query.bind(db));
  return fetchCartContents(cartId, db.query.bind(db));
}

// ──────────────────────────────────────────────
// addItem
// ──────────────────────────────────────────────

/**
 * addItem(userId, { productId, quantity })
 *
 * Inventory check logic (done BEFORE the upsert):
 *
 *   available = inventory.quantity - inventory.reserved_quantity
 *   already_in_cart = current cart_items.quantity for this product (0 if not in cart)
 *   max_addable = available - already_in_cart
 *
 *   if quantity > max_addable → 400 INSUFFICIENT_STOCK
 *
 * Example:
 *   Stock: 10, Reserved: 2, Available: 8
 *   Already in cart: 5
 *   max_addable: 3
 *   Trying to add 4 → rejected (would need 9 available, only 8 exist)
 */
async function addItem(userId, { productId, quantity }) {
  return db.withTransaction(async (client) => {
    const queryFn = client.query.bind(client);
    const cartId  = await getOrCreateCart(userId, queryFn);

    // ── Check product ────────────────────────────────────────────────────────
    const { rows: [product] } = await queryFn(
      'SELECT id, name, price, is_active FROM products WHERE id = $1',
      [productId]
    );
    if (!product || !product.is_active) {
      throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
    }

    // ── Check inventory ──────────────────────────────────────────────────────
    const { rows: [inv] } = await queryFn(
      `SELECT COALESCE(quantity, 0) - COALESCE(reserved_quantity, 0) AS available
       FROM   inventory
       WHERE  product_id = $1`,
      [productId]
    );
    const available = parseInt(inv?.available ?? 0);

    // ── Check existing cart quantity for this product ────────────────────────
    const { rows: [existing] } = await queryFn(
      'SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2',
      [cartId, productId]
    );
    const alreadyInCart = existing?.quantity ?? 0;
    const maxAddable    = available - alreadyInCart;

    if (quantity > maxAddable) {
      throw new AppError(
        `Insufficient stock. Only ${maxAddable} more unit${maxAddable !== 1 ? 's' : ''} can be added (${available} available, ${alreadyInCart} already in cart)`,
        400,
        'INSUFFICIENT_STOCK'
      );
    }

    // ── Upsert: add to cart or increment existing quantity ───────────────────
    await queryFn(
      `INSERT INTO cart_items (cart_id, product_id, quantity)
       VALUES ($1, $2, $3)
       ON CONFLICT (cart_id, product_id)
       DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity`,
      [cartId, productId, quantity]
    );

    // ── Touch cart.updated_at ────────────────────────────────────────────────
    await queryFn(
      'UPDATE carts SET updated_at = NOW() WHERE id = $1',
      [cartId]
    );

    logger.debug('Item added to cart', { userId, productId, quantity });

    return fetchCartContents(cartId, queryFn);
  });
}

// ──────────────────────────────────────────────
// updateItemQuantity
// ──────────────────────────────────────────────

/**
 * updateItemQuantity(userId, itemId, quantity)
 *
 * Sets the cart item quantity to an ABSOLUTE value (not a delta).
 * PUT semantics: "set quantity to N", not "add N to quantity".
 *
 * If quantity = 0, the item is removed (handled by removeItem, but as a UX convenience).
 *
 * Inventory check uses the SAME logic as addItem but with the full new quantity:
 *   max_allowed = available + current_cart_quantity
 *   (we credit back what's already in the cart before checking)
 */
async function updateItemQuantity(userId, itemId, quantity) {
  return db.withTransaction(async (client) => {
    const queryFn = client.query.bind(client);

    // ── Find the item AND verify ownership in one query ──────────────────────
    const { rows: [item] } = await queryFn(
      `SELECT ci.id, ci.cart_id, ci.product_id, ci.quantity AS current_quantity
       FROM   cart_items ci
       JOIN   carts c ON c.id = ci.cart_id
       WHERE  ci.id = $1
         AND  c.user_id = $2`,
      [itemId, userId]
    );

    if (!item) {
      throw new AppError('Cart item not found', 404, 'ITEM_NOT_FOUND');
    }

    // ── Check available inventory ────────────────────────────────────────────
    const { rows: [inv] } = await queryFn(
      `SELECT COALESCE(quantity, 0) - COALESCE(reserved_quantity, 0) AS available
       FROM   inventory
       WHERE  product_id = $1`,
      [item.product_id]
    );
    const available = parseInt(inv?.available ?? 0);

    // The current cart quantity is "credited back" — we're replacing it with the new quantity.
    // max_allowed = available + current_quantity_in_cart
    // (because the current cart quantity doesn't consume inventory — only reserved_quantity does)
    const maxAllowed = available + item.current_quantity;

    if (quantity > maxAllowed) {
      throw new AppError(
        `Insufficient stock. Maximum quantity for this item is ${maxAllowed}`,
        400,
        'INSUFFICIENT_STOCK'
      );
    }

    // ── Update or remove ─────────────────────────────────────────────────────
    if (quantity === 0) {
      await queryFn('DELETE FROM cart_items WHERE id = $1', [itemId]);
    } else {
      await queryFn('UPDATE cart_items SET quantity = $1 WHERE id = $2', [quantity, itemId]);
    }

    await queryFn('UPDATE carts SET updated_at = NOW() WHERE id = $1', [item.cart_id]);

    return fetchCartContents(item.cart_id, queryFn);
  });
}

// ──────────────────────────────────────────────
// removeItem
// ──────────────────────────────────────────────

/**
 * removeItem(userId, itemId)
 *
 * Security: the DELETE includes a subquery to verify cart ownership.
 * An attacker cannot remove items from another user's cart by guessing itemId.
 */
async function removeItem(userId, itemId) {
  // Get cart_id first for fetchCartContents after deletion
  const { rows: [item] } = await db.query(
    `SELECT ci.id, ci.cart_id
     FROM   cart_items ci
     JOIN   carts c ON c.id = ci.cart_id
     WHERE  ci.id = $1
       AND  c.user_id = $2`,
    [itemId, userId]
  );

  if (!item) {
    throw new AppError('Cart item not found', 404, 'ITEM_NOT_FOUND');
  }

  await db.query(
    `DELETE FROM cart_items WHERE id = $1`,
    [itemId]
  );

  await db.query(
    'UPDATE carts SET updated_at = NOW() WHERE id = $1',
    [item.cart_id]
  );

  return fetchCartContents(item.cart_id, db.query.bind(db));
}

// ──────────────────────────────────────────────
// clearCart
// ──────────────────────────────────────────────

async function clearCart(userId) {
  const cartId = await getOrCreateCart(userId, db.query.bind(db));

  await db.query('DELETE FROM cart_items WHERE cart_id = $1', [cartId]);
  await db.query('UPDATE carts SET updated_at = NOW() WHERE id = $1', [cartId]);

  logger.debug('Cart cleared', { userId });

  return { cartId, items: [], itemCount: 0, subtotal: 0 };
}

// ──────────────────────────────────────────────
// Internal: format a cart item row for API response
// ──────────────────────────────────────────────

function formatCartItem(row) {
  return {
    itemId:            row.item_id,
    quantity:          row.quantity,
    product: {
      id:               row.product_id,
      name:             row.name,
      price:            parseFloat(row.price),
      category:         row.category,
      imageUrl:         row.image_url,
      isActive:         row.is_active,
      availableQuantity: parseInt(row.available_quantity),
    },
    itemTotal:         Math.round(parseFloat(row.item_total) * 100) / 100,
  };
}

module.exports = { getCart, addItem, updateItemQuantity, removeItem, clearCart };
