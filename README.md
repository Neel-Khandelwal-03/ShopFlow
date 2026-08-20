# ShopFlow — E-Commerce Management Platform

> A production-ready, high-concurrency E-Commerce Management Platform built to demonstrate Software Development Engineer (SDE) skills: system architecture, row-level locking, ACID multi-table transactions, cache-aside strategies, asynchronous job queues, security hardening, and Docker containerization.

---

## 🏆 Project Completion Status

| Checkpoint | Feature Module | Implementation Status | Test Coverage |
|---|---|---|---|
| **1** | Project Setup & Architecture | ✅ Complete | Express API & App setup |
| **2** | PostgreSQL Schema & Migrations | ✅ Complete | 8 SQL Migrations + Seed Script |
| **3** | Authentication & RBAC | ✅ Complete | 17 Auth tests (`auth.test.js`) |
| **4** | Products Catalog API | ✅ Complete | 24 Product tests (`product.test.js`) |
| **5** | Inventory & Concurrency | ✅ Complete | 19 Inventory tests (`inventory.test.js`) |
| **6** | Shopping Cart System | ✅ Complete | 20 Cart tests (`cart.test.js`) |
| **7** | Orders API & Transactions | ✅ Complete | 26 Order tests (`order.test.js`) |
| **8** | Admin Dashboard & Analytics | ✅ Complete | 11 Admin tests (`admin.test.js`) |
| **9** | Redis Caching Layer | ✅ Complete | 4 Cache tests (`cache.test.js`) |
| **10** | BullMQ Async Job Processing | ✅ Complete | 4 Job tests (`jobs.test.js`) |
| **11** | Security & Hardening | ✅ Complete | 5 Security tests (`security.test.js`) |
| **12** | OpenAPI 3.0 & Swagger UI | ✅ Complete | 2 Docs tests (`docs.test.js`) |
| **13** | Docker & Containerization | ✅ Complete | 5 Container tests (`container.test.js`) |
| **14** | Comprehensive E2E Workflow | ✅ Complete | 9 E2E tests (`e2e_workflow.test.js`) |
| **15** | Code Audit, Polish & Finalization | ✅ Complete | **149 / 149 Tests Passing** |

---

## 🏗️ System Architecture

```mermaid
graph TD
    Client[Next.js Client / Frontend] -->|HTTP / REST| API[Express API Server]
    API -->|JWT & Rate Limiting| Security[Helmet & CORS Middleware]
    API -->|Read Cache| Redis[(Redis 7 Cache)]
    API -->|ACID Transactions| PG[(PostgreSQL 16 Database)]
    API -->|Enqueue Jobs| Queue[BullMQ Event Queue]
    Queue -->|Process Jobs| Worker[Background Worker Process]
    Worker -->|Read / Write| PG
    Worker -->|Cache Invalidation| Redis
```

---

## 🗄️ Database Schema & Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKENS : owns
    USERS ||--o{ CARTS : has
    USERS ||--o{ ORDERS : places
    PRODUCTS ||--|| INVENTORY : tracks
    PRODUCTS ||--o{ CART_ITEMS : contains
    PRODUCTS ||--o{ ORDER_ITEMS : contains
    CARTS ||--o{ CART_ITEMS : includes
    ORDERS ||--o{ ORDER_ITEMS : contains

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string name
        enum role "CUSTOMER | ADMIN"
        timestamp created_at
    }

    PRODUCTS {
        uuid id PK
        string name
        string description
        decimal price
        string category
        string image_url
        boolean is_active
        timestamp created_at
    }

    INVENTORY {
        uuid id PK
        uuid product_id FK,UK
        integer quantity
        integer reserved_quantity
        timestamp updated_at
    }

    CARTS {
        uuid id PK
        uuid user_id FK,UK
        timestamp updated_at
    }

    CART_ITEMS {
        uuid id PK
        uuid cart_id FK
        uuid product_id FK
        integer quantity
        timestamp added_at
    }

    ORDERS {
        uuid id PK
        uuid user_id FK
        enum status "PENDING | CONFIRMED | PROCESSING | SHIPPED | DELIVERED | CANCELLED"
        decimal total_amount
        string idempotency_key UK
        timestamp created_at
    }

    ORDER_ITEMS {
        uuid id PK
        uuid order_id FK
        uuid product_id FK
        string product_name
        integer quantity
        decimal unit_price
        decimal item_total
    }
```

---

## 🔐 Authentication & Security Architecture

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Client as Client Application
    participant Auth as Auth Middleware
    participant JWT as JWT Engine
    participant Redis as Redis Revocation Store

    User->>Client: Submit Login (Email + Password)
    Client->>Auth: POST /api/auth/login
    Auth->>JWT: Verify Credentials & Sign Access Token (15m) + Refresh Token (7d)
    JWT-->>Client: Return Access Token + HttpOnly Refresh Cookie

    User->>Client: Access Protected API Route
    Client->>Auth: GET /api/orders (Bearer <accessToken>)
    Auth->>Redis: Check if Access Token JTI is revoked
    alt Token is Revoked / Blacklisted
        Redis-->>Auth: Revoked Token Found
        Auth-->>Client: 401 Unauthorized
    else Token is Valid
        Redis-->>Auth: Token Clean
        Auth-->>Client: 200 OK Response
    end
```

### Key Security Features
1. **Helmet Headers**: CSP, HSTS, X-Frame-Options (`DENY`), and X-Content-Type-Options (`nosniff`).
2. **Strict CORS**: Evaluates request origin against explicit `CLIENT_URL` whitelist with credential support.
3. **Payload Protection**: Express JSON body size restricted to `10kb` to neutralize DoS attacks.
4. **Rate Limiters**:
   - `globalRateLimiter`: 100 requests per 15 minutes.
   - `authRateLimiter`: 10 requests per 15 minutes on login/register/refresh endpoints.
   - `writeRateLimiter`: 30 checkout requests per 15 minutes.
5. **Data Redaction & Error Masking**: Winston logging automatically redacts passwords, tokens, and secrets. Production errors hide stack traces.

---

## ⚡ Concurrency Control Strategy (`SELECT FOR UPDATE`)

To prevent overselling and race conditions when multiple users attempt to purchase scarce inventory simultaneously:

```sql
BEGIN;

-- Acquire an exclusive row-level lock on the product inventory
SELECT quantity, reserved_quantity
FROM inventory
WHERE product_id = $1
FOR UPDATE;

-- Evaluate available stock AFTER lock acquisition:
-- available_quantity = quantity - reserved_quantity
-- If available_quantity < requested_quantity THEN ROLLBACK;

-- Reserve stock atomically inside the transaction
UPDATE inventory
SET reserved_quantity = reserved_quantity + $2,
    updated_at = NOW()
WHERE product_id = $1;

-- Create order and order_items records...

COMMIT;
```

```mermaid
sequenceDiagram
    autonumber
    actor UserA as User A (Checkout)
    actor UserB as User B (Checkout)
    participant DB as PostgreSQL Transaction Engine

    UserA->>DB: BEGIN; SELECT ... FOR UPDATE (Product 101)
    Note over DB: User A acquires Row-Level Lock
    UserB->>DB: BEGIN; SELECT ... FOR UPDATE (Product 101)
    Note over DB: User B BLOCKS waiting for lock release

    UserA->>DB: Reserve Stock & Insert Order Records
    UserA->>DB: COMMIT;
    Note over DB: Lock Released to User B

    DB-->>UserB: User B Lock Granted (Reads UPDATED Stock)
    Note over UserB: Sees Available Quantity = 0
    UserB->>DB: ROLLBACK;
    DB-->>UserB: 409 Conflict (INSUFFICIENT_STOCK)
```

---

## 🛒 Order Status State Machine

```mermaid
stateDiagram-v2
    [*] --> PENDING : Order Placed (Stock Reserved)
    PENDING --> CONFIRMED : Payment / Admin Confirms
    PENDING --> CANCELLED : User / Admin Cancels (Restores Reserved Stock)
    CONFIRMED --> PROCESSING : Warehouse Packing
    CONFIRMED --> CANCELLED : Admin Cancels (Restores Reserved Stock)
    PROCESSING --> SHIPPED : Dispatch (Physical Stock Decremented)
    SHIPPED --> DELIVERED : Final Delivery
    DELIVERED --> [*]
    CANCELLED --> [*]
```

---

## 🚀 Quick Start with Docker Compose

Ensure Docker & Docker Compose are installed on your machine.

```bash
# 1. Clone repository
git clone https://github.com/your-username/ShopFlow.git
cd ShopFlow

# 2. Build and launch all 5 containerized services in detached mode
docker compose up --build -d

# 3. Verify service health and active ports
docker compose ps

# 4. Run database migrations inside backend container
docker compose exec backend npm run migrate

# 5. Seed initial database data inside backend container
docker compose exec backend npm run seed
```

### Active Endpoints
* **Frontend Web App**: `http://localhost:3000`
* **Express REST API**: `http://localhost:5000/api`
* **Interactive Swagger UI**: `http://localhost:5000/api/docs`
* **Raw OpenAPI 3.0 Specification**: `http://localhost:5000/api/docs.json`
* **API Healthcheck**: `http://localhost:5000/api/health`

---

## 🧪 Testing Guide

```bash
# Run database setup & seed
cd server
npm run migrate
npm run seed

# Run the complete test suite (149 tests across 13 suites)
npm test
```

### Test Suite Summary

| Test File | Description | Tests |
|---|---|---|
| `e2e_workflow.test.js` | Full end-to-end customer & admin user journey | 9 |
| `order.test.js` | Order creation, transactions, cancellation, idempotency | 26 |
| `product.test.js` | Catalog search, pagination, filtering, admin CUD | 24 |
| `cart.test.js` | User-scoped cart, item total calculation, cleanups | 20 |
| `inventory.test.js` | Atomic stock adjustment, SELECT FOR UPDATE locking | 19 |
| `auth.test.js` | JWT registration, login, refresh rotation, logout | 17 |
| `admin.test.js` | Dashboard analytics, revenue aggregations, user list | 11 |
| `security.test.js` | Helmet headers, CORS policies, production error masking | 5 |
| `health.test.js` | Health diagnostics and database connection checks | 5 |
| `container.test.js` | Dockerfile multi-stage builds, non-root users, compose topology | 5 |
| `jobs.test.js` | BullMQ background job queues and worker event processing | 4 |
| `cache.test.js` | Redis cache-aside reads, TTLs, and cache invalidation | 4 |
| `docs.test.js` | Swagger UI rendering and raw OpenAPI JSON specification | 2 |

---

## 📋 Production-Readiness Checklist

- [x] **ACID Transactions**: Multi-table PostgreSQL transactions with `SELECT FOR UPDATE` row locking.
- [x] **Concurrency & Race Condition Immunity**: Verified through parallel `Promise.all` checkout tests.
- [x] **Security Hardening**: Helmet security directives, strict CORS origin gate, rate limiters, 10kb body limit.
- [x] **Data Privacy**: Automatic log redaction of passwords/tokens and production error stack trace masking.
- [x] **Interactive OpenAPI Documentation**: Full Swagger UI at `/api/docs` with JWT Bearer test support.
- [x] **Multi-Stage Containerization**: Non-root Alpine Docker containers with healthchecks and restart policies.
- [x] **Complete Test Automation**: 149 integration & E2E tests passing cleanly across 13 test suites.

---

## 🎓 SDE Interview Deep-Dive Q&A

### Q1: How do you prevent overselling under high concurrency?
> **Answer**: "We enforce pessimistic row-level locking using PostgreSQL `SELECT FOR UPDATE` inside a database transaction. When a checkout starts, we lock the specific product's inventory row before checking availability. Concurrent checkout requests attempt to acquire the same lock and are blocked. Once the active transaction evaluates stock, increments `reserved_quantity`, and commits, waiting transactions read the updated stock levels and safely fail with a `409 Conflict` if available stock is depleted."

### Q2: Why use native `pg` driver instead of an ORM like Prisma or TypeORM?
> **Answer**: "Using the native `pg` pool gives us direct, unabstracted control over PostgreSQL transaction boundaries (`BEGIN`, `COMMIT`, `ROLLBACK`), row locking primitives (`SELECT FOR UPDATE`), and index-optimized SQL aggregation queries. It eliminates ORM abstraction overhead and prevents hidden N+1 query patterns."

### Q3: How do you maintain cache consistency with Redis?
> **Answer**: "We implement a Cache-Aside pattern. Read queries first check Redis by key (`shopflow:product:<id>`). On a cache miss, the data is fetched from PostgreSQL and written to Redis with a TTL. On write operations (Create, Update, Delete, or Stock Adjustment), we immediately invalidate the relevant cache keys (`delPattern`), ensuring subsequent reads fetch fresh data from PostgreSQL."

