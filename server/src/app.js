/**
 * app.js — Express Application Factory
 *
 * This file configures the Express app: middleware, routes, error handling.
 * It is separated from server.js so that we can import the app in tests
 * without starting a real HTTP server (a key pattern for integration testing).
 *
 * Engineering decision: Separating app from server allows Supertest to spin up
 * the app on an ephemeral port during tests, giving us true isolated testing.
 */

'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const compression = require('compression');
const morgan = require('morgan');

const { morganStream } = require('./utils/logger');
const { globalErrorHandler, notFoundHandler } = require('./middleware/errorHandler');
const { globalRateLimiter } = require('./middleware/rateLimiter');

// Route imports
const healthRouter     = require('./routes/health.routes');
const authRouter       = require('./routes/auth.routes');
const productsRouter   = require('./routes/product.routes');
const inventoryRouter  = require('./routes/inventory.routes');
const cartRouter       = require('./routes/cart.routes');
const ordersRouter     = require('./routes/order.routes');
const adminRouter      = require('./routes/admin.routes');

const app = express();

// ──────────────────────────────────────────────
// Security middleware
// ──────────────────────────────────────────────

/**
 * Helmet sets security-related HTTP response headers automatically.
 * e.g. X-Content-Type-Options, X-Frame-Options, Content-Security-Policy.
 * This is a one-liner defense against a broad class of web vulnerabilities.
 */
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc:  ["'self'"],
        styleSrc:   ["'self'", "'unsafe-inline'"],
        imgSrc:     ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false, // Allows cross-origin asset loading if needed
    hsts: {
      maxAge: 31536000, // 1 year HSTS
      includeSubDomains: true,
      preload: true,
    },
    frameguard: { action: 'deny' }, // Clickjacking protection
  })
);

/**
 * CORS: Cross-Origin Resource Sharing.
 * We only allow requests from our trusted frontend origin.
 * credentials: true is required to allow HTTP-only cookies to be sent
 * cross-origin (needed for our refresh token cookie strategy).
 */
app.use(
  cors({
    origin: (origin, callback) => {
      const allowedOrigin = process.env.CLIENT_URL || 'http://localhost:3000';
      if (!origin || origin === allowedOrigin || process.env.NODE_ENV !== 'production') {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// ──────────────────────────────────────────────
// Request parsing middleware
// ──────────────────────────────────────────────

app.use(express.json({ limit: '10kb' })); // Reject oversized JSON bodies
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
app.use(cookieParser());

// ──────────────────────────────────────────────
// Performance middleware
// ──────────────────────────────────────────────

/**
 * Compression reduces response body size using gzip.
 * This significantly improves payload transfer speed for JSON responses.
 */
app.use(compression());

// ──────────────────────────────────────────────
// Logging middleware
// ──────────────────────────────────────────────

/**
 * Morgan logs HTTP requests. We pipe it through our Winston logger
 * so all output is structured and consistent.
 * Skip logging in test environment to keep test output clean.
 */
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('combined', { stream: morganStream }));
}

// ──────────────────────────────────────────────
// Rate limiting
// ──────────────────────────────────────────────

/**
 * Global rate limiter applied to all routes.
 * Per-route tighter limits (auth routes) are applied inside the route files.
 */
app.use(globalRateLimiter);

// ──────────────────────────────────────────────
// API Routes & Documentation
// ──────────────────────────────────────────────

const { swaggerUi, openapiSpecification } = require('./docs/swagger');

// Raw OpenAPI JSON spec
app.get('/api/docs.json', (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(openapiSpecification);
});

// Interactive Swagger UI
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapiSpecification, {
  customSiteTitle: 'ShopFlow API Documentation',
}));

app.use('/api/health',     healthRouter);
app.use('/api/auth',       authRouter);
app.use('/api/products',   productsRouter);
app.use('/api/inventory',  inventoryRouter);
app.use('/api/cart',       cartRouter);
app.use('/api/orders',     ordersRouter);
app.use('/api/admin',      adminRouter);

// ──────────────────────────────────────────────
// Error handling (must be LAST)
// ──────────────────────────────────────────────

app.use(notFoundHandler);   // 404 for unmatched routes
app.use(globalErrorHandler); // Centralized error formatter

module.exports = app;
