/**
 * middleware/validate.js — Request Validation Middleware
 *
 * Uses Joi for schema-based input validation.
 * Runs BEFORE controllers so invalid data never reaches business logic.
 *
 * Two layers of validation exist in this system:
 *   1. Database constraints (CHECK, UNIQUE, NOT NULL) — the last line of defense
 *   2. This middleware — user-friendly error messages, runs first
 *
 * Joi is chosen over express-validator because:
 *   - Schema is declared as a plain JS object (easier to read and test)
 *   - Built-in coercion (converts "  Hello  " → "Hello" via .trim())
 *   - stripUnknown removes extra fields the client shouldn't be sending
 *   - abortEarly: false collects ALL validation errors in one pass
 */

'use strict';

const Joi = require('joi');
const { AppError } = require('./errorHandler');

// ──────────────────────────────────────────────
// Reusable field schemas
// ──────────────────────────────────────────────

// Password rules enforce a minimum security bar.
// We check for uppercase, lowercase, and digit without being overly complex.
// The application does NOT check against breach databases (that's a Checkpoint 12 concern).
const passwordField = Joi.string()
  .min(8)
  .max(128) // Prevent DoS via enormous bcrypt input
  .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
  .messages({
    'string.pattern.base': 'Password must contain at least one uppercase letter, one lowercase letter, and one number',
    'string.min':          'Password must be at least 8 characters',
    'string.max':          'Password must not exceed 128 characters',
  });

// ──────────────────────────────────────────────
// Validation schemas (one per request type)
// ──────────────────────────────────────────────

const schemas = {
  register: Joi.object({
    name:     Joi.string().trim().min(2).max(100).required()
                .messages({ 'string.min': 'Name must be at least 2 characters' }),
    email:    Joi.string().email().lowercase().trim().max(255).required()
                .messages({ 'string.email': 'Please provide a valid email address' }),
    password: passwordField.required(),
  }),

  login: Joi.object({
    email:    Joi.string().email().lowercase().trim().required(),
    password: Joi.string().required(),
  }),

  updateProfile: Joi.object({
    name:  Joi.string().trim().min(2).max(100).optional()
             .messages({ 'string.min': 'Name must be at least 2 characters' }),
    email: Joi.string().email().lowercase().trim().max(255).optional()
             .messages({ 'string.email': 'Please provide a valid email address' }),
  }).min(1).messages({
    'object.min': 'At least one field (name or email) must be provided for update',
  }),

  // ── Product schemas (Checkpoint 4) ────────────────────────────────────────

  createProduct: Joi.object({
    name:         Joi.string().trim().min(2).max(255).required(),
    description:  Joi.string().trim().max(5000).allow('', null).optional(),
    price:        Joi.number().positive().precision(2).max(999999.99).required()
                    .messages({ 'number.positive': 'Price must be a positive number' }),
    category:     Joi.string().trim().min(1).max(100).required(),
    imageUrl:     Joi.string().uri().max(2048).allow('', null).optional()
                    .messages({ 'string.uri': 'imageUrl must be a valid URL' }),
    initialStock: Joi.number().integer().min(0).max(1000000).default(0).optional()
                    .messages({ 'number.min': 'Initial stock cannot be negative' }),
  }),

  // PATCH: every field is optional, but at least one must be present.
  // The service enforces the "at least one" check.
  updateProduct: Joi.object({
    name:         Joi.string().trim().min(2).max(255).optional(),
    description:  Joi.string().trim().max(5000).allow('', null).optional(),
    price:        Joi.number().positive().precision(2).max(999999.99).optional(),
    category:     Joi.string().trim().min(1).max(100).optional(),
    imageUrl:     Joi.string().uri().max(2048).allow('', null).optional(),
    isActive:     Joi.boolean().optional(),
  }).min(1).messages({
    'object.min': 'At least one field must be provided for update',
  }),

  // ── Inventory schemas (Checkpoint 5) ──────────────────────────────────────

  adjustStock: Joi.object({
    // delta must be a non-zero integer — positive adds stock, negative removes it
    delta: Joi.number().integer().not(0).required()
      .messages({
        'number.base':    'delta must be an integer',
        'any.invalid':    'delta cannot be zero',
        'number.integer': 'delta must be a whole number',
        'any.required':   'delta is required',
      }),
    reason: Joi.string().trim().min(3).max(500).required()
      .messages({ 'string.min': 'reason must be at least 3 characters' }),
    adjustmentType: Joi.string()
      .valid('MANUAL_ADD', 'MANUAL_REMOVE', 'INITIAL_STOCK')
      .optional(),
  }),

  // ── Cart schemas (Checkpoint 6) ────────────────────────────────────────────

  addCartItem: Joi.object({
    productId: Joi.string().uuid().required()
      .messages({ 'string.uuid': 'productId must be a valid UUID' }),
    // quantity must be 1-999 per add operation.
    // We don't allow 0 here — to remove, use the DELETE endpoint.
    quantity: Joi.number().integer().min(1).max(999).required()
      .messages({
        'number.min':     'quantity must be at least 1',
        'number.max':     'quantity cannot exceed 999 per request',
        'number.integer': 'quantity must be a whole number',
      }),
  }),

  updateCartItem: Joi.object({
    // Allows 0 to trigger implicit removal (mirrors PUT semantics)
    quantity: Joi.number().integer().min(0).max(999).required()
      .messages({
        'number.min':     'quantity cannot be negative',
        'number.max':     'quantity cannot exceed 999',
        'number.integer': 'quantity must be a whole number',
      }),
  }),

  // ── Order schemas (Checkpoint 7) ───────────────────────────────────────────

  // Admin-only: advance order status through the lifecycle
  updateOrderStatus: Joi.object({
    status: Joi.string()
      .valid('CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED')
      .required()
      .messages({
        'any.only':    'status must be one of: CONFIRMED, PROCESSING, SHIPPED, DELIVERED, CANCELLED',
        'any.required': 'status is required',
      }),
  }),
};

// ──────────────────────────────────────────────
// Middleware factory
// ──────────────────────────────────────────────

/**
 * validate(schemaName)
 * Returns an Express middleware that validates req.body against the named schema.
 * On success: replaces req.body with sanitized (trimmed, lowercased) values.
 * On failure: passes a 400 AppError with all validation messages.
 */
function validate(schemaName) {
  const schema = schemas[schemaName];
  if (!schema) {
    throw new Error(`[validate] Unknown schema: "${schemaName}". Add it to middleware/validate.js`);
  }

  return (req, res, next) => {
    const { error, value } = schema.validate(req.body, {
      abortEarly:    false, // Collect all errors, not just the first
      stripUnknown:  true,  // Remove fields not in the schema (prevents mass assignment)
      convert:       true,  // Apply coercions (trim, lowercase) defined in schema
    });

    if (error) {
      const messages = error.details.map((d) => d.message).join('; ');
      return next(new AppError(messages, 400, 'VALIDATION_ERROR'));
    }

    req.body = value; // Replace raw body with sanitized version
    next();
  };
}

module.exports = { validate };
