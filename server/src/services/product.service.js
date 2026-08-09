/**
 * services/product.service.js — Products Business Logic
 *
 * Handles:
 *   listProducts   — paginated, filtered, searched, sorted catalog
 *   getProductById — single product with real-time inventory
 *   createProduct  — transactional: insert product + seed inventory row
 *   updateProduct  — partial update (PATCH semantics)
 *   deleteProduct  — soft delete (is_active = false)
 *
 * Query safety:
 *   ALL WHERE conditions use parameterized queries ($1, $2, ...).
 *   ORDER BY uses a WHITELIST map — you cannot parameterize column names in SQL,
 *   so we map the client-provided sort key to a hardcoded SQL fragment.
 *   Any unknown sort key falls back to the default, never touches the query string.
 *
 * available_quantity = quantity - reserved_quantity
 *   quantity          = total units physically in stock
 *   reserved_quantity = units claimed by PENDING/CONFIRMED orders not yet shipped
 *   available         = what a new customer can actually buy
 */

'use strict';

const db          = require('../db');
const { AppError } = require('../middleware/errorHandler');
const logger      = require('../utils/logger');

// ──────────────────────────────────────────────
// Sort whitelist — prevents ORDER BY injection
// ──────────────────────────────────────────────
// You cannot use $n parameters for column names or ORDER BY direction.
// An attacker sending sortBy="; DROP TABLE products; --" would be a SQL injection
// if we naively concatenated. The whitelist ensures only these fragments ever
// reach the query string.

const SORT_MAP = {
  price_asc:  'p.price ASC,  p.name ASC',
  price_desc: 'p.price DESC, p.name ASC',
  name_asc:   'p.name ASC',
  name_desc:  'p.name DESC',
  newest:     'p.created_at DESC',
  oldest:     'p.created_at ASC',
};
const DEFAULT_SORT = SORT_MAP.newest;

// ──────────────────────────────────────────────
// listProducts
// ──────────────────────────────────────────────

/**
 * listProducts(filters)
 *
 * Dynamically builds a WHERE clause from the provided filters.
 * The pattern: accumulate conditions[] and params[], then join them.
 *
 * Uses two queries:
 *   1. COUNT(*) — total matching rows for pagination metadata
 *   2. SELECT ... LIMIT/OFFSET — actual page data
 *
 * Both use the SAME WHERE clause for consistency.
 */
async function listProducts({
  page     = 1,
  limit    = 20,
  search   = null,
  category = null,
  minPrice = null,
  maxPrice = null,
  inStock  = false,
  sortBy   = 'newest',
} = {}) {
  // Sanitize pagination inputs
  const safePage  = Math.max(1, parseInt(page)  || 1);
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit) || 20));
  const offset    = (safePage - 1) * safeLimit;

  // ── Build dynamic WHERE clause ─────────────────────────────────────────────
  const conditions = ['p.is_active = TRUE'];
  const params     = [];

  if (search && search.trim()) {
    // Use PostgreSQL full-text search with the GIN index on name.
    // plainto_tsquery handles multiple words and ignores stop words (the, a, is...).
    // We search name AND description for better coverage.
    // ILIKE is NOT used here — it would skip the GIN index and do a seq scan.
    params.push(search.trim());
    conditions.push(
      `(to_tsvector('english', p.name) @@ plainto_tsquery('english', $${params.length})
        OR p.name ILIKE $${params.length + 1}
        OR p.description ILIKE $${params.length + 1})`
    );
    // $n+1 shares the same position but as an ILIKE pattern for partial matching
    params.push(`%${search.trim()}%`);
  }

  if (category) {
    params.push(category.trim());
    conditions.push(`LOWER(p.category) = LOWER($${params.length})`);
  }

  if (minPrice !== null && minPrice !== undefined && minPrice !== '') {
    params.push(parseFloat(minPrice));
    conditions.push(`p.price >= $${params.length}`);
  }

  if (maxPrice !== null && maxPrice !== undefined && maxPrice !== '') {
    params.push(parseFloat(maxPrice));
    conditions.push(`p.price <= $${params.length}`);
  }

  if (inStock === true || inStock === 'true') {
    conditions.push(
      '(COALESCE(i.quantity, 0) - COALESCE(i.reserved_quantity, 0)) > 0'
    );
  }

  const whereClause  = conditions.join(' AND ');
  const orderClause  = SORT_MAP[sortBy] || DEFAULT_SORT;

  // ── Count query — same filters, no pagination ──────────────────────────────
  const countSql = `
    SELECT COUNT(*) AS total
    FROM   products p
    LEFT JOIN inventory i ON i.product_id = p.id
    WHERE  ${whereClause}
  `;

  // ── Data query ─────────────────────────────────────────────────────────────
  const dataSql = `
    SELECT
      p.id,
      p.name,
      p.description,
      p.price,
      p.category,
      p.image_url,
      p.created_at,
      p.updated_at,
      COALESCE(i.quantity, 0)                                          AS stock_quantity,
      COALESCE(i.reserved_quantity, 0)                                 AS reserved_quantity,
      COALESCE(i.quantity, 0) - COALESCE(i.reserved_quantity, 0)      AS available_quantity,
      CASE
        WHEN COALESCE(i.quantity, 0) - COALESCE(i.reserved_quantity, 0) > 0 THEN TRUE
        ELSE FALSE
      END                                                              AS in_stock
    FROM   products p
    LEFT JOIN inventory i ON i.product_id = p.id
    WHERE  ${whereClause}
    ORDER BY ${orderClause}
    LIMIT  $${params.length + 1}
    OFFSET $${params.length + 2}
  `;

  const dataParams = [...params, safeLimit, offset];

  // Run count and data queries in parallel — they are independent
  const [countResult, dataResult] = await Promise.all([
    db.query(countSql, params),
    db.query(dataSql, dataParams),
  ]);

  const total      = parseInt(countResult.rows[0].total);
  const totalPages = Math.ceil(total / safeLimit);

  return {
    products: dataResult.rows.map(formatProduct),
    pagination: {
      page:       safePage,
      limit:      safeLimit,
      total,
      totalPages,
      hasNext:    safePage < totalPages,
      hasPrev:    safePage > 1,
    },
  };
}

// ──────────────────────────────────────────────
// getProductById
// ──────────────────────────────────────────────

async function getProductById(id) {
  const { rows: [product] } = await db.query(
    `SELECT
       p.id,
       p.name,
       p.description,
       p.price,
       p.category,
       p.image_url,
       p.is_active,
       p.created_at,
       p.updated_at,
       COALESCE(i.quantity, 0)                                         AS stock_quantity,
       COALESCE(i.reserved_quantity, 0)                                AS reserved_quantity,
       COALESCE(i.quantity, 0) - COALESCE(i.reserved_quantity, 0)     AS available_quantity,
       CASE
         WHEN COALESCE(i.quantity, 0) - COALESCE(i.reserved_quantity, 0) > 0 THEN TRUE
         ELSE FALSE
       END                                                             AS in_stock
     FROM   products p
     LEFT JOIN inventory i ON i.product_id = p.id
     WHERE  p.id = $1`,
    [id]
  );

  if (!product) {
    throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
  }

  // Active check: 404 for regular users, show full data for admin via is_active field
  // We return it and let the caller decide — the route shows inactive to admin only
  return formatProduct(product);
}

// ──────────────────────────────────────────────
// createProduct
// ──────────────────────────────────────────────

/**
 * createProduct({ name, description, price, category, imageUrl, initialStock })
 *
 * Wrapped in a transaction because we must insert TWO rows atomically:
 *   1. products row
 *   2. inventory row
 *
 * If the inventory insert fails (constraint violation, etc.) the product
 * insert is rolled back — no orphaned product without inventory.
 */
async function createProduct({ name, description, price, category, imageUrl, initialStock = 0 }) {
  return db.withTransaction(async (client) => {
    const { rows: [product] } = await client.query(
      `INSERT INTO products (name, description, price, category, image_url)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, description, price, category, image_url, is_active, created_at, updated_at`,
      [name, description || null, price, category, imageUrl || null]
    );

    await client.query(
      'INSERT INTO inventory (product_id, quantity) VALUES ($1, $2)',
      [product.id, initialStock]
    );

    logger.info('Product created', { productId: product.id, name: product.name });

    return {
      ...formatProduct(product),
      stockQuantity:     initialStock,
      reservedQuantity:  0,
      availableQuantity: initialStock,
      inStock:           initialStock > 0,
    };
  });
}

// ──────────────────────────────────────────────
// updateProduct
// ──────────────────────────────────────────────

/**
 * updateProduct(id, updates)
 *
 * PATCH semantics: only the provided fields are updated.
 * Build the SET clause dynamically — same principle as WHERE clause building.
 *
 * Why not just UPDATE with all fields?
 *   If the client only sends { price: 29.99 }, we don't want to overwrite
 *   name, description, category with null or old cached values.
 */
async function updateProduct(id, updates) {
  // Verify product exists first
  const { rows: [existing] } = await db.query(
    'SELECT id FROM products WHERE id = $1',
    [id]
  );
  if (!existing) {
    throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
  }

  // Build SET clause from only the provided fields
  const ALLOWED_FIELDS = ['name', 'description', 'price', 'category', 'image_url', 'is_active'];
  const setClauses = [];
  const params     = [];

  // Map camelCase to snake_case column names
  const fieldMap = {
    name:        'name',
    description: 'description',
    price:       'price',
    category:    'category',
    imageUrl:    'image_url',
    isActive:    'is_active',
  };

  for (const [key, col] of Object.entries(fieldMap)) {
    if (updates[key] !== undefined) {
      params.push(updates[key]);
      setClauses.push(`${col} = $${params.length}`);
    }
  }

  if (setClauses.length === 0) {
    throw new AppError('No valid fields to update', 400, 'NO_UPDATES');
  }

  params.push(id);
  const { rows: [updated] } = await db.query(
    `UPDATE products
     SET    ${setClauses.join(', ')}
     WHERE  id = $${params.length}
     RETURNING id, name, description, price, category, image_url, is_active, created_at, updated_at`,
    params
  );

  logger.info('Product updated', { productId: id, fields: Object.keys(updates) });

  return formatProduct(updated);
}

// ──────────────────────────────────────────────
// deleteProduct (soft delete)
// ──────────────────────────────────────────────

/**
 * deleteProduct(id)
 *
 * Sets is_active = false instead of deleting the row.
 * Why soft delete?
 *   - Order history references product ids via order_items.
 *   - A hard DELETE would cascade or orphan order history.
 *   - Soft delete preserves data integrity while hiding the product from the catalog.
 *   - Can be undone (product can be re-activated by an admin via PATCH).
 */
async function deleteProduct(id) {
  const { rows: [product] } = await db.query(
    `UPDATE products
     SET    is_active = FALSE
     WHERE  id = $1 AND is_active = TRUE
     RETURNING id, name`,
    [id]
  );

  if (!product) {
    throw new AppError('Product not found or already inactive', 404, 'PRODUCT_NOT_FOUND');
  }

  logger.info('Product soft-deleted', { productId: id, name: product.name });
  return { id: product.id, name: product.name };
}

// ──────────────────────────────────────────────
// getCategories — list all active product categories
// ──────────────────────────────────────────────

async function getCategories() {
  const { rows } = await db.query(
    `SELECT   DISTINCT category
     FROM     products
     WHERE    is_active = TRUE
     ORDER BY category ASC`
  );
  return rows.map((r) => r.category);
}

// ──────────────────────────────────────────────
// Internal: format product row for API response
// ──────────────────────────────────────────────

function formatProduct(row) {
  return {
    id:                 row.id,
    name:               row.name,
    description:        row.description,
    price:              parseFloat(row.price),   // NUMERIC comes back as string from pg
    category:           row.category,
    imageUrl:           row.image_url,
    isActive:           row.is_active,
    stockQuantity:      parseInt(row.stock_quantity    ?? 0),
    reservedQuantity:   parseInt(row.reserved_quantity ?? 0),
    availableQuantity:  parseInt(row.available_quantity ?? 0),
    inStock:            row.in_stock ?? false,
    createdAt:          row.created_at,
    updatedAt:          row.updated_at,
  };
}

module.exports = {
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  getCategories,
};
