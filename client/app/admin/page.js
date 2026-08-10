/**
 * app/admin/page.js — Admin Executive Dashboard Overview
 */

'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import api from '../../lib/api';
import useAuthStore from '../../lib/authStore';

export default function AdminDashboardPage() {
  const { user } = useAuthStore();

  const { data: statsData, isLoading, isError } = useQuery({
    queryKey: ['admin-stats'],
    queryFn: async () => {
      const res = await api.get('/admin/dashboard/stats');
      return res.data.data;
    },
    enabled: Boolean(user && user.role === 'ADMIN'),
  });

  const { data: topProducts = [] } = useQuery({
    queryKey: ['admin-top-products'],
    queryFn: async () => {
      const res = await api.get('/admin/analytics/top-products');
      return res.data.data.topProducts || [];
    },
    enabled: Boolean(user && user.role === 'ADMIN'),
  });

  if (!user || user.role !== 'ADMIN') {
    return (
      <main className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="text-4xl">🚫</div>
        <h1 className="text-2xl font-extrabold text-white">403 Access Denied</h1>
        <p className="text-xs text-gray-400">
          You must be logged in as an Administrator to access the Admin Portal.
        </p>
        <Link
          href="/login?redirect=/admin"
          className="inline-block px-6 py-3 bg-violet-600 text-white font-bold text-sm rounded-xl shadow-lg shadow-violet-600/30"
        >
          Admin Login
        </Link>
      </main>
    );
  }

  const revenue = statsData?.revenue || { totalRevenue: 0 };
  const orders = statsData?.orders || { total: 0, pending: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0 };
  const products = statsData?.products || { total: 0, lowStock: 0 };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-800 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-black text-white tracking-tight">Admin Executive Dashboard</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-violet-500/20 text-violet-300 border border-violet-500/30">
              ADMIN PORTAL
            </span>
          </div>
          <p className="text-sm text-gray-400 mt-1">
            Real-time PostgreSQL aggregated analytics, sales metrics, and stock alerts
          </p>
        </div>

        {/* Quick Admin Nav Tabs */}
        <div className="flex items-center gap-2">
          <Link
            href="/admin/products"
            className="px-4 py-2 bg-gray-900 hover:bg-gray-800 text-gray-200 text-xs font-bold rounded-xl border border-gray-800 transition-colors"
          >
            Manage Products
          </Link>
          <Link
            href="/admin/inventory"
            className="px-4 py-2 bg-gray-900 hover:bg-gray-800 text-gray-200 text-xs font-bold rounded-xl border border-gray-800 transition-colors"
          >
            Manage Inventory
          </Link>
          <Link
            href="/admin/orders"
            className="px-4 py-2 bg-gray-900 hover:bg-gray-800 text-gray-200 text-xs font-bold rounded-xl border border-gray-800 transition-colors"
          >
            Manage Orders
          </Link>
        </div>
      </div>

      {/* Metrics Cards Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-gray-900 border border-gray-800 rounded-3xl p-6 h-32 animate-pulse" />
          ))}
        </div>
      ) : isError ? (
        <div className="p-8 bg-gray-900 border border-gray-800 rounded-3xl text-center text-red-400 font-bold">
          Failed to load dashboard metrics
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 shadow-xl space-y-2">
            <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Total Revenue</span>
            <p className="text-3xl font-black text-emerald-400">
              ${Number(revenue.totalRevenue || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="text-[11px] text-gray-500">Gross sales across completed orders</p>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 shadow-xl space-y-2">
            <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Total Orders</span>
            <p className="text-3xl font-black text-white">{orders.total || 0}</p>
            <p className="text-[11px] text-yellow-400 font-semibold">{orders.pending || 0} pending processing</p>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 shadow-xl space-y-2">
            <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Catalog Products</span>
            <p className="text-3xl font-black text-white">{products.total || 0}</p>
            <p className="text-[11px] text-gray-500">Active catalog items</p>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 shadow-xl space-y-2">
            <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Low Stock Alerts</span>
            <p className="text-3xl font-black text-amber-400">{products.lowStock || 0}</p>
            <p className="text-[11px] text-amber-400/80 font-semibold">Items below stock threshold</p>
          </div>
        </div>
      )}

      {/* Analytics Breakdown & Top Products */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Order Status Breakdown */}
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 space-y-4 shadow-xl">
          <h2 className="text-lg font-bold text-white border-b border-gray-800 pb-3">
            Order Distribution by Status
          </h2>

          <div className="space-y-3 text-xs">
            <div className="flex justify-between items-center p-2.5 bg-gray-950 rounded-xl border border-gray-800">
              <span className="text-yellow-400 font-bold">PENDING</span>
              <span className="text-white font-mono font-bold">{orders.pending || 0}</span>
            </div>
            <div className="flex justify-between items-center p-2.5 bg-gray-950 rounded-xl border border-gray-800">
              <span className="text-indigo-400 font-bold">PROCESSING</span>
              <span className="text-white font-mono font-bold">{orders.processing || 0}</span>
            </div>
            <div className="flex justify-between items-center p-2.5 bg-gray-950 rounded-xl border border-gray-800">
              <span className="text-purple-400 font-bold">SHIPPED</span>
              <span className="text-white font-mono font-bold">{orders.shipped || 0}</span>
            </div>
            <div className="flex justify-between items-center p-2.5 bg-gray-950 rounded-xl border border-gray-800">
              <span className="text-emerald-400 font-bold">DELIVERED</span>
              <span className="text-white font-mono font-bold">{orders.delivered || 0}</span>
            </div>
            <div className="flex justify-between items-center p-2.5 bg-gray-950 rounded-xl border border-gray-800">
              <span className="text-red-400 font-bold">CANCELLED</span>
              <span className="text-white font-mono font-bold">{orders.cancelled || 0}</span>
            </div>
          </div>
        </div>

        {/* Top Selling Products Table */}
        <div className="lg:col-span-2 bg-gray-900 border border-gray-800 rounded-3xl p-6 space-y-4 shadow-xl">
          <h2 className="text-lg font-bold text-white border-b border-gray-800 pb-3">
            Top Performing Products
          </h2>

          {topProducts.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-gray-500 border-b border-gray-800 uppercase font-mono">
                    <th className="pb-3">Product Name</th>
                    <th className="pb-3 text-right">Units Sold</th>
                    <th className="pb-3 text-right">Total Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800/60">
                  {topProducts.map((p) => (
                    <tr key={p.productId} className="hover:bg-gray-950/40">
                      <td className="py-3 font-semibold text-white">{p.productName}</td>
                      <td className="py-3 text-right font-mono font-bold text-violet-400">
                        {p.totalUnitsSold}
                      </td>
                      <td className="py-3 text-right font-mono font-bold text-emerald-400">
                        ${Number(p.totalRevenue).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-gray-500">
              No product analytics available yet.
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
