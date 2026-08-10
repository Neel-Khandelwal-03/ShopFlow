/**
 * app/admin/orders/page.js — Admin Order Management & State Machine Updates
 */

'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import toast from 'react-hot-toast';
import api from '../../../lib/api';
import useAuthStore from '../../../lib/authStore';
import StatusBadge from '../../../components/StatusBadge';

export default function AdminOrdersPage() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [targetStatus, setTargetStatus] = useState('');
  const [updating, setUpdating] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin-orders'],
    queryFn: async () => {
      const res = await api.get('/orders');
      return res.data.data.orders || [];
    },
    enabled: Boolean(user && user.role === 'ADMIN'),
  });

  const orders = data || [];

  const getValidNextStatuses = (current) => {
    switch (current) {
      case 'PENDING':
        return ['CONFIRMED', 'CANCELLED'];
      case 'CONFIRMED':
        return ['PROCESSING', 'CANCELLED'];
      case 'PROCESSING':
        return ['SHIPPED', 'CANCELLED'];
      case 'SHIPPED':
        return ['DELIVERED'];
      default:
        return [];
    }
  };

  const handleOpenStatusModal = (order) => {
    setSelectedOrder(order);
    const valid = getValidNextStatuses(order.status);
    setTargetStatus(valid.length > 0 ? valid[0] : '');
  };

  const handleStatusSubmit = async (e) => {
    e.preventDefault();
    if (!selectedOrder || !targetStatus) return;

    setUpdating(true);
    try {
      // Execute state machine status update endpoint PATCH /api/orders/:id/status
      await api.patch(`/orders/${selectedOrder.id}/status`, {
        status: targetStatus,
      });

      toast.success(`Order #${selectedOrder.id.slice(0, 8)} updated to ${targetStatus}!`);
      queryClient.invalidateQueries(['admin-orders']);
      queryClient.invalidateQueries(['admin-stats']);
      queryClient.invalidateQueries(['order', selectedOrder.id]);
      setSelectedOrder(null);
    } catch (err) {
      const message = err.response?.data?.error?.message || 'Status transition failed.';
      toast.error(message);
    } finally {
      setUpdating(false);
    }
  };

  if (!user || user.role !== 'ADMIN') {
    return (
      <main className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="text-4xl">🚫</div>
        <h1 className="text-2xl font-extrabold text-white">Access Denied</h1>
      </main>
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-800 pb-6">
        <div>
          <div className="flex items-center gap-2 text-xs text-gray-500 mb-1">
            <Link href="/admin" className="hover:text-white">Admin</Link>
            <span>/</span>
            <span className="text-gray-300">Orders</span>
          </div>
          <h1 className="text-3xl font-black text-white tracking-tight">Order Management</h1>
          <p className="text-xs text-gray-400 mt-1">
            Manage customer orders and advance status through backend state machine lifecycle
          </p>
        </div>
      </div>

      {/* Orders Table */}
      {isLoading ? (
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-8 h-64 animate-pulse" />
      ) : isError ? (
        <div className="p-8 bg-gray-900 border border-gray-800 rounded-3xl text-center text-red-400 font-bold">
          Failed to load orders
        </div>
      ) : (
        <div className="bg-gray-900 border border-gray-800 rounded-3xl overflow-hidden shadow-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-950 text-gray-400 font-mono border-b border-gray-800">
                <tr>
                  <th className="p-4">Order ID & Date</th>
                  <th className="p-4">Total Amount</th>
                  <th className="p-4">Current Status</th>
                  <th className="p-4">Valid Transitions</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60">
                {orders.map((o) => {
                  const validNext = getValidNextStatuses(o.status);

                  return (
                    <tr key={o.id} className="hover:bg-gray-950/40 transition-colors">
                      <td className="p-4">
                        <p className="font-bold text-white font-mono text-sm">{o.id}</p>
                        <p className="text-[11px] text-gray-500">
                          {new Date(o.createdAt).toLocaleString()}
                        </p>
                      </td>
                      <td className="p-4 font-extrabold text-white font-mono text-sm">
                        ${Number(o.totalAmount).toFixed(2)}
                      </td>
                      <td className="p-4">
                        <StatusBadge status={o.status} />
                      </td>
                      <td className="p-4">
                        {validNext.length > 0 ? (
                          <div className="flex gap-1.5 flex-wrap">
                            {validNext.map((st) => (
                              <span key={st} className="px-2 py-0.5 rounded bg-gray-800 text-gray-300 font-mono text-[10px]">
                                → {st}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[10px] text-gray-500 font-mono">Terminal State</span>
                        )}
                      </td>
                      <td className="p-4 text-right space-x-2">
                        <Link
                          href={`/orders/${o.id}`}
                          className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-white rounded-xl text-xs font-semibold inline-block"
                        >
                          View Details
                        </Link>

                        {validNext.length > 0 && (
                          <button
                            onClick={() => handleOpenStatusModal(o)}
                            className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-xl text-xs font-bold shadow-md shadow-violet-600/20"
                          >
                            Update Status
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Update Order Status Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-6 shadow-2xl">
            <div className="flex justify-between items-center border-b border-gray-800 pb-4">
              <div>
                <h2 className="text-lg font-bold text-white">Update Order Status</h2>
                <p className="text-xs font-mono text-gray-400">Order #{selectedOrder.id}</p>
              </div>
              <button onClick={() => setSelectedOrder(null)} className="text-gray-400 hover:text-white">✖</button>
            </div>

            <form onSubmit={handleStatusSubmit} className="space-y-4 text-xs">
              <div className="p-3 bg-gray-950 rounded-xl border border-gray-800 space-y-1">
                <p className="text-gray-400">Current Status: <StatusBadge status={selectedOrder.status} /></p>
                <p className="text-gray-400 mt-2">Total Amount: <strong className="text-white">${Number(selectedOrder.totalAmount).toFixed(2)}</strong></p>
              </div>

              <div>
                <label className="block font-semibold text-gray-400 uppercase tracking-wider mb-2">
                  Select Valid Next State
                </label>
                <select
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value)}
                  className="w-full px-4 py-3 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500 font-bold"
                >
                  {getValidNextStatuses(selectedOrder.status).map((st) => (
                    <option key={st} value={st}>
                      Transition to {st}
                    </option>
                  ))}
                </select>
              </div>

              {targetStatus === 'SHIPPED' && (
                <div className="p-3 bg-purple-500/10 border border-purple-500/30 rounded-xl text-[11px] text-purple-300">
                  📦 <strong>Physical Fulfillment</strong>: Advancing to SHIPPED will decrement physical inventory stock.
                </div>
              )}

              {targetStatus === 'CANCELLED' && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-[11px] text-red-300">
                  🚫 <strong>Inventory Restoration</strong>: Cancelling will restore reserved stock to available inventory.
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-800">
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="px-4 py-2 bg-gray-800 text-gray-300 font-semibold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="px-5 py-2 bg-violet-600 hover:bg-violet-500 text-white font-bold rounded-xl shadow-lg shadow-violet-600/30"
                >
                  {updating ? 'Updating...' : 'Commit Status Transition'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
