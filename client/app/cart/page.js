/**
 * app/cart/page.js — User Shopping Cart Page
 */

'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import useCartStore from '../../lib/cartStore';
import useAuthStore from '../../lib/authStore';

export default function CartPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { cart, isLoading, fetchCart, updateItem, removeItem, clearCart } = useCartStore();

  useEffect(() => {
    if (user) {
      fetchCart();
    }
  }, [user, fetchCart]);

  if (!user) {
    return (
      <main className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="text-4xl">🛒</div>
        <h1 className="text-2xl font-extrabold text-white">Your Cart is Waiting</h1>
        <p className="text-xs text-gray-400">Please log in to view and manage your shopping cart items.</p>
        <Link
          href="/login?redirect=/cart"
          className="inline-block px-6 py-3 bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm rounded-xl shadow-lg shadow-violet-600/30 transition-all"
        >
          Log In Now
        </Link>
      </main>
    );
  }

  const items = cart?.items || [];
  const subtotal = cart?.subtotal || 0;

  const handleQuantityChange = async (itemId, newQty) => {
    const res = await updateItem(itemId, newQty);
    if (!res.success) {
      toast.error(res.message);
    }
  };

  const handleRemove = async (itemId) => {
    const res = await removeItem(itemId);
    if (res.success) {
      toast.success('Item removed from cart.');
    } else {
      toast.error(res.message);
    }
  };

  const handleClear = async () => {
    if (confirm('Are you sure you want to clear your cart?')) {
      await clearCart();
      toast.success('Cart cleared.');
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-white tracking-tight">Shopping Cart</h1>
          <p className="text-sm text-gray-400 mt-1">
            Server-calculated authoritative subtotals from PostgreSQL database
          </p>
        </div>

        {items.length > 0 && (
          <button
            onClick={handleClear}
            className="text-xs font-semibold text-red-400 hover:text-red-300 hover:bg-red-500/10 border border-red-500/20 px-3 py-1.5 rounded-xl transition-all self-start md:self-auto"
          >
            Clear All Items
          </button>
        )}
      </div>

      {isLoading && !cart ? (
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-8 h-64 animate-pulse" />
      ) : items.length === 0 ? (
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-16 text-center space-y-4">
          <div className="text-5xl">🛍️</div>
          <h2 className="text-xl font-bold text-white">Your cart is empty</h2>
          <p className="text-xs text-gray-400 max-w-sm mx-auto">
            Browse our product catalog and discover high-performance electronics, books, and office gear.
          </p>
          <Link
            href="/products"
            className="inline-block px-6 py-3 bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm rounded-xl shadow-lg shadow-violet-600/30 transition-all"
          >
            Explore Catalog
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Cart Items List */}
          <div className="lg:col-span-2 space-y-4">
            {items.map((item) => (
              <div
                key={item.itemId}
                className="bg-gray-900 border border-gray-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl"
              >
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-xl bg-gray-950 border border-gray-800 flex items-center justify-center text-2xl flex-shrink-0">
                    📦
                  </div>
                  <div>
                    <Link
                      href={`/products/${item.product.id}`}
                      className="font-bold text-white text-base hover:text-violet-400 transition-colors line-clamp-1"
                    >
                      {item.product.name}
                    </Link>
                    <p className="text-xs text-gray-400 mt-0.5">
                      ${Number(item.product.price).toFixed(2)} each • Category: {item.product.category}
                    </p>
                  </div>
                </div>

                {/* Quantity Controls & Subtotal */}
                <div className="flex items-center justify-between sm:justify-end gap-6 pt-3 sm:pt-0 border-t sm:border-t-0 border-gray-800">
                  <div className="flex items-center gap-2 bg-gray-950 border border-gray-800 rounded-xl p-1">
                    <button
                      onClick={() => handleQuantityChange(item.itemId, item.quantity - 1)}
                      className="w-7 h-7 rounded-lg bg-gray-900 hover:bg-gray-800 text-white font-bold text-xs flex items-center justify-center"
                    >
                      -
                    </button>
                    <span className="w-6 text-center text-xs font-bold text-white font-mono">
                      {item.quantity}
                    </span>
                    <button
                      onClick={() => handleQuantityChange(item.itemId, item.quantity + 1)}
                      className="w-7 h-7 rounded-lg bg-gray-900 hover:bg-gray-800 text-white font-bold text-xs flex items-center justify-center"
                    >
                      +
                    </button>
                  </div>

                  <div className="text-right">
                    <span className="text-xs text-gray-500 block">Item Total</span>
                    <span className="text-base font-extrabold text-white">
                      ${Number(item.itemTotal).toFixed(2)}
                    </span>
                  </div>

                  <button
                    onClick={() => handleRemove(item.itemId)}
                    className="text-gray-500 hover:text-red-400 p-1.5 transition-colors"
                    title="Remove item"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Order Summary Sidebar */}
          <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 h-fit space-y-6 shadow-2xl">
            <h2 className="text-xl font-bold text-white border-b border-gray-800 pb-4">
              Order Summary
            </h2>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-gray-400">
                <span>Items Subtotal</span>
                <span className="text-white font-semibold">${Number(subtotal).toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-gray-400">
                <span>Estimated Shipping</span>
                <span className="text-emerald-400 font-semibold">FREE</span>
              </div>
              <div className="flex justify-between text-gray-400">
                <span>Taxes (Calculated at checkout)</span>
                <span className="text-gray-500">$0.00</span>
              </div>
            </div>

            <div className="pt-4 border-t border-gray-800 flex justify-between items-center">
              <span className="text-base font-bold text-white">Total Amount</span>
              <span className="text-2xl font-black text-white">${Number(subtotal).toFixed(2)}</span>
            </div>

            <Link
              href="/checkout"
              className="block w-full py-4 bg-violet-600 hover:bg-violet-500 text-center font-extrabold text-white rounded-2xl text-base shadow-xl shadow-violet-600/30 transition-all"
            >
              Proceed to Checkout →
            </Link>

            <p className="text-[11px] text-gray-500 text-center leading-relaxed">
              🔒 Checkout uses 5-table PostgreSQL ACID transaction with row-level SELECT FOR UPDATE locking.
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
