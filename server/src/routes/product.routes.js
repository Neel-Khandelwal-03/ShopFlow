/**
 * routes/product.routes.js — Product Routes
 *
 * Public routes (no auth required):
 *   GET  /api/products            — list with filters/search/pagination
 *   GET  /api/products/categories — distinct category list for filter UI
 *   GET  /api/products/:id        — single product detail
 *
 * Admin-only routes (requires JWT + ADMIN role):
 *   POST   /api/products          — create product + seed inventory
 *   PATCH  /api/products/:id      — partial update
 *   DELETE /api/products/:id      — soft delete
 *
 * Route ordering matters in Express:
 *   /categories is defined BEFORE /:id to prevent "categories" being
 *   treated as a UUID parameter. Express matches routes top-to-bottom.
 */

'use strict';

const express = require('express');
const router  = express.Router();

const productController          = require('../controllers/product.controller');
const { authenticate, requireRole } = require('../middleware/authenticate');
const { optionalAuthenticate }   = require('../middleware/authenticate');
const { validate }               = require('../middleware/validate');

// ──────────────────────────────────────────────
// Public routes
// ──────────────────────────────────────────────

// GET /api/products?page=1&limit=20&search=headphones&category=Electronics
// optionalAuthenticate: req.user is attached if token present (used for future
// personalization features) but request succeeds without authentication.
router.get('/', optionalAuthenticate, productController.listProducts);

// GET /api/products/categories — must be BEFORE /:id to avoid routing conflict
router.get('/categories', productController.getCategories);

// GET /api/products/:id
// optionalAuthenticate allows admins to view inactive products (controlled in controller)
router.get('/:id', optionalAuthenticate, productController.getProduct);

// ──────────────────────────────────────────────
// Admin-only routes
// ──────────────────────────────────────────────

// authenticate: verify JWT and attach req.user
// requireRole('ADMIN'): reject any non-ADMIN user with 403

// POST /api/products
router.post(
  '/',
  authenticate,
  requireRole('ADMIN'),
  validate('createProduct'),
  productController.createProduct
);

// PATCH /api/products/:id
router.patch(
  '/:id',
  authenticate,
  requireRole('ADMIN'),
  validate('updateProduct'),
  productController.updateProduct
);

// DELETE /api/products/:id
router.delete(
  '/:id',
  authenticate,
  requireRole('ADMIN'),
  productController.deleteProduct
);

module.exports = router;
