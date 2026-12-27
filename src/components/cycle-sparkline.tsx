import { useMemo } from "react";
import type { DailyHistoryPoint } from "@/lib/history";
import { cn } from "@/lib/utils";

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function CycleSparkline({
  series,
  cheapestPrice,
  className,
}: {
  series: DailyHistoryPoint[];
  cheapestPrice?: number | null;
  className?: string;
}) {
  const layout = useMemo(() => {
    if (series.length === 0) return null;
    const medians = series.map((point) => point.median);
    const lows = series.map((point) => point.p10);
    const highs = series.map((point) => point.p90);
    const min = Math.min(...lows, ...medians);
    const max = Math.max(...highs, ...medians);
    const span = Math.max(1, max - min);
    const width = 320;
    const height = 36;
    const padY = 4;
    const xAt = (index: number) =>
      series.length <= 1 ? width / 2 : (index / (series.length - 1)) * width;
    const yAt = (value: number) =>
      padY + (1 - (value - min) / span) * (height - padY * 2);
    const points = series
      .map((point, index) => `${xAt(index).toFixed(1)},${yAt(point.median).toFixed(1)}`)
      .join(" ");
    const low = Math.min(...lows);
    const high = Math.max(...highs);
    const average = medians.reduce((sum, value) => sum + value, 0) / medians.length;
    return {
      width,
      height,
      points,
      low,
      average,
      high,
    };
  }, [series]);

  if (!layout) {
    return (
      <div
        data-testid="cycle-sparkline"
        className={cn("h-9 rounded-xl bg-muted/60", className)}
      />
    );
  }

  const range = Math.max(1, layout.high - layout.low);
  const cheapestPos =
    cheapestPrice != null
      ? clamp(((cheapestPrice - layout.low) / range) * 100, 4, 96)
      : null;

  return (
    <div data-testid="cycle-sparkline" className={cn("space-y-2", className)}>
      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className="h-9 w-full overflow-visible"
        aria-hidden="true"
      >
        <polyline
          points={layout.points}
          fill="none"
          className="cycle-sparkline-line"
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      <div data-testid="cycle-range-bar" className="space-y-1">
        <div className="relative h-2 rounded-full bg-gradient-to-r from-emerald-500 via-slate-400 to-amber-500">
          {cheapestPos != null ? (
            <span
              data-testid="cycle-cheapest-marker"
              className="absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
              style={{ left: `${cheapestPos}%` }}
            >
              <span className="h-3.5 w-3.5 rounded-full border-2 border-background bg-foreground shadow-sm" />
            </span>
          ) : null}
        </div>
        <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-muted-foreground">
          <span data-testid="cycle-range-low">Low {layout.low.toFixed(0)}</span>
          <span data-testid="cycle-range-avg">Avg {layout.average.toFixed(0)}</span>
          <span data-testid="cycle-range-high">High {layout.high.toFixed(0)}</span>
        </div>
        {cheapestPrice != null ? (
          <p
            data-testid="cycle-cheapest-label"
            className="text-center text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground"
          >
            Cheapest nearby · {cheapestPrice.toFixed(1)}c on this bar
          </p>
        ) : null}
      </div>
    </div>
  );
}