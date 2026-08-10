/**
 * docs/swagger.js — OpenAPI 3.0 Specification & Swagger UI Setup
 *
 * Configures swagger-jsdoc and exports swaggerUi middleware.
 * Exposes:
 *   - /api/docs      — Interactive Swagger UI
 *   - /api/docs.json — Raw OpenAPI 3.0 JSON Specification
 */

'use strict';

const swaggerJSDoc = require('swagger-jsdoc');
const swaggerUi    = require('swagger-ui-express');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title:       'ShopFlow E-Commerce Platform API',
      version:     '1.0.0',
      description: 'Production-ready E-Commerce Management Platform API documentation built for high scale, concurrency, and security.',
      contact: {
        name:  'ShopFlow Engineering Team',
        email: 'api@shopflow.com',
      },
    },
    servers: [
      {
        url:         'http://localhost:5000',
        description: 'Local Development Server',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type:         'http',
          scheme:       'bearer',
          bearerFormat: 'JWT',
          description:  'Enter your JWT Access Token. Example: Bearer <token>',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            error: {
              type: 'object',
              properties: {
                code:    { type: 'string', example: 'VALIDATION_ERROR' },
                message: { type: 'string', example: 'Invalid request body' },
              },
            },
          },
        },
        User: {
          type: 'object',
          properties: {
            id:        { type: 'string', format: 'uuid', example: '018f3a58-8b9a-7c9d-8e1f-2a3b4c5d6e7f' },
            name:      { type: 'string', example: 'Alice Smith' },
            email:     { type: 'string', format: 'email', example: 'alice@example.com' },
            role:      { type: 'string', enum: ['CUSTOMER', 'ADMIN'], example: 'CUSTOMER' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        Product: {
          type: 'object',
          properties: {
            id:                { type: 'string', format: 'uuid' },
            name:              { type: 'string', example: 'Wireless Mechanical Keyboard' },
            description:       { type: 'string', example: 'RGB backlit tactile switches' },
            price:             { type: 'number', format: 'float', example: 129.99 },
            category:          { type: 'string', example: 'Electronics' },
            imageUrl:          { type: 'string', nullable: true, example: 'https://example.com/keyboard.jpg' },
            isActive:          { type: 'boolean', example: true },
            stockQuantity:     { type: 'integer', example: 50 },
            reservedQuantity:  { type: 'integer', example: 2 },
            availableQuantity: { type: 'integer', example: 48 },
            inStock:           { type: 'boolean', example: true },
            createdAt:         { type: 'string', format: 'date-time' },
            updatedAt:         { type: 'string', format: 'date-time' },
          },
        },
        Inventory: {
          type: 'object',
          properties: {
            productId:          { type: 'string', format: 'uuid' },
            productName:        { type: 'string' },
            category:           { type: 'string' },
            quantity:           { type: 'integer' },
            reservedQuantity:   { type: 'integer' },
            availableQuantity:  { type: 'integer' },
            inStock:            { type: 'boolean' },
            inventoryUpdatedAt: { type: 'string', format: 'date-time' },
          },
        },
        CartItem: {
          type: 'object',
          properties: {
            itemId:    { type: 'string', format: 'uuid' },
            quantity:  { type: 'integer', example: 2 },
            itemTotal: { type: 'number', example: 259.98 },
            product:   { $ref: '#/components/schemas/Product' },
          },
        },
        Cart: {
          type: 'object',
          properties: {
            cartId:    { type: 'string', format: 'uuid' },
            items:     { type: 'array', items: { $ref: '#/components/schemas/CartItem' } },
            itemCount: { type: 'integer', example: 2 },
            subtotal:  { type: 'number', example: 259.98 },
          },
        },
        OrderItem: {
          type: 'object',
          properties: {
            id:        { type: 'string', format: 'uuid' },
            productId: { type: 'string', format: 'uuid' },
            name:      { type: 'string' },
            quantity:  { type: 'integer' },
            unitPrice: { type: 'number' },
            itemTotal: { type: 'number' },
          },
        },
        Order: {
          type: 'object',
          properties: {
            id:          { type: 'string', format: 'uuid' },
            status:      { type: 'string', enum: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'] },
            totalAmount: { type: 'number' },
            createdAt:   { type: 'string', format: 'date-time' },
            updatedAt:   { type: 'string', format: 'date-time' },
            items:       { type: 'array', items: { $ref: '#/components/schemas/OrderItem' } },
          },
        },
      },
    },
    tags: [
      { name: 'Health', description: 'System health & uptime diagnostics' },
      { name: 'Authentication', description: 'User registration, login, token refresh, and logout' },
      { name: 'Products', description: 'Catalog browsing, product search, filtering, and admin CUD' },
      { name: 'Inventory', description: 'Stock management, low-stock alerts, and atomic adjustments' },
      { name: 'Cart', description: 'User-scoped shopping cart operations' },
      { name: 'Orders', description: 'Checkout, multi-table transactions, cancellation, and status lifecycle' },
      { name: 'Admin', description: 'Dashboard analytics, sales summaries, system metrics, and user management' },
    ],
  },
  apis: [
    './src/routes/*.js',
    './src/docs/*.js',
  ],
};

const openapiSpecification = swaggerJSDoc(options);

module.exports = {
  swaggerUi,
  openapiSpecification,
};
