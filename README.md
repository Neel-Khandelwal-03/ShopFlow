# ShopFlow — E-Commerce Management Platform

> A production-oriented full-stack e-commerce platform built to demonstrate
> Software Development Engineer (SDE) skills: system design, concurrency control,
> caching, asynchronous processing, and scalable architecture.

---

## Project Status

| Checkpoint | Feature | Status |
|---|---|---|
| 1  | Project Setup & Architecture | ✅ Complete |
| 2  | PostgreSQL Schema & Migrations | 🔲 Pending |
| 3  | Authentication & Authorization | 🔲 Pending |
| 4  | Product APIs | 🔲 Pending |
| 5  | Inventory Management | 🔲 Pending |
| 6  | Cart System | 🔲 Pending |
| 7  | Transactional Order Processing | 🔲 Pending |
| 8  | Next.js Frontend | 🔲 Pending |
| 9  | Admin Dashboard | 🔲 Pending |
| 10 | Redis Caching | 🔲 Pending |
| 11 | BullMQ Async Processing | 🔲 Pending |
| 12 | Testing | 🔲 Pending |
| 13 | Dockerization | 🔲 Pending |
| 14 | Swagger / API Documentation | 🔲 Pending |
| 15 | Security, Performance & Cleanup | 🔲 Pending |
| 16 | Final README & Deployment | 🔲 Pending |

---

## Overview

ShopFlow is a full-featured e-commerce platform with:
- User authentication with JWT access tokens + refresh token rotation
- Product catalog with search, filter, sort, and pagination
- Inventory management with **concurrency-safe** stock reservation
- Shopping cart with server-side price validation
- Transactional order processing using PostgreSQL transactions + row locking
- Redis caching for high-performance product reads
- Asynchronous order event processing with BullMQ
- Role-based access control (USER / ADMIN)
- Comprehensive admin dashboard
- Automated testing including concurrent inventory tests

---

## Features

### User Features
- Register and log in securely
- Browse, search, filter, and sort products
- View product details with live inventory status
- Add, update, and remove cart items
- Place orders with atomic inventory reservation
- View full order history with status tracking
- Manage profile

### Admin Features
- Create, update, delete products
- Manage inventory levels
- View all orders and update order status
- View sales and inventory statistics dashboard

---

## Architecture

```
┌─────────────────┐
│   Next.js Web   │
│    Frontend     │
└────────┬────────┘
         │  HTTP/REST
         ▼
┌─────────────────┐
│  Express REST   │
│      API        │
└───────┬─────────┘
        │
┌───────┴──────────────┐
▼          ▼           ▼
┌──────────┐  ┌──────────┐  ┌──────────┐
│PostgreSQL│  │  Redis   │  │  BullMQ  │
│ Database │  │  Cache   │  │  Queue   │
└──────────┘  └──────────┘  └────┬─────┘
                                 ▼
                         ┌──────────────┐
                         │   Workers    │
                         └──────────────┘
```

### Layer Architecture (Backend)
```
HTTP Request
    │
    ▼
Routes (express Router)
    │
    ▼
Middleware (auth, validation, rate limiting)
    │
    ▼
Controllers (extract req data, format response)
    │
    ▼
Services (business logic, transactions)
    │
    ▼
Repositories (parameterized SQL queries)
    │
    ▼
PostgreSQL
```

---

## Tech Stack

| Layer | Technology | Why |
|---|---|---|
| Frontend | Next.js + React | SSR, file-based routing, React ecosystem |
| Styling | Tailwind CSS | Utility-first, rapid development |
| Server state | React Query | Caching, loading states, refetch strategies |
| Client state | Zustand | Lightweight, no boilerplate |
| Backend | Node.js + Express | Non-blocking I/O, large ecosystem |
| Database | PostgreSQL | ACID transactions, relational integrity |
| DB driver | native `pg` | No ORM overhead, full SQL control |
| Cache | Redis | Sub-millisecond reads, TTL support |
| Job queue | BullMQ + Redis | Reliable async processing, retries |
| Auth | JWT + bcrypt | Stateless tokens, secure hashing |
| Validation | express-validator | Declarative, middleware-compatible |
| Testing | Jest + Supertest | Node standard, HTTP integration testing |
| Containers | Docker + Compose | Reproducible environments |
| API docs | Swagger/OpenAPI | Industry standard, interactive UI |
| Logging | Winston | Structured JSON logs, multiple transports |

---

## Database Schema

*(Detailed in Checkpoint 2)*

- **users** — accounts with role (USER/ADMIN)
- **products** — product catalog
- **inventory** — stock and reserved quantities (per product)
- **carts** — user carts
- **cart_items** — items within each cart
- **orders** — placed orders
- **order_items** — items in each order (with price snapshot)
- **refresh_tokens** — JWT refresh token store with rotation

---

## API Documentation

*(Swagger UI available in Checkpoint 14)*

Base URL: `http://localhost:5000/api`

| Module | Endpoints |
|---|---|
| Health | GET /health, GET /health/detailed |
| Auth | POST /auth/register, POST /auth/login, POST /auth/refresh, POST /auth/logout, GET /auth/me |
| Products | GET /products, GET /products/:id, POST /products (admin), PATCH /products/:id (admin), DELETE /products/:id (admin) |
| Inventory | GET /inventory/:productId, POST /inventory (admin), PATCH /inventory/:productId (admin) |
| Cart | GET /cart, POST /cart/items, PATCH /cart/items/:productId, DELETE /cart/items/:productId, DELETE /cart |
| Orders | POST /orders, GET /orders, GET /orders/:id |
| Admin | GET /admin/orders, PATCH /admin/orders/:id/status, GET /admin/stats |

---

## Authentication

JWT-based stateless authentication:

- **Access token** (15-minute lifetime): sent in Authorization header
- **Refresh token** (7-day lifetime): stored in HTTP-only cookie + hashed in DB
- **Rotation**: each refresh call issues a new refresh token and revokes the old one
- **bcrypt** (rounds=12) hashes all passwords — never stored plaintext

---

## Inventory Concurrency Control

The most important engineering challenge: preventing overselling when two users
simultaneously try to buy the last item.

**Solution: PostgreSQL `SELECT FOR UPDATE` inside a transaction**

```sql
BEGIN;

-- Lock the inventory row — other transactions must wait
SELECT quantity, reserved_quantity
FROM inventory
WHERE product_id = $1
FOR UPDATE;

-- Check available stock AFTER acquiring the lock
-- available = quantity - reserved_quantity
-- If available < requested: ROLLBACK

-- Atomically decrement stock
UPDATE inventory
SET reserved_quantity = reserved_quantity + $2
WHERE product_id = $1;

-- Create order and order_items

COMMIT;
```

**Why this works:** `FOR UPDATE` acquires a row-level exclusive lock.
The second concurrent transaction blocks at the `SELECT FOR UPDATE` line
and waits. When the first transaction commits, the second reads the
**updated** quantity — sees 0 available — and correctly fails with
"insufficient inventory."

---

## Redis Caching

Cache-aside pattern for product data:

```
Request → Check Redis → HIT: return cached data
                      → MISS: query PostgreSQL → store in Redis → return data
```

- Product details: 5-minute TTL
- Product list: 60-second TTL
- Invalidated on update/delete

---

## Asynchronous Processing

BullMQ workers process post-order events asynchronously:

```
Order created (DB transaction committed)
         ↓
Job added to "order-events" queue
         ↓
Worker picks up job
         ↓
Send confirmation notification
Audit log
Update analytics
```

Jobs include retry logic with exponential backoff.

---

## Testing

*(Checkpoint 12)*

- Unit tests: auth logic, cart calculations, order transitions
- Integration tests: full API flows
- **Concurrent inventory test**: two simultaneous purchase requests for
  the last item — verifies only one succeeds

---

## Docker Setup

*(Checkpoint 13)*

```bash
docker compose up
```

Services: `frontend`, `backend`, `postgres`, `redis`

---

## Environment Variables

See `server/.env.example` for the full list.

| Variable | Description |
|---|---|
| DB_HOST | PostgreSQL host |
| DB_NAME | Database name |
| JWT_ACCESS_SECRET | Access token signing key |
| JWT_REFRESH_SECRET | Refresh token signing key |
| REDIS_HOST | Redis host |
| CLIENT_URL | Frontend URL (CORS) |

---

## Local Development

### Prerequisites
- Node.js >= 18
- PostgreSQL >= 14
- Redis >= 7

### Setup

```bash
# 1. Clone and install
git clone <repo-url>
cd ShopFlow
cd server && npm install
cd ../client && npm install

# 2. Configure environment
cd server
copy .env.example .env   # Edit with your local values

# 3. Run migrations (Checkpoint 2)
node src/db/migrate.js

# 4. Start backend
npm run dev

# 5. Start frontend (new terminal)
cd ../client
npm run dev
```

Backend: http://localhost:5000  
Frontend: http://localhost:3000  
API Docs: http://localhost:5000/api/docs

---

## Engineering Challenges

1. **Concurrency control** — preventing race conditions in inventory with `SELECT FOR UPDATE`
2. **Transaction atomicity** — order creation spans inventory, orders, cart tables atomically
3. **Token security** — refresh token rotation prevents replay attacks
4. **Cache consistency** — invalidating Redis on writes prevents stale data
5. **Async reliability** — BullMQ retries with backoff handle transient worker failures

---

## Key Design Decisions

- **No ORM**: Raw SQL with parameterized queries gives full control, eliminates N+1 risks, and is more transparent for interview discussions
- **Separation of concerns**: Routes → Controllers → Services → Repositories keeps each layer testable and replaceable
- **Price snapshot in order_items**: Prices change over time — storing price at purchase time prevents incorrect historical totals
- **HTTP-only cookie for refresh token**: JavaScript cannot read it, preventing XSS token theft

---

## Future Improvements

- Payment gateway integration (Stripe)
- Product image upload to S3
- Elasticsearch for full-text product search
- Kubernetes deployment with horizontal scaling
- Event sourcing for order history audit trail
- WebSocket for real-time order status updates

---

## Screenshots

*(Added in Checkpoint 8)*
