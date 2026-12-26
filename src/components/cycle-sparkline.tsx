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
    const extras = cheapestPrice != null ? [cheapestPrice] : [];
    const min = Math.min(...lows, ...medians, ...extras);
    const max = Math.max(...highs, ...medians, ...extras);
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
    const today = series[series.length - 1]!;
    const low = Math.min(...lows);
    const high = Math.max(...highs);
    const average = medians.reduce((sum, value) => sum + value, 0) / medians.length;
    return {
      width,
      height,
      points,
      todayX: xAt(series.length - 1),
      todayY: yAt(today.median),
      cheapestY: cheapestPrice != null ? yAt(cheapestPrice) : null,
      low,
      average,
      high,
      now: today.median,
    };
  }, [cheapestPrice, series]);

  if (!layout) {
    return (
      <div
        data-testid="cycle-sparkline"
        className={cn("h-9 rounded-xl bg-muted/60", className)}
      />
    );
  }

  const range = Math.max(1, layout.high - layout.low);
  const nowPos = clamp(((layout.now - layout.low) / range) * 100, 0, 100);
  const cheapPos =
    cheapestPrice != null
      ? clamp(((cheapestPrice - layout.low) / range) * 100, 0, 100)
      : null;

  return (
    <div data-testid="cycle-sparkline" className={cn("space-y-1.5", className)}>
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
        {layout.cheapestY != null ? (
          <circle
            cx={layout.todayX}
            cy={layout.cheapestY}
            r="3.1"
            className="cycle-sparkline-cheap"
          />
        ) : null}
        <circle
          cx={layout.todayX}
          cy={layout.todayY}
          r="7"
          className="cycle-sparkline-now-glow"
        />
        <circle
          cx={layout.todayX}
          cy={layout.todayY}
          r="3.6"
          className="cycle-sparkline-now"
        />
      </svg>
      <div className="relative h-1.5 rounded-full bg-gradient-to-r from-emerald-500 via-slate-400 to-amber-500">
        {cheapPos != null ? (
          <span
            className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-background bg-emerald-400"
            style={{ left: `${cheapPos}%` }}
          />
        ) : null}
        <span
          className="cycle-now-marker absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground shadow-[0_0_0_4px_rgba(16,185,129,0.28)]"
          style={{ left: `${nowPos}%` }}
        />
      </div>
      <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-muted-foreground">
        <span>Low {layout.low.toFixed(0)}</span>
        <span>Avg {layout.average.toFixed(0)}</span>
        <span>High {layout.high.toFixed(0)}</span>
      </div>
    </div>
  );
}
