/**
 * controllers/inventory.controller.js — Inventory HTTP Layer
 */

'use strict';

const inventoryService = require('../services/inventory.service');

// GET /api/inventory
async function listInventory(req, res, next) {
  try {
    const { page, limit, includeInactive } = req.query;
    const result = await inventoryService.listInventory({
      page,
      limit,
      includeInactive: includeInactive === 'true',
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// GET /api/inventory/low-stock?threshold=10
async function getLowStockAlerts(req, res, next) {
  try {
    const { threshold } = req.query;
    const result = await inventoryService.getLowStockAlerts(threshold);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// GET /api/inventory/:productId
async function getInventory(req, res, next) {
  try {
    const inventory = await inventoryService.getInventory(req.params.productId);
    res.status(200).json({ success: true, data: { inventory } });
  } catch (err) {
    next(err);
  }
}

// POST /api/inventory/:productId/adjust
async function adjustStock(req, res, next) {
  try {
    const { delta, reason, adjustmentType } = req.body;
    const result = await inventoryService.adjustStock({
      productId:      req.params.productId,
      delta:          parseInt(delta),
      reason,
      adjustedBy:     req.user.id,   // From authenticate middleware
      adjustmentType: adjustmentType || (delta > 0 ? 'MANUAL_ADD' : 'MANUAL_REMOVE'),
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// GET /api/inventory/:productId/adjustments
async function getAdjustmentHistory(req, res, next) {
  try {
    const { page, limit } = req.query;
    const result = await inventoryService.getAdjustmentHistory(
      req.params.productId,
      { page, limit }
    );
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

module.exports = { listInventory, getLowStockAlerts, getInventory, adjustStock, getAdjustmentHistory };
