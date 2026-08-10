/**
 * components/Footer.js — Storefront Footer
 */

import Link from 'next/link';

export default function Footer() {
  return (
    <footer className="bg-gray-950 border-t border-gray-900 text-gray-400 text-sm py-12 px-6">
      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-8 mb-12">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-sm">
              🛍️
            </div>
            <span className="text-lg font-black text-white">
              Shop<span className="text-violet-400">Flow</span>
            </span>
          </div>
          <p className="text-xs text-gray-500 leading-relaxed">
            High-concurrency SDE portfolio platform built with Next.js, Express, PostgreSQL, Redis, and BullMQ.
          </p>
        </div>

        <div>
          <h4 className="text-xs font-bold text-gray-200 uppercase tracking-wider mb-4">
            Shop Catalog
          </h4>
          <ul className="space-y-2 text-xs">
            <li><Link href="/products" className="hover:text-white transition-colors">All Products</Link></li>
            <li><Link href="/products?category=Electronics" className="hover:text-white transition-colors">Electronics</Link></li>
            <li><Link href="/products?category=Books" className="hover:text-white transition-colors">Software Engineering Books</Link></li>
            <li><Link href="/products?category=Home+%26+Office" className="hover:text-white transition-colors">Home & Office</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-bold text-gray-200 uppercase tracking-wider mb-4">
            Customer Account
          </h4>
          <ul className="space-y-2 text-xs">
            <li><Link href="/orders" className="hover:text-white transition-colors">My Orders & Status</Link></li>
            <li><Link href="/cart" className="hover:text-white transition-colors">Shopping Cart</Link></li>
            <li><Link href="/profile" className="hover:text-white transition-colors">User Profile</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-bold text-gray-200 uppercase tracking-wider mb-4">
            System Architecture
          </h4>
          <ul className="space-y-2 text-xs">
            <li><a href="http://localhost:5000/api/docs" target="_blank" rel="noreferrer" className="hover:text-violet-400 transition-colors">Swagger API Docs</a></li>
            <li><Link href="/engineering" className="hover:text-violet-400 transition-colors">Engineering Telemetry</Link></li>
            <li><a href="http://localhost:5000/api/health" target="_blank" rel="noreferrer" className="hover:text-violet-400 transition-colors">Health Diagnostics</a></li>
          </ul>
        </div>
      </div>

      <div className="max-w-7xl mx-auto pt-6 border-t border-gray-900 flex flex-col md:flex-row items-center justify-between text-xs text-gray-600 gap-4">
        <p>ShopFlow © {new Date().getFullYear()} — Production Full-Stack Portfolio Application</p>
        <div className="flex items-center gap-4">
          <span>PostgreSQL 16</span>
          <span>•</span>
          <span>Redis 7</span>
          <span>•</span>
          <span>BullMQ</span>
        </div>
      </div>
    </footer>
  );
}
