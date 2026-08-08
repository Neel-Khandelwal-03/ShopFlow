/**
 * app/layout.js — Root Layout
 *
 * In Next.js App Router, every page is wrapped by its nearest layout.
 * The root layout wraps every page in the entire app.
 *
 * This is where we:
 *  - Set global metadata (SEO)
 *  - Load global fonts
 *  - Include global CSS
 *  - Wrap with providers (React Query, Zustand) — added in Checkpoint 8
 */

import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata = {
  title: {
    default: 'ShopFlow — E-Commerce Management Platform',
    template: '%s | ShopFlow',
  },
  description:
    'ShopFlow is a modern e-commerce management platform with real-time inventory, order tracking, and an admin dashboard.',
  keywords: ['ecommerce', 'shopping', 'inventory', 'orders'],
  authors: [{ name: 'ShopFlow' }],
  openGraph: {
    title: 'ShopFlow — E-Commerce Management Platform',
    description: 'Modern e-commerce management platform',
    type: 'website',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-gray-950 text-gray-100 antialiased">
        {/* Providers (React Query, etc.) will wrap children here in Checkpoint 8 */}
        {children}
      </body>
    </html>
  );
}
