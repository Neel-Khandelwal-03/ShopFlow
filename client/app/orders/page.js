/**
 * app/orders/page.js — Customer Order History Page
 */

'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import api from '../../lib/api';
import useAuthStore from '../../lib/authStore';
import StatusBadge from '../../components/StatusBadge';

export default function MyOrdersPage() {
  const { user } = useAuthStore();

  const { data: orders = [], isLoading, isError } = useQuery({
    queryKey: ['my-orders'],
    queryFn: async () => {
      const res = await api.get('/orders');
      return res.data.data.orders || [];
    },
    enabled: Boolean(user),
  });

  if (!user) {
    return (
      <main className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="text-4xl">🔐</div>
        <h1 className="text-2xl font-extrabold text-white">Authentication Required</h1>
        <p className="text-xs text-gray-400">Please log in to view your order history.</p>
        <Link
          href="/login?redirect=/orders"
          className="inline-block px-6 py-3 bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm rounded-xl shadow-lg shadow-violet-600/30"
        >
          Log In
        </Link>
      </main>
    );
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div>
        <h1 className="text-3xl font-black text-white tracking-tight">My Orders</h1>
        <p className="text-sm text-gray-400 mt-1">
          Track past purchases, status updates, and order details
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="bg-gray-900 border border-gray-800 rounded-3xl p-6 h-28 animate-pulse" />
          ))}
        </div>
      ) : isError ? (
        <div className="p-12 text-center bg-gray-900 border border-gray-800 rounded-3xl">
          <p className="text-red-400 font-bold text-sm">Failed to load orders</p>
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-16 text-center space-y-4 shadow-xl">
          <div className="text-5xl">📦</div>
          <h2 className="text-xl font-bold text-white">No orders placed yet</h2>
          <p className="text-xs text-gray-400 max-w-sm mx-auto">
            You haven't placed any orders yet. Browse our catalog and start shopping!
          </p>
          <Link
            href="/products"
            className="inline-block px-6 py-3 bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm rounded-xl shadow-lg shadow-violet-600/30"
          >
            Start Shopping
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div
              key={order.id}
              className="bg-gray-900 border border-gray-800 hover:border-gray-700 rounded-3xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 transition-all shadow-xl"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono font-bold text-gray-400">
                    ID: {order.id}
                  </span>
                  <StatusBadge status={order.status} />
                </div>
                <p className="text-xs text-gray-500">
                  Placed on {new Date(order.createdAt).toLocaleDateString()} at{' '}
                  {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>

              <div className="flex items-center justify-between md:justify-end gap-6 pt-4 md:pt-0 border-t md:border-t-0 border-gray-800">
                <div className="text-right">
                  <span className="text-xs text-gray-500 block">Total Amount</span>
                  <span className="text-lg font-black text-white">
                    ${Number(order.totalAmount).toFixed(2)}
                  </span>
                </div>

                <Link
                  href={`/orders/${order.id}`}
                  className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white font-bold text-xs rounded-xl transition-colors"
                >
                  View Details & Track →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
