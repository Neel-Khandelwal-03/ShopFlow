/**
 * app/products/page.js — Product Catalog & Search/Filter Page
 */

'use client';

import { useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import ProductCard from '../../components/ProductCard';

function ProductCatalog() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [category, setCategory] = useState(searchParams.get('category') || '');
  const [sortBy, setSortBy] = useState(searchParams.get('sortBy') || 'newest');
  const [minPrice, setMinPrice] = useState(searchParams.get('minPrice') || '');
  const [maxPrice, setMaxPrice] = useState(searchParams.get('maxPrice') || '');
  const [page, setPage] = useState(parseInt(searchParams.get('page') || '1'));

  // Sync state with URL query parameters
  const updateUrl = (newParams) => {
    const params = new URLSearchParams(searchParams);
    Object.entries(newParams).forEach(([key, val]) => {
      if (val) {
        params.set(key, val);
      } else {
        params.delete(key);
      }
    });
    router.push(`/products?${params.toString()}`);
  };

  // Fetch product categories
  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const res = await api.get('/products/categories');
      return res.data.data.categories || [];
    },
  });

  // Fetch paginated & filtered products using React Query
  const { data, isLoading, isError } = useQuery({
    queryKey: ['products', search, category, sortBy, minPrice, maxPrice, page],
    queryFn: async () => {
      const params = { page, limit: 12 };
      if (search) params.search = search;
      if (category) params.category = category;
      if (sortBy) params.sortBy = sortBy;
      if (minPrice) params.minPrice = minPrice;
      if (maxPrice) params.maxPrice = maxPrice;

      const res = await api.get('/products', { params });
      return res.data.data;
    },
  });

  const products = data?.products || [];
  const pagination = data?.pagination || { page: 1, totalPages: 1, total: 0 };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    updateUrl({ search, page: 1 });
  };

  const handleCategoryChange = (cat) => {
    const nextCat = category === cat ? '' : cat;
    setCategory(nextCat);
    setPage(1);
    updateUrl({ category: nextCat, page: 1 });
  };

  const handleSortChange = (e) => {
    const val = e.target.value;
    setSortBy(val);
    updateUrl({ sortBy: val });
  };

  return (
    <div className="space-y-8">
      {/* Search & Filter Controls */}
      <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-4 shadow-xl">
        <div className="flex flex-col md:flex-row gap-4">
          <form onSubmit={handleSearchSubmit} className="flex-1 flex gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products by name or description..."
              className="flex-1 px-4 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
            />
            <button
              type="submit"
              className="px-5 py-2.5 bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm rounded-xl transition-all shadow-md shadow-violet-600/20"
            >
              Search
            </button>
          </form>

          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider whitespace-nowrap">
              Sort By:
            </label>
            <select
              value={sortBy}
              onChange={handleSortChange}
              className="px-3 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
            >
              <option value="newest">Newest Arrival</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="name_asc">Name: A to Z</option>
            </select>
          </div>
        </div>

        {categories.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-2">
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider mr-1">
              Category:
            </span>
            <button
              onClick={() => handleCategoryChange('')}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                category === ''
                  ? 'bg-violet-600 text-white shadow-md shadow-violet-600/30'
                  : 'bg-gray-800 text-gray-400 hover:text-white border border-gray-700'
              }`}
            >
              All Categories
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => handleCategoryChange(cat)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                  category === cat
                    ? 'bg-violet-600 text-white shadow-md shadow-violet-600/30'
                    : 'bg-gray-800 text-gray-400 hover:text-white border border-gray-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Product Grid / Loading / Empty State */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="bg-gray-900 border border-gray-800 rounded-2xl p-5 h-64 animate-pulse" />
          ))}
        </div>
      ) : isError ? (
        <div className="p-12 text-center bg-gray-900 border border-gray-800 rounded-2xl">
          <p className="text-red-400 font-bold">Failed to load products</p>
          <p className="text-xs text-gray-500 mt-1">Make sure the Express API server is running on port 5000.</p>
        </div>
      ) : products.length === 0 ? (
        <div className="p-16 text-center bg-gray-900 border border-gray-800 rounded-2xl space-y-3">
          <span className="text-4xl">🔍</span>
          <h3 className="text-lg font-bold text-white">No products found</h3>
          <p className="text-xs text-gray-400 max-w-sm mx-auto">
            No products match your current search query or filter parameters. Try clearing your filters.
          </p>
          <button
            onClick={() => {
              setSearch('');
              setCategory('');
              router.push('/products');
            }}
            className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white text-xs font-semibold rounded-xl"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-8 border-t border-gray-800">
              <button
                disabled={page <= 1}
                onClick={() => {
                  const p = page - 1;
                  setPage(p);
                  updateUrl({ page: p });
                }}
                className="px-4 py-2 bg-gray-900 hover:bg-gray-800 disabled:opacity-40 text-gray-300 rounded-xl text-xs font-semibold border border-gray-800"
              >
                Previous
              </button>
              <span className="text-xs text-gray-400 font-mono px-3">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                disabled={page >= pagination.totalPages}
                onClick={() => {
                  const p = page + 1;
                  setPage(p);
                  updateUrl({ page: p });
                }}
                className="px-4 py-2 bg-gray-900 hover:bg-gray-800 disabled:opacity-40 text-gray-300 rounded-xl text-xs font-semibold border border-gray-800"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function ProductsPage() {
  return (
    <main className="min-h-screen max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-black text-white tracking-tight">
          Product Catalog
        </h1>
        <p className="text-sm text-gray-400 mt-1">
          Explore high-quality products with real-time stock availability
        </p>
      </div>

      <Suspense fallback={<div className="bg-gray-900 border border-gray-800 rounded-2xl p-8 text-center text-xs text-gray-500">Loading catalog...</div>}>
        <ProductCatalog />
      </Suspense>
    </main>
  );
}
