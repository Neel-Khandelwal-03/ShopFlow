/**
 * components/OrderTimeline.js — Visual Order Lifecycle Timeline Component
 */

export default function OrderTimeline({ currentStatus }) {
  const steps = [
    { key: 'PENDING', label: 'Order Placed', desc: 'Stock Reserved' },
    { key: 'CONFIRMED', label: 'Payment Confirmed', desc: 'Order Verified' },
    { key: 'PROCESSING', label: 'Processing', desc: 'Packing in Warehouse' },
    { key: 'SHIPPED', label: 'Shipped', desc: 'In Transit' },
    { key: 'DELIVERED', label: 'Delivered', desc: 'Package Delivered' },
  ];

  if (currentStatus === 'CANCELLED') {
    return (
      <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-6 text-center space-y-2">
        <div className="text-3xl">🚫</div>
        <h3 className="text-base font-bold text-red-400">Order Cancelled</h3>
        <p className="text-xs text-gray-400">
          This order was cancelled. Reserved inventory was restored to available stock.
        </p>
      </div>
    );
  }

  const currentIndex = steps.findIndex((s) => s.key === currentStatus);

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 shadow-xl space-y-6">
      <h3 className="text-sm font-bold text-gray-300 uppercase tracking-wider">
        Order Status Progress
      </h3>

      <div className="relative flex flex-col md:flex-row justify-between gap-6 md:gap-2">
        {steps.map((step, idx) => {
          const isDone = idx <= currentIndex;
          const isCurrent = idx === currentIndex;

          return (
            <div key={step.key} className="flex-1 flex flex-row md:flex-col items-center gap-3 md:text-center relative">
              {/* Connector line for desktop */}
              {idx < steps.length - 1 && (
                <div
                  className={`hidden md:block absolute top-4 left-1/2 w-full h-0.5 -z-0 transition-colors ${
                    idx < currentIndex ? 'bg-emerald-500' : 'bg-gray-800'
                  }`}
                />
              )}

              {/* Step indicator circle */}
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold z-10 transition-all shadow-md ${
                  isCurrent
                    ? 'bg-violet-600 text-white ring-4 ring-violet-600/30 scale-110'
                    : isDone
                    ? 'bg-emerald-500 text-white shadow-emerald-500/20'
                    : 'bg-gray-950 text-gray-600 border border-gray-800'
                }`}
              >
                {isDone ? '✓' : idx + 1}
              </div>

              <div>
                <p
                  className={`text-xs font-bold transition-colors ${
                    isCurrent
                      ? 'text-violet-400'
                      : isDone
                      ? 'text-white'
                      : 'text-gray-500'
                  }`}
                >
                  {step.label}
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">{step.desc}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
