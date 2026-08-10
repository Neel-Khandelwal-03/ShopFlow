/**
 * docs/openapiDocs.js — Complete OpenAPI 3.0 Path Annotations for ShopFlow API
 */

'use strict';

/**
 * @openapi
 * /api/health:
 *   get:
 *     summary: System health & uptime check
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: System is healthy and database is connected
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status: { type: string, example: HEALTHY }
 *                 timestamp: { type: string, format: date-time }
 *                 uptimeSeconds: { type: integer, example: 3600 }
 *                 database:
 *                   type: object
 *                   properties:
 *                     status: { type: string, example: CONNECTED }
 */

/**
 * @openapi
 * /api/auth/register:
 *   post:
 *     summary: Register a new user account
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, email, password]
 *             properties:
 *               name: { type: string, example: Alice Smith }
 *               email: { type: string, format: email, example: alice@example.com }
 *               password: { type: string, format: password, example: Password123! }
 *     responses:
 *       201:
 *         description: User registered successfully
 *       400:
 *         description: Validation error
 *       409:
 *         description: Email already registered
 */

/**
 * @openapi
 * /api/auth/login:
 *   post:
 *     summary: Authenticate user credentials
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email: { type: string, format: email, example: alice@example.com }
 *               password: { type: string, format: password, example: Password123! }
 *     responses:
 *       200:
 *         description: Authentication successful
 *       401:
 *         description: Invalid credentials
 */

/**
 * @openapi
 * /api/auth/refresh:
 *   post:
 *     summary: Refresh access token using httpOnly refresh cookie
 *     tags: [Authentication]
 *     responses:
 *       200:
 *         description: New access token issued
 *       401:
 *         description: Missing or revoked refresh token
 */

/**
 * @openapi
 * /api/auth/logout:
 *   post:
 *     summary: Logout user and revoke tokens
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Logged out successfully
 */

/**
 * @openapi
 * /api/auth/me:
 *   get:
 *     summary: Get current authenticated user profile
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Current user profile
 *       401:
 *         description: Unauthorized
 */

/**
 * @openapi
 * /api/products:
 *   get:
 *     summary: Search, filter, and list catalog products with real-time stock
 *     tags: [Products]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *       - in: query
 *         name: category
 *         schema: { type: string }
 *       - in: query
 *         name: minPrice
 *         schema: { type: number }
 *       - in: query
 *         name: maxPrice
 *         schema: { type: number }
 *       - in: query
 *         name: inStock
 *         schema: { type: boolean }
 *       - in: query
 *         name: sortBy
 *         schema: { type: string, enum: [price_asc, price_desc, name_asc, name_desc, newest, oldest] }
 *     responses:
 *       200:
 *         description: Paginated product catalog
 *   post:
 *     summary: Create a new product (Admin Only)
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, price, category]
 *             properties:
 *               name: { type: string }
 *               description: { type: string }
 *               price: { type: number }
 *               category: { type: string }
 *               imageUrl: { type: string }
 *               initialStock: { type: integer, default: 0 }
 *     responses:
 *       201:
 *         description: Product created
 *       403:
 *         description: Admin role required
 */

/**
 * @openapi
 * /api/products/categories:
 *   get:
 *     summary: List all active product categories
 *     tags: [Products]
 *     responses:
 *       200:
 *         description: Array of category strings
 */

/**
 * @openapi
 * /api/products/{id}:
 *   get:
 *     summary: Get single product by UUID
 *     tags: [Products]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Product details
 *       404:
 *         description: Product not found
 *   patch:
 *     summary: Update product fields (Admin Only)
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string }
 *               description: { type: string }
 *               price: { type: number }
 *               category: { type: string }
 *               imageUrl: { type: string }
 *               isActive: { type: boolean }
 *     responses:
 *       200:
 *         description: Product updated
 *   delete:
 *     summary: Soft delete product (Admin Only)
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Product soft-deleted
 */

/**
 * @openapi
 * /api/inventory/{productId}/adjust:
 *   post:
 *     summary: Atomic stock adjustment with SELECT FOR UPDATE row locking (Admin Only)
 *     tags: [Inventory]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: productId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [delta, reason]
 *             properties:
 *               delta: { type: integer, example: 10 }
 *               reason: { type: string, example: Restock from supplier }
 *     responses:
 *       200:
 *         description: Stock adjusted successfully
 *       400:
 *         description: Insufficient stock or negative total
 */

/**
 * @openapi
 * /api/cart:
 *   get:
 *     summary: Retrieve user's active shopping cart
 *     tags: [Cart]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Shopping cart data
 *   delete:
 *     summary: Clear all items from cart
 *     tags: [Cart]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Cart cleared
 */

/**
 * @openapi
 * /api/cart/items:
 *   post:
 *     summary: Add product item to cart
 *     tags: [Cart]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [productId, quantity]
 *             properties:
 *               productId: { type: string, format: uuid }
 *               quantity: { type: integer, example: 1 }
 *     responses:
 *       200:
 *         description: Item added to cart
 */

/**
 * @openapi
 * /api/orders:
 *   post:
 *     summary: Checkout & place order from cart (Multi-table transaction with SELECT FOR UPDATE)
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Order placed successfully
 *       409:
 *         description: Insufficient stock for checkout
 *   get:
 *     summary: List user orders (Admin sees all orders)
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of orders
 */

/**
 * @openapi
 * /api/admin/dashboard/stats:
 *   get:
 *     summary: Executive summary metrics and sales overview (Admin Only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Executive dashboard statistics
 */
