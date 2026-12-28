import { markerPercentOnRange, type LocalFuelStats } from "@/lib/local-price-context";
import { cn } from "@/lib/utils";

export function StationLocalPriceBar({
  stationPriceCents,
  stats,
  className,
}: {
  stationPriceCents: number;
  stats: LocalFuelStats;
  className?: string;
}) {
  const marker = markerPercentOnRange(stationPriceCents, stats.low, stats.high);
  const avgMarker = markerPercentOnRange(stats.average, stats.low, stats.high);

  return (
    <div
      data-testid="station-local-price-bar"
      className={cn("select-none", className)}
      aria-label="Local price range for this fuel type"
    >
      <div className="relative h-10 rounded-lg bg-muted/60">
        <div
          className="absolute inset-y-2 left-2 right-2 rounded-full bg-border/80"
          aria-hidden="true"
        />
        <div
          className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted-foreground/70"
          style={{ left: `calc(0.5rem + (100% - 1rem) * ${avgMarker / 100})` }}
          aria-hidden="true"
          title={`Local average ${stats.average.toFixed(1)}c`}
        />
        <div
          data-testid="station-local-price-marker"
          className="absolute top-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
          style={{ left: `calc(0.5rem + (100% - 1rem) * ${marker / 100})` }}
        >
          <span className="h-3 w-3 rounded-full border-2 border-background bg-foreground shadow-xs" />
        </div>
      </div>
      <div className="mt-1 grid grid-cols-3 gap-1 text-center font-mono text-[10px] tabular-nums text-muted-foreground">
        <span data-testid="station-local-low">{stats.low.toFixed(1)}c</span>
        <span data-testid="station-local-avg">avg {stats.average.toFixed(1)}c</span>
        <span data-testid="station-local-high">{stats.high.toFixed(1)}c</span>
      </div>
      <p className="mt-0.5 text-center text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
        Local range · {stats.count} stations in view
      </p>
    </div>
  );
}
