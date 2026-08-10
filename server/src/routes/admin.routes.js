/**
 * routes/admin.routes.js — Admin Dashboard & System Management Routes
 *
 * ALL endpoints strictly guarded by authenticate + requireRole('ADMIN').
 *
 * Routes:
 *   GET /api/admin/dashboard/stats       — executive dashboard overview metrics
 *   GET /api/admin/analytics/top-products — top-selling products by volume & revenue
 *   GET /api/admin/analytics/category-sales — sales & revenue grouped by product category
 *   GET /api/admin/system/health         — database connection pool & system runtime metrics
 *   GET /api/admin/users                 — paginated user list with order spend summaries
 *   GET /api/admin/users/:id             — detailed profile & order history for a single user
 */

'use strict';

const express = require('express');
const router  = express.Router();

const adminController                  = require('../controllers/admin.controller');
const { authenticate, requireRole }   = require('../middleware/authenticate');

// All admin routes require valid JWT + ADMIN role
router.use(authenticate, requireRole('ADMIN'));

// GET /api/admin/dashboard/stats?lowStockThreshold=10
router.get('/dashboard/stats', adminController.getDashboardStats);

// GET /api/admin/analytics/top-products?limit=5
router.get('/analytics/top-products', adminController.getTopSellingProducts);

// GET /api/admin/analytics/category-sales
router.get('/analytics/category-sales', adminController.getCategorySales);

// GET /api/admin/system/health
router.get('/system/health', adminController.getSystemHealth);

// GET /api/admin/users?page=1&limit=20&role=CUSTOMER&search=alice
router.get('/users', adminController.listUsers);

// GET /api/admin/users/:id
router.get('/users/:id', adminController.getUserDetails);

module.exports = router;
