/**
 * controllers/cart.controller.js — Cart HTTP Layer
 */

'use strict';

const cartService = require('../services/cart.service');

// GET /api/cart
async function getCart(req, res, next) {
  try {
    const cart = await cartService.getCart(req.user.id);
    res.status(200).json({ success: true, data: { cart } });
  } catch (err) {
    next(err);
  }
}

// POST /api/cart/items
async function addItem(req, res, next) {
  try {
    const { productId, quantity } = req.body;
    const cart = await cartService.addItem(req.user.id, { productId, quantity });
    res.status(200).json({ success: true, data: { cart } });
  } catch (err) {
    next(err);
  }
}

// PUT /api/cart/items/:itemId
async function updateItem(req, res, next) {
  try {
    const { quantity } = req.body;
    const cart = await cartService.updateItemQuantity(
      req.user.id,
      req.params.itemId,
      quantity
    );
    res.status(200).json({ success: true, data: { cart } });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/cart/items/:itemId
async function removeItem(req, res, next) {
  try {
    const cart = await cartService.removeItem(req.user.id, req.params.itemId);
    res.status(200).json({ success: true, data: { cart } });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/cart
async function clearCart(req, res, next) {
  try {
    const cart = await cartService.clearCart(req.user.id);
    res.status(200).json({
      success: true,
      data: { cart, message: 'Cart cleared successfully' },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getCart, addItem, updateItem, removeItem, clearCart };
