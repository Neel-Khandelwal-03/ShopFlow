/**
 * lib/cartStore.js — Zustand Store for Cart UI State & Item Badges
 */

import { create } from 'zustand';
import api from './api';

const useCartStore = create((set, get) => ({
  cart: null,
  itemCount: 0,
  subtotal: 0,
  isLoading: false,

  fetchCart: async () => {
    try {
      set({ isLoading: true });
      const res = await api.get('/cart');
      const cart = res.data.data.cart;
      set({
        cart,
        itemCount: cart.itemCount || 0,
        subtotal: cart.subtotal || 0,
        isLoading: false,
      });
      return cart;
    } catch (err) {
      set({ cart: null, itemCount: 0, subtotal: 0, isLoading: false });
      return null;
    }
  },

  addItem: async (productId, quantity = 1) => {
    try {
      const res = await api.post('/cart/items', { productId, quantity });
      const cart = res.data.data.cart;
      set({
        cart,
        itemCount: cart.itemCount || 0,
        subtotal: cart.subtotal || 0,
      });
      return { success: true, cart };
    } catch (err) {
      const message = err.response?.data?.error?.message || 'Failed to add item to cart.';
      return { success: false, message };
    }
  },

  updateItem: async (itemId, quantity) => {
    try {
      const res = await api.put(`/cart/items/${itemId}`, { quantity });
      const cart = res.data.data.cart;
      set({
        cart,
        itemCount: cart.itemCount || 0,
        subtotal: cart.subtotal || 0,
      });
      return { success: true, cart };
    } catch (err) {
      const message = err.response?.data?.error?.message || 'Failed to update item quantity.';
      return { success: false, message };
    }
  },

  removeItem: async (itemId) => {
    try {
      const res = await api.delete(`/cart/items/${itemId}`);
      const cart = res.data.data.cart;
      set({
        cart,
        itemCount: cart.itemCount || 0,
        subtotal: cart.subtotal || 0,
      });
      return { success: true, cart };
    } catch (err) {
      const message = err.response?.data?.error?.message || 'Failed to remove item.';
      return { success: false, message };
    }
  },

  clearCart: async () => {
    try {
      await api.delete('/cart');
      set({ cart: { items: [], itemCount: 0, subtotal: 0 }, itemCount: 0, subtotal: 0 });
      return { success: true };
    } catch (err) {
      return { success: false };
    }
  },
}));

export default useCartStore;
