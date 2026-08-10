/**
 * controllers/order.controller.js — Orders HTTP Layer
 */

'use strict';

const orderService = require('../services/order.service');

// POST /api/orders — place order from cart
async function placeOrder(req, res, next) {
  try {
    const result = await orderService.placeOrder(req.user.id);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// GET /api/orders — list orders (user: own; admin: all with filters)
async function listOrders(req, res, next) {
  try {
    const { page, limit, status, userId: targetUserId } = req.query;
    const result = await orderService.listOrders(
      req.user.id,
      req.user.role,
      { page, limit, status, targetUserId }
    );
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// GET /api/orders/:id — single order
async function getOrder(req, res, next) {
  try {
    const order = await orderService.getOrder(
      req.params.id,
      req.user.id,
      req.user.role
    );
    res.status(200).json({ success: true, data: { order } });
  } catch (err) {
    next(err);
  }
}

// POST /api/orders/:id/cancel — user cancels order
async function cancelOrder(req, res, next) {
  try {
    const order = await orderService.cancelOrder(req.params.id, req.user.id);
    res.status(200).json({ success: true, data: { order } });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/orders/:id/status — admin updates order status
async function updateOrderStatus(req, res, next) {
  try {
    const { status } = req.body;
    const order = await orderService.updateOrderStatus(
      req.params.id,
      status,
      req.user.id
    );
    res.status(200).json({ success: true, data: { order } });
  } catch (err) {
    next(err);
  }
}

module.exports = { placeOrder, listOrders, getOrder, cancelOrder, updateOrderStatus };
