/**
 * lib/authStore.js — Zustand Auth & User Store
 *
 * Manages client authentication state, user profile, access token, and initialization.
 */

import { create } from 'zustand';
import api from './api';

const useAuthStore = create((set, get) => ({
  user: null,
  accessToken: null,
  isInitialized: false,
  isLoading: false,

  setAuth: (user, accessToken) => set({ user, accessToken, isInitialized: true }),

  logoutStore: () => set({ user: null, accessToken: null, isInitialized: true }),

  // Initialize Auth state on application load by calling /auth/me or /auth/refresh
  initAuth: async () => {
    if (get().isInitialized) return;

    try {
      // First try refreshing tokens via httpOnly refresh cookie
      const res = await api.post('/auth/refresh');
      const { user, accessToken } = res.data.data;
      set({ user, accessToken, isInitialized: true });
    } catch (err) {
      set({ user: null, accessToken: null, isInitialized: true });
    }
  },

  login: async (email, password) => {
    set({ isLoading: true });
    try {
      const res = await api.post('/auth/login', { email, password });
      const { user, accessToken } = res.data.data;
      set({ user, accessToken, isLoading: false, isInitialized: true });
      return { success: true, user };
    } catch (err) {
      set({ isLoading: false });
      const message = err.response?.data?.error?.message || 'Login failed. Please check your credentials.';
      return { success: false, message };
    }
  },

  register: async (name, email, password) => {
    set({ isLoading: true });
    try {
      const res = await api.post('/auth/register', { name, email, password });
      const { user, accessToken } = res.data.data;
      set({ user, accessToken, isLoading: false, isInitialized: true });
      return { success: true, user };
    } catch (err) {
      set({ isLoading: false });
      const message = err.response?.data?.error?.message || 'Registration failed. Please try again.';
      return { success: false, message };
    }
  },

  updateProfile: async (data) => {
    set({ isLoading: true });
    try {
      const res = await api.patch('/auth/me', data);
      const { user } = res.data.data;
      set({ user, isLoading: false });
      return { success: true, user };
    } catch (err) {
      set({ isLoading: false });
      const message = err.response?.data?.error?.message || 'Profile update failed.';
      return { success: false, message };
    }
  },

  logout: async () => {
    try {
      await api.post('/auth/logout');
    } catch (err) {
      // Ignore logout errors
    } finally {
      set({ user: null, accessToken: null });
    }
  },
}));

export default useAuthStore;
