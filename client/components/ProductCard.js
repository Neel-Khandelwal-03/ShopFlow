/**
 * components/ProductCard.js — Product Listing Card
 */

'use client';

import { useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import useCartStore from '../lib/cartStore';
import useAuthStore from '../lib/authStore';

export default function ProductCard({ product }) {
  const { addItem } = useCartStore();
  const { user } = useAuthStore();
  const [adding, setAdding] = useState(false);

  const handleAddToCart = async (e) => {
    e.preventDefault();
    if (!user) {
      toast.error('Please log in to add items to your cart.');
      return;
    }

    setAdding(true);
    const res = await addItem(product.id, 1);
    setAdding(false);

    if (res.success) {
      toast.success(`Added "${product.name}" to cart!`);
    } else {
      toast.error(res.message);
    }
  };

  return (
    <div className="bg-gray-900 border border-gray-800/90 hover:border-violet-500/50 transition-all duration-200 rounded-2xl p-5 flex flex-col justify-between group shadow-xl hover:shadow-violet-500/10">
      <div>
        {/* Top Badges */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-gray-800 text-violet-400 border border-gray-700">
            {product.category}
          </span>
          <span
            className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
              product.inStock
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                : 'bg-red-500/10 text-red-400 border border-red-500/20'
            }`}
          >
            {product.availableQuantity > 0
              ? `${product.availableQuantity} in stock`
              : 'Out of Stock'}
          </span>
        </div>

        {/* Title & Description */}
        <Link href={`/products/${product.id}`} className="block">
          <h3 className="font-bold text-white text-base group-hover:text-violet-300 transition-colors line-clamp-1">
            {product.name}
          </h3>
          <p className="text-xs text-gray-400 mt-1.5 line-clamp-2 leading-relaxed">
            {product.description || 'High quality inventory product in ShopFlow store.'}
          </p>
        </Link>
      </div>

      {/* Price & Action Button */}
      <div className="mt-6 pt-4 border-t border-gray-800/80 flex items-center justify-between gap-3">
        <div>
          <span className="text-xs text-gray-500 block">Price</span>
          <span className="text-lg font-black text-white">
            ${Number(product.price).toFixed(2)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href={`/products/${product.id}`}
            className="px-3 py-2 text-xs font-semibold text-gray-300 hover:text-white bg-gray-800 hover:bg-gray-700 rounded-xl transition-colors"
          >
            Details
          </Link>
          <button
            onClick={handleAddToCart}
            disabled={adding || !product.inStock}
            className="px-3.5 py-2 text-xs font-bold text-white bg-violet-600 hover:bg-violet-500 active:bg-violet-700 disabled:opacity-40 disabled:hover:bg-violet-600 rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center gap-1.5"
          >
            <span>🛒</span>
            <span>{adding ? 'Adding...' : 'Add'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
