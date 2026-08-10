/**
 * app/page.js — Customer Storefront Landing Page
 */

'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import api from '../lib/api';
import ProductCard from '../components/ProductCard';

export default function StorefrontHomePage() {
  // Fetch featured products from Express REST API
  const { data, isLoading } = useQuery({
    queryKey: ['featured-products'],
    queryFn: async () => {
      const res = await api.get('/products?limit=8');
      return res.data.data.products || [];
    },
  });

  const products = data || [];

  return (
    <main className="min-h-screen space-y-16 pb-20">
      {/* ── Hero Banner Section ─────────────────────────────────── */}
      <section className="relative overflow-hidden bg-gradient-to-b from-violet-950/30 via-gray-950 to-gray-950 border-b border-gray-800/80 pt-16 pb-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto text-center space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-violet-500/10 text-violet-300 border border-violet-500/30 shadow-lg shadow-violet-500/10">
            <span>✨ High-Concurrency E-Commerce Management Platform</span>
          </div>

          <h1 className="text-4xl sm:text-6xl font-black text-white tracking-tight leading-tight">
            Premium Engineering Gear & <br className="hidden sm:inline" />
            <span className="bg-gradient-to-r from-violet-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent">
              Atomic Inventory Storefront
            </span>
          </h1>

          <p className="text-base sm:text-lg text-gray-400 max-w-2xl mx-auto leading-relaxed">
            Built with production-grade system architecture: PostgreSQL row-level locks, ACID checkout transactions, sub-millisecond Redis reads, and BullMQ background queue workers.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
            <Link
              href="/products"
              className="w-full sm:w-auto px-8 py-4 bg-violet-600 hover:bg-violet-500 active:bg-violet-700 text-white font-extrabold text-base rounded-2xl shadow-xl shadow-violet-600/30 transition-all flex items-center justify-center gap-2"
            >
              <span>Explore Product Catalog</span>
              <span>→</span>
            </Link>
            <a
              href="http://localhost:5000/api/docs"
              target="_blank"
              rel="noreferrer"
              className="w-full sm:w-auto px-6 py-4 bg-gray-900 hover:bg-gray-800 text-gray-300 font-bold text-base rounded-2xl border border-gray-800 transition-all flex items-center justify-center gap-2"
            >
              <span>📄 Swagger API Docs</span>
            </a>
          </div>
        </div>
      </section>

      {/* ── Category Quick Browsing Tiles ───────────────────────── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <h2 className="text-xl font-bold text-white tracking-tight">Shop by Category</h2>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { title: 'Electronics', icon: '🎧', desc: 'Webcams, Keyboards, SSDs' },
            { title: 'Books', icon: '📚', desc: 'Software Architecture & Code' },
            { title: 'Home & Office', icon: '💡', desc: 'Lumbar Support & Desk Lamps' },
            { title: 'Sports & Fitness', icon: '🏋️', desc: 'Resistance Bands & Gear' },
          ].map((c) => (
            <Link
              key={c.title}
              href={`/products?category=${encodeURIComponent(c.title)}`}
              className="bg-gray-900/60 border border-gray-800/90 hover:border-violet-500/50 rounded-2xl p-5 transition-all group hover:scale-[1.02] shadow-xl"
            >
              <div className="text-3xl mb-3 group-hover:scale-110 transition-transform">{c.icon}</div>
              <h3 className="font-bold text-white text-base group-hover:text-violet-300 transition-colors">{c.title}</h3>
              <p className="text-xs text-gray-400 mt-1">{c.desc}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* ── Featured Products Catalog Grid ──────────────────────── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-black text-white tracking-tight">Featured Products</h2>
            <p className="text-xs text-gray-400 mt-0.5">Real-time inventory levels backed by PostgreSQL & Redis</p>
          </div>
          <Link href="/products" className="text-xs font-bold text-violet-400 hover:underline">
            View All Products →
          </Link>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="bg-gray-900 border border-gray-800 rounded-2xl p-5 h-64 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      {/* ── System Features Banner ──────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-8 md:p-10 shadow-2xl grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-2">
            <div className="text-2xl">🔒</div>
            <h3 className="font-bold text-white text-base">SELECT FOR UPDATE Row Locking</h3>
            <p className="text-xs text-gray-400 leading-relaxed">
              Prevents overselling during high-concurrency checkouts. Requests for scarce items lock inventory rows until transaction commit.
            </p>
          </div>

          <div className="space-y-2">
            <div className="text-2xl">⚡</div>
            <h3 className="font-bold text-white text-base">Redis Sub-Millisecond Cache</h3>
            <p className="text-xs text-gray-400 leading-relaxed">
              Product details and list queries utilize a Cache-Aside pattern with automated pattern invalidation on writes.
            </p>
          </div>

          <div className="space-y-2">
            <div className="text-2xl">📨</div>
            <h3 className="font-bold text-white text-base">BullMQ Async Event Processing</h3>
            <p className="text-xs text-gray-400 leading-relaxed">
              Post-commit order events dispatch background jobs with exponential backoff retries and idempotent processing.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
