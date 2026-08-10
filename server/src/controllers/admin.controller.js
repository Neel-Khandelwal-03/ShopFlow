/**
 * controllers/admin.controller.js — Admin Dashboard HTTP Layer
 */

'use strict';

const adminService = require('../services/admin.service');

// GET /api/admin/dashboard/stats
async function getDashboardStats(req, res, next) {
  try {
    const { lowStockThreshold } = req.query;
    const stats = await adminService.getDashboardStats({ lowStockThreshold });
    res.status(200).json({ success: true, data: stats });
  } catch (err) {
    next(err);
  }
}

// GET /api/admin/analytics/top-products
async function getTopSellingProducts(req, res, next) {
  try {
    const { limit } = req.query;
    const result = await adminService.getTopSellingProducts({ limit });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// GET /api/admin/analytics/category-sales
async function getCategorySales(req, res, next) {
  try {
    const result = await adminService.getCategorySales();
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// GET /api/admin/system/health
async function getSystemHealth(req, res, next) {
  try {
    const result = await adminService.getSystemHealth();
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// GET /api/admin/users
async function listUsers(req, res, next) {
  try {
    const { page, limit, role, search } = req.query;
    const result = await adminService.listUsers({ page, limit, role, search });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// GET /api/admin/users/:id
async function getUserDetails(req, res, next) {
  try {
    const result = await adminService.getUserDetails(req.params.id);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDashboardStats,
  getTopSellingProducts,
  getCategorySales,
  getSystemHealth,
  listUsers,
  getUserDetails,
};
