import { Loader2 } from 'lucide-react';

interface LoadMoreBarProps {
  shown: number;
  total: number;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  label?: string;
}

export function LoadMoreBar({
  shown,
  total,
  hasMore,
  loadingMore,
  onLoadMore,
  label = 'records',
}: LoadMoreBarProps) {
  if (total === 0 && !hasMore) return null;
  const remaining = Math.max(0, total - shown);
  const nextCount = Math.min(25, remaining || 25);

  return (
    <div className="px-4 py-3 border-t border-neutral-200 bg-neutral-50 flex flex-wrap items-center justify-between gap-2 text-xs">
      <span className="text-neutral-600 font-mono tabular-nums">
        Showing <strong className="text-neutral-900">{shown}</strong> of{' '}
        <strong className="text-neutral-900">{total}</strong> {label}
      </span>
      {hasMore ? (
        <button
          type="button"
          disabled={loadingMore}
          onClick={onLoadMore}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
        >
          {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {loadingMore ? 'Loading...' : `Load Next ${nextCount}`}
        </button>
      ) : (
        <span className="text-[11px] text-neutral-500">All matching {label} loaded</span>
      )}
    </div>
  );
}
