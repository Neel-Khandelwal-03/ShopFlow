/**
 * routes/order.routes.js — Order Routes
 *
 * POST   /api/orders              — place order from cart (any authenticated user)
 * GET    /api/orders              — list orders (user: own; admin: all + filters)
 * GET    /api/orders/:id          — get order details (user: own; admin: any)
 * POST   /api/orders/:id/cancel   — user cancels their own order
 * PATCH  /api/orders/:id/status   — admin advances order status
 */

'use strict';

const express = require('express');
const router  = express.Router();

const orderController                    = require('../controllers/order.controller');
const { authenticate, requireRole }      = require('../middleware/authenticate');
const { validate }                       = require('../middleware/validate');

// All order routes require authentication
router.use(authenticate);

// POST /api/orders — checkout
router.post('/', orderController.placeOrder);

// GET /api/orders
router.get('/', orderController.listOrders);

// GET /api/orders/:id
router.get('/:id', orderController.getOrder);

// POST /api/orders/:id/cancel — user cancels, no admin role required
router.post('/:id/cancel', orderController.cancelOrder);

// PATCH /api/orders/:id/status — admin only
router.patch(
  '/:id/status',
  requireRole('ADMIN'),
  validate('updateOrderStatus'),
  orderController.updateOrderStatus
);

module.exports = router;
