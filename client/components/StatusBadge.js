/**
 * components/StatusBadge.js — Color-coded Order Status Badge
 */

export default function StatusBadge({ status }) {
  const styles = {
    PENDING:    'bg-yellow-500/10 text-yellow-400 border-yellow-500/30',
    CONFIRMED:  'bg-blue-500/10 text-blue-400 border-blue-500/30',
    PROCESSING: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30',
    SHIPPED:    'bg-purple-500/10 text-purple-400 border-purple-500/30',
    DELIVERED:  'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    CANCELLED:  'bg-red-500/10 text-red-400 border-red-500/30',
  };

  const style = styles[status] || 'bg-gray-800 text-gray-400 border-gray-700';

  return (
    <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold border ${style}`}>
      {status}
    </span>
  );
}
