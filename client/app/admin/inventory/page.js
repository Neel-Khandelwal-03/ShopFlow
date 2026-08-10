/**
 * app/admin/inventory/page.js — Admin Inventory Management & Atomic Stock Adjustments
 */

'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import toast from 'react-hot-toast';
import api from '../../../lib/api';
import useAuthStore from '../../../lib/authStore';

export default function AdminInventoryPage() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();

  const [selectedProduct, setSelectedProduct] = useState(null);
  const [delta, setDelta] = useState('10');
  const [reason, setReason] = useState('Restock from supplier');
  const [submitting, setSubmitting] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin-inventory'],
    queryFn: async () => {
      const res = await api.get('/products?limit=100');
      return res.data.data.products || [];
    },
    enabled: Boolean(user && user.role === 'ADMIN'),
  });

  const products = data || [];

  const handleOpenAdjust = (p) => {
    setSelectedProduct(p);
    setDelta('10');
    setReason('Restock from supplier');
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    if (!selectedProduct) return;

    setSubmitting(true);
    try {
      // Atomic stock adjustment with SELECT FOR UPDATE row locking
      await api.post(`/inventory/${selectedProduct.id}/adjust`, {
        delta: parseInt(delta),
        reason,
      });

      toast.success(`Inventory for "${selectedProduct.name}" adjusted successfully!`);
      queryClient.invalidateQueries(['admin-inventory']);
      queryClient.invalidateQueries(['admin-stats']);
      queryClient.invalidateQueries(['products']);
      setSelectedProduct(null);
    } catch (err) {
      const message = err.response?.data?.error?.message || 'Stock adjustment failed.';
      toast.error(message);
    } finally {
      setSubmitting(false);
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
            <span className="text-gray-300">Inventory</span>
          </div>
          <h1 className="text-3xl font-black text-white tracking-tight">Inventory Management</h1>
          <p className="text-xs text-gray-400 mt-1">
            Atomic row-locking stock adjustments with full audit history tracking
          </p>
        </div>
      </div>

      {/* Inventory Table */}
      {isLoading ? (
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-8 h-64 animate-pulse" />
      ) : isError ? (
        <div className="p-8 bg-gray-900 border border-gray-800 rounded-3xl text-center text-red-400 font-bold">
          Failed to load inventory data
        </div>
      ) : (
        <div className="bg-gray-900 border border-gray-800 rounded-3xl overflow-hidden shadow-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-950 text-gray-400 font-mono border-b border-gray-800">
                <tr>
                  <th className="p-4">Product Name</th>
                  <th className="p-4 text-right">Physical Stock</th>
                  <th className="p-4 text-right">Reserved (Active Orders)</th>
                  <th className="p-4 text-right">Available to Sell</th>
                  <th className="p-4">Stock Status</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60">
                {products.map((p) => {
                  const isLow = p.availableQuantity <= 5;

                  return (
                    <tr key={p.id} className="hover:bg-gray-950/40 transition-colors">
                      <td className="p-4">
                        <p className="font-bold text-white text-sm">{p.name}</p>
                        <p className="text-[11px] text-gray-500 font-mono">Category: {p.category}</p>
                      </td>
                      <td className="p-4 text-right font-mono font-bold text-white">
                        {p.stockQuantity}
                      </td>
                      <td className="p-4 text-right font-mono font-bold text-yellow-400">
                        {p.reservedQuantity}
                      </td>
                      <td className="p-4 text-right font-mono font-bold text-emerald-400 text-sm">
                        {p.availableQuantity}
                      </td>
                      <td className="p-4">
                        {isLow ? (
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            ⚠️ LOW STOCK
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            HEALTHY
                          </span>
                        )}
                      </td>
                      <td className="p-4 text-right">
                        <button
                          onClick={() => handleOpenAdjust(p)}
                          className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-xl text-xs font-bold shadow-md shadow-violet-600/20"
                        >
                          Adjust Stock
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Atomic Adjustment Modal */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-6 shadow-2xl">
            <div className="flex justify-between items-center border-b border-gray-800 pb-4">
              <div>
                <h2 className="text-lg font-bold text-white">Adjust Stock Level</h2>
                <p className="text-xs text-gray-400 line-clamp-1">{selectedProduct.name}</p>
              </div>
              <button onClick={() => setSelectedProduct(null)} className="text-gray-400 hover:text-white">✖</button>
            </div>

            <form onSubmit={handleAdjustSubmit} className="space-y-4 text-xs">
              <div className="p-3 bg-gray-950 rounded-xl border border-gray-800 space-y-1">
                <p className="text-gray-400">Current Stock: <strong className="text-white">{selectedProduct.stockQuantity}</strong></p>
                <p className="text-gray-400">Currently Available: <strong className="text-emerald-400">{selectedProduct.availableQuantity}</strong></p>
              </div>

              <div>
                <label className="block font-semibold text-gray-400 uppercase tracking-wider mb-1">
                  Adjustment Delta (Positive = Add, Negative = Deduct)
                </label>
                <input
                  type="number"
                  required
                  value={delta}
                  onChange={(e) => setDelta(e.target.value)}
                  placeholder="e.g. 10 or -5"
                  className="w-full px-4 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-400 uppercase tracking-wider mb-1">
                  Reason for Adjustment
                </label>
                <input
                  type="text"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Restock from supplier / Damaged goods"
                  className="w-full px-4 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-800">
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  className="px-4 py-2 bg-gray-800 text-gray-300 font-semibold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-violet-600 hover:bg-violet-500 text-white font-bold rounded-xl shadow-lg shadow-violet-600/30"
                >
                  {submitting ? 'Executing Lock...' : 'Execute Stock Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
