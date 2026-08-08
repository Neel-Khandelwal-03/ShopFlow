/**
 * app/page.js — Home Page (Checkpoint 1)
 *
 * Minimal, styled landing page that:
 *  1. Shows the ShopFlow brand
 *  2. Confirms the frontend is running
 *  3. Displays a live API health-check status by calling the backend
 *
 * The health-check fetch is done server-side using Next.js Server Components
 * (default in App Router). This means:
 *  - No hydration needed for the initial data
 *  - The page renders with data already populated (good for SEO)
 *  - Falls back gracefully if the backend is not yet running
 *
 * Future pages (products, cart, orders) will be built in Checkpoints 8–9.
 */

async function getApiHealth() {
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api'}/health`,
      {
        cache: 'no-store', // Always fetch fresh data (not cached between requests)
        signal: AbortSignal.timeout(3000), // Timeout after 3 seconds
      }
    );

    if (!res.ok) return { status: 'error', message: `HTTP ${res.status}` };
    return await res.json();
  } catch (err) {
    return {
      status: 'offline',
      message: 'Backend not reachable — start the server with: cd server && npm run dev',
    };
  }
}

export default async function HomePage() {
  const health = await getApiHealth();
  const isHealthy = health?.data?.status === 'healthy';

  return (
    <main className="min-h-screen bg-gray-950 flex flex-col items-center justify-center px-6">
      {/* ── Hero ───────────────────────────────────────────────── */}
      <div className="text-center mb-16">
        <div className="inline-flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-2xl shadow-lg shadow-violet-500/30">
            🛍
          </div>
          <h1 className="text-4xl font-bold text-white tracking-tight">
            Shop<span className="text-violet-400">Flow</span>
          </h1>
        </div>

        <p className="text-xl text-gray-400 max-w-2xl mx-auto leading-relaxed">
          E-Commerce Management Platform — built as a production-quality, portfolio-grade
          full-stack application demonstrating real engineering skills.
        </p>
      </div>

      {/* ── Status Cards ────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-2xl mb-16">
        {/* Frontend status */}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6">
          <div className="flex items-center gap-3 mb-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50 animate-pulse" />
            <span className="text-sm font-semibold text-emerald-400 uppercase tracking-wider">
              Frontend
            </span>
          </div>
          <p className="text-white font-semibold text-lg">Next.js App Router</p>
          <p className="text-gray-500 text-sm mt-1">Running on port 3000</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {['React', 'Tailwind CSS', 'App Router'].map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 text-xs rounded-md bg-gray-800 text-gray-400 border border-gray-700"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>

        {/* Backend status */}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6">
          <div className="flex items-center gap-3 mb-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isHealthy
                  ? 'bg-emerald-400 shadow-sm shadow-emerald-400/50 animate-pulse'
                  : 'bg-red-400'
              }`}
            />
            <span
              className={`text-sm font-semibold uppercase tracking-wider ${
                isHealthy ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              Backend API
            </span>
          </div>
          <p className="text-white font-semibold text-lg">Express REST API</p>
          <p className="text-gray-500 text-sm mt-1">
            {isHealthy
              ? `Running on port 5000 • Uptime: ${health.data.uptime}`
              : health.message || 'Not connected'}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {['Node.js', 'Express', 'Winston'].map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 text-xs rounded-md bg-gray-800 text-gray-400 border border-gray-700"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* ── Checkpoint Progress ───────────────────────────────────── */}
      <div className="w-full max-w-2xl bg-gray-900 border border-gray-800 rounded-2xl p-6">
        <h2 className="text-white font-semibold mb-4 text-lg">Build Progress</h2>
        <div className="space-y-3">
          {[
            { cp: 1, label: 'Project Setup & Architecture', done: true },
            { cp: 2, label: 'PostgreSQL Schema & Migrations', done: false },
            { cp: 3, label: 'Authentication & Authorization', done: false },
            { cp: 4, label: 'Product APIs', done: false },
            { cp: 5, label: 'Inventory Management', done: false },
            { cp: 6, label: 'Cart System', done: false },
            { cp: 7, label: 'Order Processing (Transactional)', done: false },
            { cp: 8, label: 'Next.js Frontend', done: false },
          ].map(({ cp, label, done }) => (
            <div key={cp} className="flex items-center gap-3">
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                  done
                    ? 'bg-violet-500 text-white'
                    : 'bg-gray-800 text-gray-500 border border-gray-700'
                }`}
              >
                {done ? '✓' : cp}
              </span>
              <span className={`text-sm ${done ? 'text-white' : 'text-gray-500'}`}>
                {label}
              </span>
            </div>
          ))}
        </div>
      </div>

      <p className="mt-12 text-gray-600 text-sm">
        ShopFlow © {new Date().getFullYear()} — Built incrementally, checkpoint by checkpoint
      </p>
    </main>
  );
}
