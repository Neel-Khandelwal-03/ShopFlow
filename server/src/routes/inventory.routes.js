/**
 * routes/inventory.routes.js — Inventory Management Routes
 *
 * ALL inventory routes require ADMIN role.
 * Inventory management is an internal operation — not exposed to regular users.
 *
 * Routes:
 *   GET  /api/inventory                          — list all inventory (paginated)
 *   GET  /api/inventory/low-stock                — products below stock threshold
 *   GET  /api/inventory/:productId               — inventory for one product
 *   POST /api/inventory/:productId/adjust        — adjust stock (SELECT FOR UPDATE)
 *   GET  /api/inventory/:productId/adjustments   — audit trail for one product
 *
 * Route ordering: /low-stock defined before /:productId to prevent
 * "low-stock" being interpreted as a productId UUID.
 */

'use strict';

const express = require('express');
const router  = express.Router();

const inventoryController              = require('../controllers/inventory.controller');
const { authenticate, requireRole }   = require('../middleware/authenticate');
const { validate }                    = require('../middleware/validate');

// All inventory routes require authentication + ADMIN role
// Apply globally to this router rather than per-route
router.use(authenticate, requireRole('ADMIN'));

// GET /api/inventory?page=1&limit=20&includeInactive=false
router.get('/', inventoryController.listInventory);

// GET /api/inventory/low-stock?threshold=10
// MUST be before /:productId or "low-stock" is parsed as a UUID
router.get('/low-stock', inventoryController.getLowStockAlerts);

// GET /api/inventory/:productId
router.get('/:productId', inventoryController.getInventory);

// POST /api/inventory/:productId/adjust
router.post('/:productId/adjust', validate('adjustStock'), inventoryController.adjustStock);

// GET /api/inventory/:productId/adjustments?page=1&limit=20
router.get('/:productId/adjustments', inventoryController.getAdjustmentHistory);

module.exports = router;
