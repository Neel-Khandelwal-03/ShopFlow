/**
 * errorHandler.js — Centralized Error Handling Middleware
 *
 * Every API error in ShopFlow eventually flows through these two handlers.
 * 
 * Engineering rationale: Centralized error handling means:
 *  - Consistent response format across all endpoints
 *  - Stack traces never leak to the client in production
 *  - Single place to add monitoring/alerting hooks
 *  - Errors from any async route are caught here
 *
 * Convention: When throwing errors in services/controllers, attach a
 * `statusCode` and `errorCode` property to the Error object. The handler
 * reads those and formats the response accordingly.
 */

'use strict';

const logger = require('../utils/logger');

// ──────────────────────────────────────────────
// AppError — structured, throwable error class
// ──────────────────────────────────────────────

/**
 * AppError extends the native Error with two additional fields:
 *  - statusCode: HTTP status to send to the client
 *  - errorCode:  Machine-readable identifier (e.g. "PRODUCT_NOT_FOUND")
 *
 * Usage anywhere in the codebase:
 *   throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
 */
class AppError extends Error {
  constructor(message, statusCode = 500, errorCode = 'INTERNAL_ERROR') {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.isOperational = true; // Flag: expected, handled error (not a bug)

    // Capture V8 stack trace excluding this constructor frame
    Error.captureStackTrace(this, this.constructor);
  }
}

// ──────────────────────────────────────────────
// 404 handler — for routes that don't exist
// ──────────────────────────────────────────────

const notFoundHandler = (req, res, next) => {
  next(new AppError(`Route ${req.method} ${req.originalUrl} not found`, 404, 'ROUTE_NOT_FOUND'));
};

// ──────────────────────────────────────────────
// Global error handler — must have 4 parameters
// ──────────────────────────────────────────────

/**
 * Express identifies error-handling middleware by its 4-argument signature: (err, req, res, next).
 * All errors thrown or passed to next(err) land here.
 */
const globalErrorHandler = (err, req, res, next) => { // eslint-disable-line no-unused-vars
  // Default to 500 if no status code is set
  const statusCode = err.statusCode || 500;
  const errorCode = err.errorCode || 'INTERNAL_ERROR';

  // Log the error — include stack in development, omit in production to avoid noise
  if (statusCode >= 500) {
    logger.error('Server error', {
      message: err.message,
      errorCode,
      statusCode,
      path: req.originalUrl,
      method: req.method,
      stack: process.env.NODE_ENV !== 'production' ? err.stack : undefined,
    });
  } else {
    logger.warn('Client error', {
      message: err.message,
      errorCode,
      statusCode,
      path: req.originalUrl,
      method: req.method,
    });
  }

  // ─── Send response ───────────────────────────────────────────────────────────
  const response = {
    success: false,
    error: {
      code: errorCode,
      message: err.isOperational
        ? err.message                     // Safe to expose: we wrote this message
        : 'An unexpected error occurred', // Hide implementation details of unexpected bugs
    },
  };

  // Expose stack trace only in development (extremely helpful for debugging)
  if (process.env.NODE_ENV === 'development' && err.stack) {
    response.error.stack = err.stack;
  }

  res.status(statusCode).json(response);
};

module.exports = { AppError, notFoundHandler, globalErrorHandler };
