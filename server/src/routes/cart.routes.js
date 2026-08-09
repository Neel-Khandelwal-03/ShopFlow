/**
 * routes/cart.routes.js — Shopping Cart Routes
 *
 * ALL cart routes require authentication (regular user or admin).
 * No ADMIN-only restriction — every user manages their own cart.
 *
 * Routes:
 *   GET    /api/cart              — get (or create) current user's cart
 *   POST   /api/cart/items        — add item to cart (upsert)
 *   PUT    /api/cart/items/:id    — set item quantity (absolute, not delta)
 *   DELETE /api/cart/items/:id    — remove specific item
 *   DELETE /api/cart              — clear all items from cart
 *
 * Route ordering note:
 *   /api/cart/items/:id must be defined BEFORE a potential bare /api/cart/:id
 *   to prevent routing conflicts. In practice our cart routes are simple enough
 *   that there's no ambiguity here.
 */

'use strict';

const express = require('express');
const router  = express.Router();

const cartController   = require('../controllers/cart.controller');
const { authenticate } = require('../middleware/authenticate');
const { validate }     = require('../middleware/validate');

// All cart routes require a valid JWT — cart is user-specific
router.use(authenticate);

// GET  /api/cart
router.get('/', cartController.getCart);

// POST /api/cart/items — add or accumulate item quantity
router.post('/items', validate('addCartItem'), cartController.addItem);

// PUT  /api/cart/items/:itemId — set absolute quantity
router.put('/items/:itemId', validate('updateCartItem'), cartController.updateItem);

// DELETE /api/cart/items/:itemId — remove one item
router.delete('/items/:itemId', cartController.removeItem);

// DELETE /api/cart — clear all items
router.delete('/', cartController.clearCart);

module.exports = router;
