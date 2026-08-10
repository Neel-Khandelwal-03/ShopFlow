/**
 * app/products/[id]/page.js — Product Details Page
 */

'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../../lib/api';
import useCartStore from '../../../lib/cartStore';
import useAuthStore from '../../../lib/authStore';

export default function ProductDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const { user } = useAuthStore();
  const { addItem } = useCartStore();

  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);

  // Fetch product detail using React Query
  const { data: product, isLoading, isError } = useQuery({
    queryKey: ['product', id],
    queryFn: async () => {
      const res = await api.get(`/products/${id}`);
      return res.data.data.product;
    },
    enabled: Boolean(id),
  });

  const handleAddToCart = async () => {
    if (!user) {
      toast.error('Please log in to add items to your cart.');
      router.push(`/login?redirect=/products/${id}`);
      return;
    }

    if (quantity > product.availableQuantity) {
      toast.error(`Only ${product.availableQuantity} units available in stock.`);
      return;
    }

    setAdding(true);
    const res = await addItem(product.id, quantity);
    setAdding(false);

    if (res.success) {
      toast.success(`Added ${quantity} unit(s) of "${product.name}" to cart!`);
    } else {
      toast.error(res.message);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16">
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-8 h-96 animate-pulse" />
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="text-4xl">⚠️</div>
        <h2 className="text-xl font-bold text-white">Product Not Found</h2>
        <p className="text-xs text-gray-400">The product you requested does not exist or has been removed.</p>
        <button
          onClick={() => router.push('/products')}
          className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold rounded-xl"
        >
          Back to Catalog
        </button>
      </div>
    );
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <button
        onClick={() => router.back()}
        className="text-xs font-semibold text-gray-400 hover:text-white mb-6 flex items-center gap-1.5 transition-colors"
      >
        <span>←</span> Back to Products
      </button>

      <div className="bg-gray-900 border border-gray-800 rounded-3xl p-8 md:p-10 shadow-2xl grid grid-cols-1 md:grid-cols-2 gap-10">
        {/* Visual Product Placeholder / Image */}
        <div className="aspect-square rounded-2xl bg-gradient-to-br from-gray-950 via-gray-900 to-violet-950/40 border border-gray-800 flex flex-col items-center justify-center p-6 text-center shadow-inner">
          <div className="w-20 h-20 rounded-2xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-4xl mb-4 shadow-lg shadow-violet-500/20">
            📦
          </div>
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-widest">
            {product.category}
          </span>
          <span className="text-xs text-gray-600 mt-1 font-mono">ID: {product.id}</span>
        </div>

        {/* Product Details & Actions */}
        <div className="flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/20">
                {product.category}
              </span>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                  product.inStock
                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    : 'bg-red-500/10 text-red-400 border border-red-500/20'
                }`}
              >
                {product.availableQuantity > 0 ? `${product.availableQuantity} available` : 'Out of Stock'}
              </span>
            </div>

            <h1 className="text-3xl font-black text-white tracking-tight leading-tight">
              {product.name}
            </h1>

            <p className="text-2xl font-black text-white">
              ${Number(product.price).toFixed(2)}
            </p>

            <p className="text-sm text-gray-400 leading-relaxed pt-2 border-t border-gray-800">
              {product.description || 'Premium build quality product backed by ShopFlow atomic inventory system.'}
            </p>
          </div>

          {/* Quantity Controls & Add to Cart Button */}
          <div className="space-y-4 pt-6 border-t border-gray-800">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                Quantity:
              </label>
              <div className="flex items-center gap-3 bg-gray-950 border border-gray-800 rounded-xl p-1">
                <button
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 rounded-lg bg-gray-900 hover:bg-gray-800 disabled:opacity-30 text-white font-bold text-sm flex items-center justify-center"
                >
                  -
                </button>
                <span className="w-8 text-center text-sm font-bold text-white font-mono">
                  {quantity}
                </span>
                <button
                  disabled={quantity >= product.availableQuantity}
                  onClick={() => setQuantity((q) => Math.min(product.availableQuantity, q + 1))}
                  className="w-8 h-8 rounded-lg bg-gray-900 hover:bg-gray-800 disabled:opacity-30 text-white font-bold text-sm flex items-center justify-center"
                >
                  +
                </button>
              </div>
            </div>

            <button
              onClick={handleAddToCart}
              disabled={adding || !product.inStock}
              className="w-full py-4 bg-violet-600 hover:bg-violet-500 active:bg-violet-700 disabled:opacity-40 text-white font-extrabold rounded-2xl text-base shadow-xl shadow-violet-600/30 transition-all flex items-center justify-center gap-2"
            >
              <span>🛒</span>
              <span>{adding ? 'Adding to Cart...' : `Add ${quantity} to Cart`}</span>
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
