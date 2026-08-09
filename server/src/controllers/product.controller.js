/**
 * controllers/product.controller.js — Products HTTP Layer
 *
 * Thin controller pattern: extract → call service → respond.
 * Query parameters are extracted and typed here, then passed to the service.
 *
 * Note on query param typing:
 *   All query params arrive as strings (HTTP is text-based).
 *   The service handles coercion with parseFloat/parseInt, but we extract
 *   named params here so the service receives a clean object.
 */

'use strict';

const productService = require('../services/product.service');

// ──────────────────────────────────────────────
// GET /api/products
// ──────────────────────────────────────────────

async function listProducts(req, res, next) {
  try {
    const {
      page, limit, search, category,
      minPrice, maxPrice, inStock, sortBy,
    } = req.query;

    const result = await productService.listProducts({
      page, limit, search, category,
      minPrice, maxPrice, inStock, sortBy,
    });

    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────
// GET /api/products/categories
// ──────────────────────────────────────────────

async function getCategories(req, res, next) {
  try {
    const categories = await productService.getCategories();
    res.status(200).json({ success: true, data: { categories } });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────
// GET /api/products/:id
// ──────────────────────────────────────────────

async function getProduct(req, res, next) {
  try {
    const product = await productService.getProductById(req.params.id);

    // Regular users can't see inactive products (isActive check)
    if (!product.isActive && (!req.user || req.user.role !== 'ADMIN')) {
      const { AppError } = require('../middleware/errorHandler');
      return next(new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND'));
    }

    res.status(200).json({ success: true, data: { product } });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────
// POST /api/products  [ADMIN only]
// ──────────────────────────────────────────────

async function createProduct(req, res, next) {
  try {
    const { name, description, price, category, imageUrl, initialStock } = req.body;

    const product = await productService.createProduct({
      name, description, price, category, imageUrl, initialStock,
    });

    res.status(201).json({ success: true, data: { product } });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────
// PATCH /api/products/:id  [ADMIN only]
// ──────────────────────────────────────────────

async function updateProduct(req, res, next) {
  try {
    const product = await productService.updateProduct(req.params.id, req.body);
    res.status(200).json({ success: true, data: { product } });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────
// DELETE /api/products/:id  [ADMIN only]
// ──────────────────────────────────────────────

async function deleteProduct(req, res, next) {
  try {
    const result = await productService.deleteProduct(req.params.id);
    res.status(200).json({
      success: true,
      data: { message: `Product "${result.name}" deactivated successfully`, id: result.id },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { listProducts, getCategories, getProduct, createProduct, updateProduct, deleteProduct };
