/**
 * components/Navbar.js — Responsive Header Navigation Bar
 *
 * Renders:
 *   - Logo (ShopFlow) -> Home / Products / My Orders
 *   - Cart Counter Badge
 *   - User Profile Menu & Role Indicators (CUSTOMER vs ADMIN)
 *   - System Engineering Dashboard link
 *   - Mobile responsive menu toggle
 */

'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import useAuthStore from '../lib/authStore';
import useCartStore from '../lib/cartStore';

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { user, logout, initAuth } = useAuthStore();
  const { itemCount, fetchCart } = useCartStore();

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  useEffect(() => {
    if (user) {
      fetchCart();
    }
  }, [user, fetchCart]);

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  const isActive = (path) => pathname === path;

  return (
    <nav className="sticky top-0 z-50 bg-gray-950/90 backdrop-blur-md border-b border-gray-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">

          {/* Logo & Main Nav Links */}
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-2.5 group">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-lg shadow-md shadow-violet-500/20 group-hover:scale-105 transition-transform">
                🛍️
              </div>
              <span className="text-xl font-black text-white tracking-tight">
                Shop<span className="text-violet-400">Flow</span>
              </span>
            </Link>

            <div className="hidden md:flex items-center gap-1">
              <Link
                href="/"
                className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isActive('/')
                    ? 'bg-gray-800 text-white font-semibold'
                    : 'text-gray-400 hover:text-white hover:bg-gray-900'
                }`}
              >
                Home
              </Link>
              <Link
                href="/products"
                className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isActive('/products') || pathname.startsWith('/products/')
                    ? 'bg-gray-800 text-white font-semibold'
                    : 'text-gray-400 hover:text-white hover:bg-gray-900'
                }`}
              >
                Products
              </Link>
              {user && (
                <Link
                  href="/orders"
                  className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    isActive('/orders') || pathname.startsWith('/orders/')
                      ? 'bg-gray-800 text-white font-semibold'
                      : 'text-gray-400 hover:text-white hover:bg-gray-900'
                  }`}
                >
                  My Orders
                </Link>
              )}
              {user && user.role === 'ADMIN' && (
                <Link
                  href="/admin"
                  className={`px-3 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center gap-1.5 ${
                    pathname.startsWith('/admin')
                      ? 'bg-violet-600/30 text-violet-300 border border-violet-500/40'
                      : 'text-violet-400 hover:bg-violet-950/50'
                  }`}
                >
                  <span>⚡ Admin Portal</span>
                </Link>
              )}
            </div>
          </div>

          {/* Right Action Icons & User Controls */}
          <div className="hidden md:flex items-center gap-4">
            <Link
              href="/engineering"
              className="text-xs font-semibold px-2.5 py-1 rounded-md bg-gray-900 text-gray-400 border border-gray-800 hover:text-gray-200 hover:border-gray-700 transition-colors"
              title="View Technical Engineering Architecture Dashboard"
            >
              ⚙️ System Metrics
            </Link>

            {/* Shopping Cart Button */}
            <Link
              href="/cart"
              className="relative p-2 text-gray-400 hover:text-white hover:bg-gray-900 rounded-xl transition-colors"
              title="Shopping Cart"
            >
              <span className="text-xl">🛒</span>
              {itemCount > 0 && (
                <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-violet-600 text-white text-xs font-extrabold flex items-center justify-center shadow-lg shadow-violet-600/40">
                  {itemCount > 99 ? '99+' : itemCount}
                </span>
              )}
            </Link>

            {/* Auth Dropdown / Buttons */}
            {user ? (
              <div className="flex items-center gap-3 pl-2 border-l border-gray-800">
                <Link
                  href="/profile"
                  className="flex items-center gap-2 text-sm font-medium text-gray-300 hover:text-white transition-colors"
                >
                  <div className="w-8 h-8 rounded-full bg-violet-600/30 border border-violet-500/40 flex items-center justify-center text-xs font-bold text-violet-300">
                    {user.name ? user.name[0].toUpperCase() : 'U'}
                  </div>
                  <span>{user.name}</span>
                </Link>

                <button
                  onClick={handleLogout}
                  className="px-3 py-1.5 text-xs font-semibold text-gray-400 hover:text-white hover:bg-gray-900 rounded-lg transition-colors border border-gray-800"
                >
                  Logout
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 pl-2 border-l border-gray-800">
                <Link
                  href="/login"
                  className="px-4 py-2 text-sm font-semibold text-gray-300 hover:text-white hover:bg-gray-900 rounded-xl transition-colors"
                >
                  Log In
                </Link>
                <Link
                  href="/register"
                  className="px-4 py-2 text-sm font-semibold bg-violet-600 hover:bg-violet-500 text-white rounded-xl shadow-lg shadow-violet-600/20 transition-all"
                >
                  Sign Up
                </Link>
              </div>
            )}
          </div>

          {/* Mobile Menu Button */}
          <div className="md:hidden flex items-center gap-3">
            <Link href="/cart" className="relative p-2 text-gray-400">
              <span className="text-xl">🛒</span>
              {itemCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-violet-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {itemCount}
                </span>
              )}
            </Link>

            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-gray-400 hover:text-white focus:outline-none"
            >
              <span className="text-xl">{mobileMenuOpen ? '✖' : '☰'}</span>
            </button>
          </div>

        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-gray-800 bg-gray-950 px-4 pt-2 pb-4 space-y-2">
          <Link
            href="/"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2 rounded-lg text-base font-medium text-gray-300 hover:text-white hover:bg-gray-900"
          >
            Home
          </Link>
          <Link
            href="/products"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2 rounded-lg text-base font-medium text-gray-300 hover:text-white hover:bg-gray-900"
          >
            Products
          </Link>
          {user && (
            <Link
              href="/orders"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded-lg text-base font-medium text-gray-300 hover:text-white hover:bg-gray-900"
            >
              My Orders
            </Link>
          )}
          {user && user.role === 'ADMIN' && (
            <Link
              href="/admin"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded-lg text-base font-semibold text-violet-400 hover:bg-violet-950/40"
            >
              ⚡ Admin Portal
            </Link>
          )}
          <Link
            href="/engineering"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2 rounded-lg text-base font-medium text-gray-400 hover:text-white"
          >
            ⚙️ System Architecture Metrics
          </Link>

          {user ? (
            <div className="pt-4 border-t border-gray-800 space-y-2">
              <Link
                href="/profile"
                onClick={() => setMobileMenuOpen(false)}
                className="block px-3 py-2 text-sm text-gray-300 font-semibold"
              >
                Profile ({user.email})
              </Link>
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleLogout();
                }}
                className="w-full text-left px-3 py-2 text-sm font-semibold text-red-400 hover:bg-gray-900 rounded-lg"
              >
                Logout
              </button>
            </div>
          ) : (
            <div className="pt-4 border-t border-gray-800 space-y-2">
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full text-center py-2 text-sm font-semibold text-white bg-gray-900 rounded-xl"
              >
                Log In
              </Link>
              <Link
                href="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full text-center py-2 text-sm font-semibold text-white bg-violet-600 rounded-xl"
              >
                Sign Up
              </Link>
            </div>
          )}
        </div>
      )}
    </nav>
  );
}
