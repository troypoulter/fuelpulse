export function StationListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      data-testid="station-list-skeleton"
      className="space-y-2 px-1 py-2"
      aria-busy="true"
      aria-label="Loading stations"
    >
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="animate-pulse rounded-2xl border border-border bg-card p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-3 w-24 rounded bg-muted" />
              <div className="h-4 w-3/4 max-w-[14rem] rounded bg-muted" />
              <div className="h-3 w-full max-w-[18rem] rounded bg-muted" />
            </div>
            <div className="h-8 w-14 shrink-0 rounded bg-muted" />
          </div>
          <div className="mt-3 h-8 w-20 rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}