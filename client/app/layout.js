/**
 * app/layout.js — Root Layout with Global Providers
 */

'use client';

import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import './globals.css';

export default function RootLayout({ children }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000, // 1 minute
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      })
  );

  return (
    <html lang="en">
      <body className="bg-gray-950 text-gray-100 min-h-screen flex flex-col antialiased">
        <QueryClientProvider client={queryClient}>
          <Navbar />
          <div className="flex-grow">{children}</div>
          <Footer />
          <Toaster
            position="top-right"
            toastOptions={{
              duration: 3500,
              style: {
                background: '#111827',
                color: '#f3f4f6',
                border: '1px solid #374151',
                borderRadius: '0.75rem',
                fontSize: '0.875rem',
              },
            }}
          />
        </QueryClientProvider>
      </body>
    </html>
  );
}
