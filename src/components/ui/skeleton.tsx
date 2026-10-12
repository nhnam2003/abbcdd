// Skeleton loading đúng hình (P2-01): bảng + thẻ, thay spinner chung ở trang list.

export function TableSkeleton({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800" aria-label="Đang tải">
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={r}
          className="grid gap-3 border-b border-neutral-100 p-4 last:border-0 dark:border-neutral-800"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: cols }).map((_, c) => (
            <div key={c} className="h-4 animate-pulse rounded bg-neutral-200/70 dark:bg-neutral-800" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function CardSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-label="Đang tải">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="space-y-3 rounded-2xl border border-neutral-200 p-6 dark:border-neutral-800">
          <div className="h-5 w-2/3 animate-pulse rounded bg-neutral-200/70 dark:bg-neutral-800" />
          <div className="h-4 w-full animate-pulse rounded bg-neutral-200/70 dark:bg-neutral-800" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-neutral-200/70 dark:bg-neutral-800" />
        </div>
      ))}
    </div>
  );
}
