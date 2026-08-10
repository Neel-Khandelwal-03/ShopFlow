/**
 * services/admin.service.js — Admin Dashboard & System Analytics Logic
 *
 * Designed for high performance using database-level SQL aggregations.
 * Avoids loading large datasets into Node.js application memory.
 *
 * Metrics computed:
 *   1. getDashboardStats — executive summary (revenue, order status breakdown, stock metrics, user counts, recent orders)
 *   2. getTopSellingProducts — top products by quantity sold & total revenue
 *   3. getCategorySales — sales & revenue grouped by product category
 *   4. getSystemHealth — DB connection pool metrics, server uptime, Node memory, audit activity
 *   5. listUsers — paginated user list with order summary
 *   6. getUserDetails — detailed user profile with order history and total lifetime spend
 */

'use strict';

const db          = require('../db');
const { AppError } = require('../middleware/errorHandler');
const logger      = require('../utils/logger');

// ──────────────────────────────────────────────
// Executive Dashboard Overview
// ──────────────────────────────────────────────

/**
 * getDashboardStats({ lowStockThreshold = 10 })
 *
 * Executes 4 optimized parallel SQL queries:
 *   Q1: Order & Revenue aggregates (total revenue, count by status)
 *   Q2: Product & Inventory aggregates (total products, low stock count, out of stock count)
 *   Q3: User aggregates (total users, customer vs admin counts)
 *   Q4: 5 most recent orders with customer details
 */
async function getDashboardStats({ lowStockThreshold = 10 } = {}) {
  const threshold = Math.max(0, parseInt(lowStockThreshold) || 10);

  const [orderStatsRes, productStatsRes, userStatsRes, recentOrdersRes] = await Promise.all([
    // Q1: Revenue & Order status breakdown using conditional SQL aggregation
    db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) AS total_revenue,
        COUNT(*)                                                                        AS total_orders,
        COUNT(*) FILTER (WHERE status = 'PENDING')                                     AS pending_orders,
        COUNT(*) FILTER (WHERE status = 'CONFIRMED')                                   AS confirmed_orders,
        COUNT(*) FILTER (WHERE status = 'PROCESSING')                                  AS processing_orders,
        COUNT(*) FILTER (WHERE status = 'SHIPPED')                                     AS shipped_orders,
        COUNT(*) FILTER (WHERE status = 'DELIVERED')                                   AS delivered_orders,
        COUNT(*) FILTER (WHERE status = 'CANCELLED')                                   AS cancelled_orders
      FROM orders
    `),

    // Q2: Inventory & Catalog metrics
    db.query(`
      SELECT
        COUNT(*)                                                                       AS total_products,
        COUNT(*) FILTER (WHERE p.is_active = TRUE)                                      AS active_products,
        COUNT(*) FILTER (WHERE p.is_active = TRUE AND (i.quantity - i.reserved_quantity) <= $1 AND (i.quantity - i.reserved_quantity) > 0) AS low_stock_count,
        COUNT(*) FILTER (WHERE p.is_active = TRUE AND (i.quantity - i.reserved_quantity) <= 0)  AS out_of_stock_count
      FROM products p
      LEFT JOIN inventory i ON i.product_id = p.id
    `, [threshold]),

    // Q3: User counts
    db.query(`
      SELECT
        COUNT(*)                                   AS total_users,
        COUNT(*) FILTER (WHERE role = 'CUSTOMER')  AS customer_count,
        COUNT(*) FILTER (WHERE role = 'ADMIN')     AS admin_count
      FROM users
    `),

    // Q4: Top 5 recent orders
    db.query(`
      SELECT
        o.id,
        o.status,
        o.total_amount,
        o.created_at,
        u.id    AS customer_id,
        u.name  AS customer_name,
        u.email AS customer_email
      FROM orders o
      JOIN users u ON u.id = o.user_id
      ORDER BY o.created_at DESC
      LIMIT 5
    `),
  ]);

  const oStats = orderStatsRes.rows[0];
  const pStats = productStatsRes.rows[0];
  const uStats = userStatsRes.rows[0];

  return {
    revenue: {
      totalRevenue: parseFloat(oStats.total_revenue),
    },
    orders: {
      total:      parseInt(oStats.total_orders),
      pending:    parseInt(oStats.pending_orders),
      confirmed:  parseInt(oStats.confirmed_orders),
      processing: parseInt(oStats.processing_orders),
      shipped:    parseInt(oStats.shipped_orders),
      delivered:  parseInt(oStats.delivered_orders),
      cancelled:  parseInt(oStats.cancelled_orders),
    },
    inventory: {
      lowStockThreshold: threshold,
      totalProducts:     parseInt(pStats.total_products),
      activeProducts:    parseInt(pStats.active_products),
      lowStockCount:     parseInt(pStats.low_stock_count),
      outOfStockCount:   parseInt(pStats.out_of_stock_count),
    },
    users: {
      total:     parseInt(uStats.total_users),
      customers: parseInt(uStats.customer_count),
      admins:    parseInt(uStats.admin_count),
    },
    recentOrders: recentOrdersRes.rows.map((r) => ({
      id:          r.id,
      status:      r.status,
      totalAmount: parseFloat(r.total_amount),
      createdAt:   r.created_at,
      customer: {
        id:    r.customer_id,
        name:  r.customer_name,
        email: r.customer_email,
      },
    })),
  };
}

// ──────────────────────────────────────────────
// Analytics: Top Selling Products
// ──────────────────────────────────────────────

async function getTopSellingProducts({ limit = 5 } = {}) {
  const safeLimit = Math.min(50, Math.max(1, parseInt(limit) || 5));

  const { rows } = await db.query(`
    SELECT
      p.id,
      p.name,
      p.category,
      p.price,
      COALESCE(SUM(oi.quantity), 0)::INTEGER                     AS total_quantity_sold,
      COALESCE(SUM(oi.quantity * oi.unit_price), 0)::NUMERIC(12,2) AS total_revenue_generated
    FROM order_items oi
    JOIN orders o   ON o.id = oi.order_id
    JOIN products p ON p.id = oi.product_id
    WHERE o.status != 'CANCELLED'
    GROUP BY p.id, p.name, p.category, p.price
    ORDER BY total_quantity_sold DESC, total_revenue_generated DESC
    LIMIT $1
  `, [safeLimit]);

  return {
    limit: safeLimit,
    products: rows.map((r) => ({
      id:                    r.id,
      name:                  r.name,
      category:              r.category,
      price:                 parseFloat(r.price),
      totalQuantitySold:     parseInt(r.total_quantity_sold),
      totalRevenueGenerated: parseFloat(r.total_revenue_generated),
    })),
  };
}

// ──────────────────────────────────────────────
// Analytics: Category Sales Breakdown
// ──────────────────────────────────────────────

async function getCategorySales() {
  const { rows } = await db.query(`
    SELECT
      p.category,
      COUNT(DISTINCT p.id)::INTEGER                              AS product_count,
      COALESCE(SUM(oi.quantity), 0)::INTEGER                     AS items_sold,
      COALESCE(SUM(oi.quantity * oi.unit_price), 0)::NUMERIC(12,2) AS total_revenue
    FROM products p
    LEFT JOIN order_items oi ON oi.product_id = p.id
    LEFT JOIN orders o       ON o.id = oi.order_id AND o.status != 'CANCELLED'
    GROUP BY p.category
    ORDER BY total_revenue DESC, items_sold DESC
  `);

  return {
    categories: rows.map((r) => ({
      category:     r.category,
      productCount: parseInt(r.product_count),
      itemsSold:    parseInt(r.items_sold),
      totalRevenue: parseFloat(r.total_revenue),
    })),
  };
}

// ──────────────────────────────────────────────
// System Health & Metrics
// ──────────────────────────────────────────────

async function getSystemHealth() {
  const pool = db.pool;

  // Recent audit log activity count
  const { rows: [adjStats] } = await db.query(`
    SELECT COUNT(*)::INTEGER AS total_adjustments FROM inventory_adjustments
  `);

  const mem = process.memoryUsage();

  return {
    status: 'HEALTHY',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: {
      connected: true,
      pool: {
        totalCount:   pool.totalCount,
        idleCount:    pool.idleCount,
        waitingCount: pool.waitingCount,
      },
    },
    systemMemory: {
      rssMb:       Math.round((mem.rss / 1024 / 1024) * 100) / 100,
      heapTotalMb: Math.round((mem.heapTotal / 1024 / 1024) * 100) / 100,
      heapUsedMb:  Math.round((mem.heapUsed / 1024 / 1024) * 100) / 100,
    },
    auditTrail: {
      totalInventoryAdjustments: adjStats.total_adjustments,
    },
  };
}

// ──────────────────────────────────────────────
// User Management: List Users
// ──────────────────────────────────────────────

async function listUsers({ page = 1, limit = 20, role = null, search = null } = {}) {
  const safePage  = Math.max(1, parseInt(page)  || 1);
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit) || 20));
  const offset    = (safePage - 1) * safeLimit;

  const conditions = [];
  const params     = [];

  if (role) {
    params.push(role.toUpperCase());
    conditions.push(`u.role = $${params.length}`);
  }

  if (search) {
    params.push(`%${search.trim().toLowerCase()}%`);
    conditions.push(`(LOWER(u.name) LIKE $${params.length} OR LOWER(u.email) LIKE $${params.length})`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRes, dataRes] = await Promise.all([
    db.query(`SELECT COUNT(*) AS total FROM users u ${whereClause}`, params),
    db.query(`
      SELECT
        u.id,
        u.name,
        u.email,
        u.role,
        u.created_at,
        COUNT(o.id)::INTEGER                                                            AS order_count,
        COALESCE(SUM(CASE WHEN o.status != 'CANCELLED' THEN o.total_amount ELSE 0 END), 0)::NUMERIC(12,2) AS total_spent
      FROM users u
      LEFT JOIN orders o ON o.user_id = u.id
      ${whereClause}
      GROUP BY u.id
      ORDER BY u.created_at DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `, [...params, safeLimit, offset]),
  ]);

  const total = parseInt(countRes.rows[0].total);

  return {
    users: dataRes.rows.map((r) => ({
      id:         r.id,
      name:       r.name,
      email:      r.email,
      role:       r.role,
      orderCount: parseInt(r.order_count),
      totalSpent: parseFloat(r.total_spent),
      createdAt:  r.created_at,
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
// User Management: User Details
// ──────────────────────────────────────────────

async function getUserDetails(targetUserId) {
  const { rows: [user] } = await db.query(`
    SELECT
      u.id,
      u.name,
      u.email,
      u.role,
      u.created_at,
      COUNT(o.id)::INTEGER                                                            AS order_count,
      COALESCE(SUM(CASE WHEN o.status != 'CANCELLED' THEN o.total_amount ELSE 0 END), 0)::NUMERIC(12,2) AS total_spent
    FROM users u
    LEFT JOIN orders o ON o.user_id = u.id
    WHERE u.id = $1
    GROUP BY u.id
  `, [targetUserId]);

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  // Fetch recent orders for this user
  const { rows: orders } = await db.query(`
    SELECT id, status, total_amount, created_at
    FROM orders
    WHERE user_id = $1
    ORDER BY created_at DESC
    LIMIT 10
  `, [targetUserId]);

  return {
    user: {
      id:         user.id,
      name:       user.name,
      email:      user.email,
      role:       user.role,
      orderCount: parseInt(user.order_count),
      totalSpent: parseFloat(user.total_spent),
      createdAt:  user.created_at,
    },
    recentOrders: orders.map((o) => ({
      id:          o.id,
      status:      o.status,
      totalAmount: parseFloat(o.total_amount),
      createdAt:   o.created_at,
    })),
  };
}

module.exports = {
  getDashboardStats,
  getTopSellingProducts,
  getCategorySales,
  getSystemHealth,
  listUsers,
  getUserDetails,
};
