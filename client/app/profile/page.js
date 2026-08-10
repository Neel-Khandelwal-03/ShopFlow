/**
 * app/profile/page.js — User Profile Page
 */

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import useAuthStore from '../../lib/authStore';

export default function ProfilePage() {
  const router = useRouter();
  const { user, logout, updateProfile, isLoading } = useAuthStore();

  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!user) {
    return (
      <main className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="text-4xl">🔐</div>
        <h1 className="text-2xl font-extrabold text-white">Authentication Required</h1>
        <p className="text-xs text-gray-400">Please log in to access your profile.</p>
        <button
          onClick={() => router.push('/login')}
          className="px-6 py-3 bg-violet-600 text-white font-bold text-sm rounded-xl"
        >
          Log In
        </button>
      </main>
    );
  }

  const handleUpdate = async (e) => {
    e.preventDefault();
    setSaving(true);

    const res = await updateProfile({ name, email });
    setSaving(false);

    if (res.success) {
      toast.success('Profile updated successfully!');
      setEditing(false);
    } else {
      toast.error(res.message);
    }
  };

  const handleLogout = async () => {
    await logout();
    toast.success('Logged out.');
    router.push('/');
  };

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div>
        <h1 className="text-3xl font-black text-white tracking-tight">Account Profile</h1>
        <p className="text-sm text-gray-400 mt-1">Manage your account information and settings</p>
      </div>

      <div className="bg-gray-900 border border-gray-800 rounded-3xl p-8 shadow-2xl space-y-8">
        {/* User Badge / Avatar */}
        <div className="flex items-center gap-5 pb-6 border-b border-gray-800">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-2xl font-black text-white shadow-xl shadow-violet-500/20 ring-2 ring-violet-400/30">
            {user.name ? user.name[0].toUpperCase() : 'U'}
          </div>
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-bold text-white">{user.name}</h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-violet-500/20 text-violet-300 border border-violet-500/30">
                {user.role}
              </span>
            </div>
            <p className="text-xs text-gray-400 mt-0.5">{user.email}</p>
          </div>
        </div>

        {/* Profile Information / Edit Form */}
        {editing ? (
          <form onSubmit={handleUpdate} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-3 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-3 bg-gray-950 border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl shadow-md"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-5 py-2.5 bg-gray-800 hover:bg-gray-700 text-gray-300 font-semibold text-xs rounded-xl"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="bg-gray-950 p-4 rounded-2xl border border-gray-800">
                <span className="text-gray-500 block mb-1">Account Name</span>
                <span className="text-white font-bold text-sm">{user.name}</span>
              </div>
              <div className="bg-gray-950 p-4 rounded-2xl border border-gray-800">
                <span className="text-gray-500 block mb-1">Email Address</span>
                <span className="text-white font-bold text-sm">{user.email}</span>
              </div>
            </div>

            <div className="pt-2">
              <button
                onClick={() => setEditing(true)}
                className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white font-bold text-xs rounded-xl transition-colors"
              >
                Edit Profile Information
              </button>
            </div>
          </div>
        )}

        {/* Action Options */}
        <div className="pt-6 border-t border-gray-800 flex justify-between items-center">
          <button
            onClick={handleLogout}
            className="px-4 py-2 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 font-bold text-xs rounded-xl transition-all"
          >
            Sign Out of Account
          </button>

          {user.role === 'ADMIN' && (
            <button
              onClick={() => router.push('/admin')}
              className="px-4 py-2 bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/40 text-violet-300 font-bold text-xs rounded-xl transition-all"
            >
              Open Admin Portal →
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
