/**
 * db/seed.js — Development Seed Data
 *
 * Populates the database with realistic test data for development.
 * NEVER run this in production.
 *
 * Creates:
 *   - 1 admin user
 *   - 3 regular users
 *   - 12 products across 4 categories
 *   - Inventory for each product
 *
 * Usage:
 *   node src/db/seed.js
 *
 * Passwords for all seeded users: "Password123!"
 */

'use strict';

require('dotenv').config();

const { Pool } = require('pg');
const bcrypt   = require('bcrypt');

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     parseInt(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME     || 'shopflow_db',
  user:     process.env.DB_USER     || 'shopflow_user',
  password: process.env.DB_PASSWORD || 'shopflow_password',
});

const BCRYPT_ROUNDS = 12;
const PLAIN_PASSWORD = 'Password123!';

async function seed() {
  const client = await pool.connect();
  console.log('🌱 Seeding database...\n');

  try {
    await client.query('BEGIN');

    // ──────────────────────────────────────────────
    // Users
    // ──────────────────────────────────────────────

    const passwordHash = await bcrypt.hash(PLAIN_PASSWORD, BCRYPT_ROUNDS);

    const usersData = [
      { name: 'Admin User',    email: 'admin@shopflow.com',   role: 'ADMIN' },
      { name: 'Alice Johnson', email: 'alice@example.com',    role: 'USER'  },
      { name: 'Bob Smith',     email: 'bob@example.com',      role: 'USER'  },
      { name: 'Carol Davis',   email: 'carol@example.com',    role: 'USER'  },
    ];

    console.log('Creating users...');
    for (const u of usersData) {
      await client.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO NOTHING`,
        [u.name, u.email, passwordHash, u.role]
      );
      console.log(`  ✅ ${u.role.padEnd(5)} — ${u.email}`);
    }

    // ──────────────────────────────────────────────
    // Products + Inventory
    // ──────────────────────────────────────────────

    const products = [
      // Electronics
      { name: 'Wireless Noise-Cancelling Headphones', description: 'Premium over-ear headphones with 30-hour battery life, active noise cancellation, and crystal-clear audio. Perfect for commuters and remote workers.', price: '249.99', category: 'Electronics', image_url: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=400', quantity: 50, reserved: 5 },
      { name: 'Mechanical Keyboard - TKL RGB', description: 'Compact tenkeyless mechanical keyboard with per-key RGB lighting, Cherry MX switches, and aircraft-grade aluminum body.', price: '129.99', category: 'Electronics', image_url: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=400', quantity: 30, reserved: 2 },
      { name: '4K Ultra HD Webcam', description: '4K webcam with built-in ring light, dual microphones, autofocus, and plug-and-play USB-C connection.', price: '89.99', category: 'Electronics', image_url: 'https://images.unsplash.com/photo-1576600009709-34a4be18a783?w=400', quantity: 100, reserved: 10 },
      { name: 'Portable SSD 1TB', description: 'Ultra-fast portable SSD with USB 3.2 Gen 2 speeds up to 1050 MB/s. Shock-resistant and weather-sealed.', price: '109.99', category: 'Electronics', image_url: 'https://images.unsplash.com/photo-1601737487795-dab272f52420?w=400', quantity: 75, reserved: 0 },

      // Books
      { name: 'Designing Data-Intensive Applications', description: 'The definitive guide to distributed systems by Martin Kleppmann. Essential reading for every backend engineer and system designer.', price: '54.99', category: 'Books', image_url: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=400', quantity: 200, reserved: 20 },
      { name: 'Clean Code', description: 'A handbook of agile software craftsmanship by Robert C. Martin. Learn to write readable, maintainable, and professional code.', price: '44.99', category: 'Books', image_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400', quantity: 150, reserved: 8 },
      { name: 'The Pragmatic Programmer', description: 'Your journey to mastery — timeless advice for software developers by David Thomas and Andrew Hunt.', price: '49.99', category: 'Books', image_url: 'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?w=400', quantity: 120, reserved: 3 },

      // Home & Office
      { name: 'Ergonomic Lumbar Support Cushion', description: 'Memory foam lumbar cushion with adjustable strap, breathable mesh cover, and orthopedic design for all-day comfort.', price: '39.99', category: 'Home & Office', image_url: 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=400', quantity: 80, reserved: 4 },
      { name: 'LED Desk Lamp with Wireless Charging', description: 'Modern desk lamp with 5 color temperatures, 10 brightness levels, USB-A port, and built-in Qi wireless charging pad.', price: '59.99', category: 'Home & Office', image_url: 'https://images.unsplash.com/photo-1534073737927-85f1ebff1f5d?w=400', quantity: 60, reserved: 6 },
      { name: 'Bamboo Monitor Stand with Drawer', description: 'Sustainable bamboo monitor riser with hidden storage drawer, cable management holes, and non-slip feet. Supports up to 22 lbs.', price: '34.99', category: 'Home & Office', image_url: 'https://images.unsplash.com/photo-1593642632559-0c6d3fc62b89?w=400', quantity: 40, reserved: 2 },

      // Sports & Fitness
      { name: 'Adjustable Resistance Bands Set', description: 'Set of 5 latex resistance bands (10–50 lbs) with handles, ankle straps, and door anchor. Full-body workout anywhere.', price: '29.99', category: 'Sports & Fitness', image_url: 'https://images.unsplash.com/photo-1598289431512-b97b0917affc?w=400', quantity: 200, reserved: 15 },
      { name: 'Smart Jump Rope with Counter', description: 'Digital jump rope with automatic jump counter, calorie tracker, and adjustable cable length. Pairs with companion app.', price: '24.99', category: 'Sports & Fitness', image_url: 'https://images.unsplash.com/photo-1574680096145-d05b474e2155?w=400', quantity: 1, reserved: 0 }, // Low stock — good for testing
    ];

    console.log('\nCreating products and inventory...');
    for (const p of products) {
      const { rows: [product] } = await client.query(
        `INSERT INTO products (name, description, price, category, image_url)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [p.name, p.description, p.price, p.category, p.image_url]
      );

      if (product) {
        await client.query(
          `INSERT INTO inventory (product_id, quantity, reserved_quantity)
           VALUES ($1, $2, $3)
           ON CONFLICT (product_id) DO NOTHING`,
          [product.id, p.quantity, p.reserved]
        );
        const available = p.quantity - p.reserved;
        console.log(`  ✅ [${p.category.padEnd(15)}] ${p.name.substring(0, 45).padEnd(45)} | Stock: ${available} available`);
      }
    }

    await client.query('COMMIT');

    console.log('\n✅ Seed complete.');
    console.log('   Login credentials for all users: Password123!');
    console.log('   Admin email: admin@shopflow.com');
    console.log('   Note: "Smart Jump Rope" has only 1 unit — use it for concurrency tests in Checkpoint 12.');

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('\n❌ Seed failed:', err.message);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
