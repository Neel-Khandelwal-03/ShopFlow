/**
 * app/orders/[id]/page.js — Order Details & Tracking Timeline Page
 */

'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../../lib/api';
import useAuthStore from '../../../lib/authStore';
import StatusBadge from '../../../components/StatusBadge';
import OrderTimeline from '../../../components/OrderTimeline';

export default function OrderDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [cancelling, setCancelling] = useState(false);

  const { data: order, isLoading, isError } = useQuery({
    queryKey: ['order', id],
    queryFn: async () => {
      const res = await api.get(`/orders/${id}`);
      return res.data.data.order;
    },
    enabled: Boolean(id && user),
  });

  const handleCancelOrder = async () => {
    if (!confirm('Are you sure you want to cancel this order? Reserved stock will be restored.')) {
      return;
    }

    setCancelling(true);
    try {
      await api.post(`/orders/${id}/cancel`);
      toast.success('Order cancelled successfully.');
      queryClient.invalidateQueries(['order', id]);
      queryClient.invalidateQueries(['my-orders']);
    } catch (err) {
      const message = err.response?.data?.error?.message || 'Failed to cancel order.';
      toast.error(message);
    } finally {
      setCancelling(false);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16">
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-8 h-96 animate-pulse" />
      </div>
    );
  }

  if (isError || !order) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="text-4xl">⚠️</div>
        <h2 className="text-xl font-bold text-white">Order Not Found</h2>
        <p className="text-xs text-gray-400">The order you requested does not exist or you do not have permission to view it.</p>
        <button
          onClick={() => router.push('/orders')}
          className="px-4 py-2 bg-violet-600 text-white font-bold text-xs rounded-xl"
        >
          Back to My Orders
        </button>
      </div>
    );
  }

  const items = order.items || [];
  const canCancel = ['PENDING', 'CONFIRMED', 'PROCESSING'].includes(order.status);

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <button
        onClick={() => router.back()}
        className="text-xs font-semibold text-gray-400 hover:text-white flex items-center gap-1.5 transition-colors"
      >
        <span>←</span> Back to Orders
      </button>

      {/* Header Info */}
      <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 sm:p-8 shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl sm:text-2xl font-black text-white font-mono">
              Order #{order.id}
            </h1>
            <StatusBadge status={order.status} />
          </div>
          <p className="text-xs text-gray-400 mt-1">
            Placed on {new Date(order.createdAt).toLocaleString()}
          </p>
        </div>

        {canCancel && (
          <button
            onClick={handleCancelOrder}
            disabled={cancelling}
            className="px-4 py-2 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 font-bold text-xs rounded-xl transition-all self-start sm:self-auto"
          >
            {cancelling ? 'Cancelling...' : 'Cancel Order'}
          </button>
        )}
      </div>

      {/* Status Timeline */}
      <OrderTimeline currentStatus={order.status} />

      {/* Purchased Items List */}
      <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
        <h3 className="text-lg font-bold text-white border-b border-gray-800 pb-4">
          Purchased Items ({items.length})
        </h3>

        <div className="space-y-4">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-4 p-4 bg-gray-950/60 border border-gray-800/80 rounded-2xl"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-gray-900 border border-gray-800 flex items-center justify-center text-xl">
                  📦
                </div>
                <div>
                  <p className="font-bold text-white text-sm line-clamp-1">{item.name}</p>
                  <p className="text-xs text-gray-500">
                    Quantity: {item.quantity} × ${Number(item.unitPrice).toFixed(2)} (Snapshot Price)
                  </p>
                </div>
              </div>

              <span className="font-extrabold text-white text-base whitespace-nowrap">
                ${Number(item.itemTotal).toFixed(2)}
              </span>
            </div>
          ))}
        </div>

        <div className="pt-4 border-t border-gray-800 flex justify-between items-center text-lg font-black text-white">
          <span>Total Paid</span>
          <span>${Number(order.totalAmount).toFixed(2)}</span>
        </div>
      </div>
    </main>
  );
}
