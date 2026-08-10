/**
 * app/orders/success/[id]/page.js — Order Success Confirmation Page
 */

'use client';

import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import api from '../../../../lib/api';

export default function OrderSuccessPage() {
  const { id } = useParams();
  const router = useRouter();

  const { data: order, isLoading } = useQuery({
    queryKey: ['order', id],
    queryFn: async () => {
      const res = await api.get(`/orders/${id}`);
      return res.data.data.order;
    },
    enabled: Boolean(id),
  });

  return (
    <main className="max-w-2xl mx-auto px-4 py-16 text-center space-y-6">
      <div className="w-20 h-20 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-4xl mx-auto text-emerald-400 shadow-xl shadow-emerald-500/20">
        ✓
      </div>

      <div className="space-y-2">
        <h1 className="text-3xl font-black text-white tracking-tight">Order Confirmed!</h1>
        <p className="text-sm text-gray-400">
          Thank you for your purchase. Your order has been placed successfully.
        </p>
      </div>

      {isLoading ? (
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-8 h-48 animate-pulse" />
      ) : order ? (
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 text-left space-y-4 shadow-2xl">
          <div className="flex items-center justify-between pb-4 border-b border-gray-800 text-xs">
            <div>
              <span className="text-gray-500 block">Order ID</span>
              <span className="font-mono text-white font-bold">{order.id}</span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-yellow-500/10 text-yellow-400 border border-yellow-500/20 font-bold text-[11px]">
              {order.status}
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between text-gray-400">
              <span>Date Placed:</span>
              <span className="text-white font-medium">{new Date(order.createdAt).toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-gray-400">
              <span>Total Amount:</span>
              <span className="text-white font-bold text-sm">${Number(order.totalAmount).toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-gray-400">
              <span>Items Purchased:</span>
              <span className="text-white font-semibold">{order.items?.length || 0} item(s)</span>
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
        <Link
          href={`/orders/${id}`}
          className="w-full sm:w-auto px-6 py-3 bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm rounded-xl shadow-lg shadow-violet-600/30 transition-all"
        >
          Track Order Status
        </Link>
        <Link
          href="/orders"
          className="w-full sm:w-auto px-6 py-3 bg-gray-900 hover:bg-gray-800 text-gray-300 font-bold text-sm rounded-xl border border-gray-800 transition-all"
        >
          View All Orders
        </Link>
      </div>
    </main>
  );
}
