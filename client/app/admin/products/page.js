/**
 * app/admin/products/page.js — Admin Product Management Page
 */

'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import toast from 'react-hot-toast';
import api from '../../../lib/api';
import useAuthStore from '../../../lib/authStore';

export default function AdminProductsPage() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();

  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);

  // Form states
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('');
  const [initialStock, setInitialStock] = useState('10');
  const [submitting, setSubmitting] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin-products', search],
    queryFn: async () => {
      const params = { limit: 50 };
      if (search) params.search = search;
      const res = await api.get('/products', { params });
      return res.data.data;
    },
    enabled: Boolean(user && user.role === 'ADMIN'),
  });

  const products = data?.products || [];

  const handleOpenAdd = () => {
    setEditingProduct(null);
    setName('');
    setDescription('');
    setPrice('');
    setCategory('Electronics');
    setInitialStock('10');
    setShowModal(true);
  };

  const handleOpenEdit = (p) => {
    setEditingProduct(p);
    setName(p.name);
    setDescription(p.description || '');
    setPrice(p.price);
    setCategory(p.category);
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);

    try {
      if (editingProduct) {
        // Edit Product
        await api.patch(`/products/${editingProduct.id}`, {
          name,
          description,
          price: parseFloat(price),
          category,
        });
        toast.success(`Updated "${name}" successfully!`);
      } else {
        // Add Product
        await api.post('/products', {
          name,
          description,
          price: parseFloat(price),
          category,
          initialStock: parseInt(initialStock),
        });
        toast.success(`Created product "${name}"!`);
      }

      queryClient.invalidateQueries(['admin-products']);
      queryClient.invalidateQueries(['products']);
      setShowModal(false);
    } catch (err) {
      const message = err.response?.data?.error?.message || 'Operation failed.';
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (p) => {
    if (!confirm(`Are you sure you want to soft-delete product "${p.name}"?`)) return;

    try {
      await api.delete(`/products/${p.id}`);
      toast.success(`Product "${p.name}" soft-deleted.`);
      queryClient.invalidateQueries(['admin-products']);
      queryClient.invalidateQueries(['products']);
    } catch (err) {
      const message = err.response?.data?.error?.message || 'Failed to delete product.';
      toast.error(message);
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
            <span className="text-gray-300">Products</span>
          </div>
          <h1 className="text-3xl font-black text-white tracking-tight">Product Management</h1>
        </div>

        <button
          onClick={handleOpenAdd}
          className="px-5 py-2.5 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-violet-600/30 transition-all"
        >
          + Add New Product
        </button>
      </div>

      {/* Search Filter */}
      <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4 flex gap-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter products by name..."
          className="flex-1 px-4 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
        />
      </div>

      {/* Products Table */}
      {isLoading ? (
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-8 h-64 animate-pulse" />
      ) : isError ? (
        <div className="p-8 bg-gray-900 border border-gray-800 rounded-3xl text-center text-red-400 font-bold">
          Failed to load products
        </div>
      ) : (
        <div className="bg-gray-900 border border-gray-800 rounded-3xl overflow-hidden shadow-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-950 text-gray-400 font-mono border-b border-gray-800">
                <tr>
                  <th className="p-4">Name & Details</th>
                  <th className="p-4">Category</th>
                  <th className="p-4">Price</th>
                  <th className="p-4">Stock</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-gray-950/40 transition-colors">
                    <td className="p-4">
                      <p className="font-bold text-white text-sm">{p.name}</p>
                      <p className="text-[11px] text-gray-500 font-mono">ID: {p.id}</p>
                    </td>
                    <td className="p-4 font-semibold text-gray-300">{p.category}</td>
                    <td className="p-4 font-bold text-white font-mono">${Number(p.price).toFixed(2)}</td>
                    <td className="p-4 font-mono font-bold text-violet-400">{p.availableQuantity} available</td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${p.isActive ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'}`}>
                        {p.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </td>
                    <td className="p-4 text-right space-x-2">
                      <button
                        onClick={() => handleOpenEdit(p)}
                        className="px-3 py-1 bg-gray-800 hover:bg-gray-700 text-white rounded-lg text-xs font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(p)}
                        className="px-3 py-1 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 rounded-lg text-xs font-semibold"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 sm:p-8 max-w-lg w-full space-y-6 shadow-2xl">
            <div className="flex justify-between items-center border-b border-gray-800 pb-4">
              <h2 className="text-xl font-bold text-white">
                {editingProduct ? 'Edit Product' : 'Add New Product'}
              </h2>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-white">✖</button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-gray-400 uppercase tracking-wider mb-1">Product Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-4 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-400 uppercase tracking-wider mb-1">Description</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-4 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-gray-400 uppercase tracking-wider mb-1">Price ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full px-4 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-400 uppercase tracking-wider mb-1">Category</label>
                  <input
                    type="text"
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-4 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              {!editingProduct && (
                <div>
                  <label className="block font-semibold text-gray-400 uppercase tracking-wider mb-1">Initial Stock Quantity</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={initialStock}
                    onChange={(e) => setInitialStock(e.target.value)}
                    className="w-full px-4 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 bg-gray-800 text-gray-300 font-semibold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-violet-600 hover:bg-violet-500 text-white font-bold rounded-xl shadow-lg shadow-violet-600/30"
                >
                  {submitting ? 'Saving...' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
