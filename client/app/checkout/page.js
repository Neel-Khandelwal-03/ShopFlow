/**
 * app/checkout/page.js — Order Checkout Page
 */

'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import useCartStore from '../../lib/cartStore';
import useAuthStore from '../../lib/authStore';

export default function CheckoutPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { cart, fetchCart } = useCartStore();

  const [address, setAddress] = useState('123 Technology Way');
  const [city, setCity] = useState('San Francisco');
  const [postalCode, setPostalCode] = useState('94105');
  const [country, setCountry] = useState('United States');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) {
      fetchCart();
    }
  }, [user, fetchCart]);

  const items = cart?.items || [];
  const subtotal = cart?.subtotal || 0;

  if (!user) {
    return (
      <main className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="text-4xl">🔐</div>
        <h1 className="text-2xl font-extrabold text-white">Authentication Required</h1>
        <p className="text-xs text-gray-400">Please log in to complete your purchase.</p>
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="text-4xl">🛒</div>
        <h1 className="text-2xl font-extrabold text-white">Your Cart is Empty</h1>
        <p className="text-xs text-gray-400">Add items to your cart before proceeding to checkout.</p>
        <button
          onClick={() => router.push('/products')}
          className="px-6 py-3 bg-violet-600 text-white font-bold text-sm rounded-xl"
        >
          Browse Catalog
        </button>
      </main>
    );
  }

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      // Invoke Express REST API POST /api/orders
      const res = await api.post('/orders');
      const { order } = res.data.data;

      // Update cart store to empty state
      fetchCart();

      toast.success('Order placed successfully! Transaction committed.');
      router.push(`/orders/success/${order.id}`);
    } catch (err) {
      setSubmitting(false);
      const code = err.response?.data?.error?.code;
      const message = err.response?.data?.error?.message || 'Checkout failed. Please try again.';

      if (code === 'INSUFFICIENT_STOCK') {
        setError('Stock depleted during checkout! Another user purchased the last remaining unit.');
        toast.error('Insufficient inventory to complete checkout.');
      } else {
        setError(message);
        toast.error(message);
      }
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div>
        <h1 className="text-3xl font-black text-white tracking-tight">Checkout</h1>
        <p className="text-sm text-gray-400 mt-1">
          Review your order and complete your purchase securely
        </p>
      </div>

      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 text-sm text-red-400 font-medium">
          ⚠️ {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Shipping Information Form */}
        <div className="lg:col-span-2 bg-gray-900 border border-gray-800 rounded-3xl p-8 space-y-6 shadow-2xl">
          <h2 className="text-xl font-bold text-white border-b border-gray-800 pb-4">
            Shipping Information
          </h2>

          <form onSubmit={handlePlaceOrder} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                  Recipient Name
                </label>
                <input
                  type="text"
                  disabled
                  value={user.name}
                  className="w-full px-4 py-3 bg-gray-950/60 border border-gray-800 rounded-xl text-sm text-gray-400 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  disabled
                  value={user.email}
                  className="w-full px-4 py-3 bg-gray-950/60 border border-gray-800 rounded-xl text-sm text-gray-400 cursor-not-allowed"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                Street Address
              </label>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-4 py-3 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                  City
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-4 py-3 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                  Postal Code
                </label>
                <input
                  type="text"
                  required
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  className="w-full px-4 py-3 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                  Country
                </label>
                <input
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-4 py-3 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>

            {/* Payment Method Notice */}
            <div className="pt-6 border-t border-gray-800">
              <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                Payment Processing
              </label>
              <div className="bg-gray-950 border border-gray-800 rounded-2xl p-4 flex items-center justify-between text-xs text-gray-300">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">💳</span>
                  <div>
                    <p className="font-bold text-white">Simulated Portfolio Checkout</p>
                    <p className="text-gray-500 text-[11px]">PostgreSQL 5-Table ACID Transaction & BullMQ Job Queue</p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
                  TEST MODE
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-4 bg-violet-600 hover:bg-violet-500 active:bg-violet-700 disabled:opacity-50 text-white font-black rounded-2xl text-base shadow-xl shadow-violet-600/30 transition-all flex items-center justify-center gap-2 mt-6"
            >
              <span>🔒</span>
              <span>{submitting ? 'Executing Transaction...' : `Confirm & Place Order ($${Number(subtotal).toFixed(2)})`}</span>
            </button>
          </form>
        </div>

        {/* Order Items Breakdown */}
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 h-fit space-y-6 shadow-2xl">
          <h2 className="text-xl font-bold text-white border-b border-gray-800 pb-4">
            Items in Order ({items.length})
          </h2>

          <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
            {items.map((item) => (
              <div key={item.itemId} className="flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-white line-clamp-1">{item.product.name}</p>
                  <p className="text-gray-500">{item.quantity} × ${Number(item.product.price).toFixed(2)}</p>
                </div>
                <span className="font-bold text-white whitespace-nowrap">
                  ${Number(item.itemTotal).toFixed(2)}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-gray-800 space-y-2 text-sm">
            <div className="flex justify-between text-gray-400">
              <span>Subtotal</span>
              <span className="text-white font-semibold">${Number(subtotal).toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-gray-400">
              <span>Shipping</span>
              <span className="text-emerald-400 font-semibold">FREE</span>
            </div>
            <div className="pt-2 border-t border-gray-800 flex justify-between items-center text-lg font-black text-white">
              <span>Total</span>
              <span>${Number(subtotal).toFixed(2)}</span>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
