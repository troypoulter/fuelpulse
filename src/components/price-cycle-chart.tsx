import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { DailyHistoryPoint } from "@/lib/history";
import { cn } from "@/lib/utils";

type ChartPoint = { x: number; y: number };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function formatDay(iso: string) {
  const date = new Date(`${iso}T00:00:00Z`);
  return date.toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function monotonePath(points: ChartPoint[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const point = points[0]!;
    return `M ${point.x.toFixed(2)} ${point.y.toFixed(2)}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const deltaX = points[i + 1]!.x - points[i]!.x;
    dx.push(deltaX);
    dy.push(points[i + 1]!.y - points[i]!.y);
    slope.push(deltaX === 0 ? 0 : (points[i + 1]!.y - points[i]!.y) / deltaX);
  }

  const tangents = new Array<number>(points.length).fill(0);
  tangents[0] = slope[0] ?? 0;
  tangents[points.length - 1] = slope[slope.length - 1] ?? 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const left = slope[i - 1] ?? 0;
    const right = slope[i] ?? 0;
    tangents[i] = left * right <= 0 ? 0 : (left + right) / 2;
  }
  for (let i = 0; i < slope.length; i += 1) {
    const current = slope[i] ?? 0;
    if (current === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const a = (tangents[i] ?? 0) / current;
    const b = (tangents[i + 1] ?? 0) / current;
    const mag = a * a + b * b;
    if (mag > 9) {
      const scale = 3 / Math.sqrt(mag);
      tangents[i] = scale * a * current;
      tangents[i + 1] = scale * b * current;
    }
  }

  let path = `M ${points[0]!.x.toFixed(2)} ${points[0]!.y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const start = points[i]!;
    const end = points[i + 1]!;
    const span = dx[i] ?? 0;
    const c1x = start.x + span / 3;
    const c1y = start.y + ((tangents[i] ?? 0) * span) / 3;
    const c2x = end.x - span / 3;
    const c2y = end.y - ((tangents[i + 1] ?? 0) * span) / 3;
    path += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  }
  return path;
}

function areaPath(line: string, points: ChartPoint[], baseline: number) {
  if (!line || points.length === 0) return "";
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return `${line} L ${last.x.toFixed(2)} ${baseline.toFixed(2)} L ${first.x.toFixed(2)} ${baseline.toFixed(2)} Z`;
}

function bandPath(upper: ChartPoint[], lower: ChartPoint[]) {
  if (upper.length === 0 || lower.length === 0) return "";
  const top = monotonePath(upper);
  const bottom = [...lower].reverse();
  const back = monotonePath(bottom).replace(/^M/, "L");
  return `${top} ${back} Z`;
}

export function PriceCycleChart({
  series,
  days,
  stationPrice,
  compact = false,
  tall = false,
  fill = false,
}: {
  series: DailyHistoryPoint[];
  days: number;
  stationPrice?: number | null;
  compact?: boolean;
  tall?: boolean;
  /** Grow to fill the parent flex region (mobile trends / fitted layouts). */
  fill?: boolean;
}) {
  const reactId = useId().replace(/:/g, "");
  const wrapRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const targetRef = useRef({ x: 0, y: 0 });
  const currentRef = useRef({ x: 0, y: 0 });
  const animatePillRef = useRef<() => void>(() => undefined);
  const [size, setSize] = useState({
    width: 360,
    height: fill ? 200 : compact ? 196 : tall ? 320 : 268,
  });
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const pointerStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(
    null,
  );
  const scrubbingRef = useRef(false);
  const scrollingRef = useRef(false);
  const scrollIdleTimer = useRef<number | null>(null);

  const quietChartForScroll = useCallback(() => {
    scrollingRef.current = true;
    pointerStartRef.current = null;
    scrubbingRef.current = false;
    setScrubbing(false);
    setActiveIndex(null);
    wrapRef.current?.classList.add("is-scroll-quiet");
    if (scrollIdleTimer.current != null) window.clearTimeout(scrollIdleTimer.current);
    scrollIdleTimer.current = window.setTimeout(() => {
      scrollingRef.current = false;
      wrapRef.current?.classList.remove("is-scroll-quiet");
      scrollIdleTimer.current = null;
    }, 180);
  }, []);

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const update = () => {
      const rect = node.getBoundingClientRect();
      setSize({
        width: Math.max(280, Math.round(rect.width)),
        height: Math.max(
          fill ? 100 : compact ? 180 : tall ? 280 : 240,
          Math.round(rect.height),
        ),
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [compact, fill, tall]);

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const onWheel = () => quietChartForScroll();
    node.addEventListener("wheel", onWheel, { passive: true });
    const scrollParent =
      node.closest(".overflow-y-auto") ?? node.parentElement;
    const onScroll = () => quietChartForScroll();
    scrollParent?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      node.removeEventListener("wheel", onWheel);
      scrollParent?.removeEventListener("scroll", onScroll);
      if (scrollIdleTimer.current != null) window.clearTimeout(scrollIdleTimer.current);
    };
  }, [quietChartForScroll]);

  const layout = useMemo(() => {
    const width = size.width;
    const height = size.height;
    const padL = 38;
    const padR = 16;
    const padT = compact ? 24 : tall ? 32 : 28;
    const padB = compact ? 28 : tall ? 36 : 32;
    const lows = series.map((point) => point.p10);
    const highs = series.map((point) => point.p90);
    const medians = series.map((point) => point.median);
    const extras = stationPrice != null ? [stationPrice] : [];
    const rawMin = Math.min(...lows, ...medians, ...extras);
    const rawMax = Math.max(...highs, ...medians, ...extras);
    const pad = Math.max(1.6, (rawMax - rawMin) * 0.18);
    const min = rawMin - pad;
    const max = rawMax + pad;
    const span = Math.max(1, max - min);
    const innerW = Math.max(1, width - padL - padR);
    const innerH = Math.max(1, height - padT - padB);
    const xAt = (index: number) =>
      padL + (series.length <= 1 ? innerW / 2 : (index / (series.length - 1)) * innerW);
    const yAt = (value: number) => padT + (1 - (value - min) / span) * innerH;
    const medianPts = series.map((point, index) => ({
      x: xAt(index),
      y: yAt(point.median),
    }));
    const highPts = series.map((point, index) => ({
      x: xAt(index),
      y: yAt(point.p90),
    }));
    const lowPts = series.map((point, index) => ({
      x: xAt(index),
      y: yAt(point.p10),
    }));
    const yTicks = [0, 0.5, 1].map((part) => {
      const value = max - part * (max - min);
      return { value, y: yAt(value) };
    });
    const avg =
      medians.length === 0
        ? 0
        : medians.reduce((sum, value) => sum + value, 0) / medians.length;
    const lowIndex = lows.reduce(
      (best, value, index) => (value < (lows[best] ?? value) ? index : best),
      0,
    );
    const highIndex = highs.reduce(
      (best, value, index) => (value > (highs[best] ?? value) ? index : best),
      0,
    );
    const avgIndex = medians.reduce((best, value, index) => {
      const current = Math.abs(value - avg);
      const previous = Math.abs((medians[best] ?? value) - avg);
      return current < previous ? index : best;
    }, 0);

    return {
      width,
      height,
      padL,
      padR,
      padT,
      padB,
      min,
      max,
      xAt,
      yAt,
      medianPts,
      highPts,
      lowPts,
      yTicks,
      avg,
      lowIndex,
      highIndex,
      avgIndex,
      baseline: height - padB,
    };
  }, [compact, series, size.height, size.width, stationPrice, tall]);

  const medianLine = monotonePath(layout.medianPts);
  const fillPath = areaPath(medianLine, layout.medianPts, layout.baseline);
  const rangePath = bandPath(layout.highPts, layout.lowPts);
  const today = series[series.length - 1];
  const todayX = series.length ? layout.xAt(series.length - 1) : layout.padL;
  const active = activeIndex != null ? series[activeIndex] : null;
  const activeX = activeIndex != null ? layout.xAt(activeIndex) : todayX;
  const activeY = active ? layout.yAt(active.median) : today ? layout.yAt(today.median) : 0;

  const animatePill = useCallback(() => {
    const pill = pillRef.current;
    if (!pill) return;
    const current = currentRef.current;
    const target = targetRef.current;
    current.x += (target.x - current.x) * 0.28;
    current.y += (target.y - current.y) * 0.28;
    pill.style.transform = `translate3d(${current.x.toFixed(2)}px, ${current.y.toFixed(2)}px, 0)`;
    if (Math.abs(target.x - current.x) > 0.2 || Math.abs(target.y - current.y) > 0.2) {
      frameRef.current = window.requestAnimationFrame(() => animatePillRef.current());
    } else {
      current.x = target.x;
      current.y = target.y;
      pill.style.transform = `translate3d(${current.x.toFixed(2)}px, ${current.y.toFixed(2)}px, 0)`;
      frameRef.current = null;
    }
  }, []);

  useEffect(() => {
    animatePillRef.current = animatePill;
  }, [animatePill]);

  const movePill = useCallback(
    (x: number, y: number, immediate = false) => {
      const pill = pillRef.current;
      const width = pill?.offsetWidth ?? 148;
      const height = pill?.offsetHeight ?? 54;
      const nextX = clamp(x - width / 2, 8, layout.width - width - 8);
      const nextY = clamp(y - height - 14, 6, layout.height - height - 8);
      targetRef.current = { x: nextX, y: nextY };
      if (immediate) {
        currentRef.current = { x: nextX, y: nextY };
        if (pill) {
          pill.style.transform = `translate3d(${nextX.toFixed(2)}px, ${nextY.toFixed(2)}px, 0)`;
        }
        return;
      }
      if (frameRef.current == null) {
        frameRef.current = window.requestAnimationFrame(animatePill);
      }
    },
    [animatePill, layout.height, layout.width],
  );

  useEffect(() => {
    return () => {
      if (frameRef.current != null) window.cancelAnimationFrame(frameRef.current);
    };
  }, []);

  useEffect(() => {
    if (activeIndex == null) return;
    movePill(activeX, activeY, !scrubbing);
  }, [activeIndex, activeX, activeY, movePill, scrubbing]);

  const indexFromClientX = (clientX: number) => {
    const node = wrapRef.current;
    if (!node || series.length === 0) return 0;
    const rect = node.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * layout.width;
    if (series.length === 1) return 0;
    const inner = layout.width - layout.padL - layout.padR;
    const t = clamp((x - layout.padL) / Math.max(1, inner), 0, 1);
    return Math.round(t * (series.length - 1));
  };

  const selectIndex = (clientX: number, nextScrubbing: boolean) => {
    if (series.length === 0) return;
    const index = indexFromClientX(clientX);
    setActiveIndex(index);
    setScrubbing(nextScrubbing);
    scrubbingRef.current = nextScrubbing;
    const point = series[index];
    if (point) movePill(layout.xAt(index), layout.yAt(point.median), !nextScrubbing);
  };

  const onPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    selectIndex(event.clientX, true);
  };

  const endScrub = () => {
    pointerStartRef.current = null;
    scrubbingRef.current = false;
    setScrubbing(false);
  };

  const lowPoint = series[layout.lowIndex];
  const highPoint = series[layout.highIndex];
  const avgPoint = series[layout.avgIndex];
  const first = series[0];
  const mid = series[Math.floor((series.length - 1) / 2)];

  return (
    <div
      ref={wrapRef}
      data-testid="price-cycle-chart"
      className={cn(
        "price-cycle-chart relative w-full touch-pan-y select-none overflow-hidden rounded-2xl border border-border/80",
        fill
          ? "h-full min-h-[120px] max-md:h-[120px] max-md:max-h-[120px] max-md:shrink-0"
          : compact
            ? "h-[196px]"
            : tall
              ? "h-[min(42dvh,22rem)]"
              : "h-[268px]",
      )}
      onPointerDown={(event) => {
        pointerStartRef.current = {
          x: event.clientX,
          y: event.clientY,
          pointerId: event.pointerId,
        };
      }}
      onPointerMove={(event) => {
        if (scrollingRef.current) return;

        if (event.pointerType === "mouse" && event.buttons === 0) {
          if (series.length === 0) return;
          const index = indexFromClientX(event.clientX);
          setActiveIndex(index);
          const point = series[index];
          if (point) movePill(layout.xAt(index), layout.yAt(point.median));
          return;
        }

        const start = pointerStartRef.current;
        if (!start || start.pointerId !== event.pointerId) {
          if (scrubbingRef.current) onPointer(event);
          return;
        }

        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (!scrubbingRef.current) {
          if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
            quietChartForScroll();
            return;
          }
          if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            event.currentTarget.setPointerCapture(event.pointerId);
            onPointer(event);
          }
          return;
        }

        onPointer(event);
      }}
      onPointerUp={(event) => {
        const start = pointerStartRef.current;
        if (start && !scrubbingRef.current && !scrollingRef.current) {
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (Math.abs(dx) <= 8 && Math.abs(dy) <= 8) {
            selectIndex(event.clientX, false);
          }
        }
        endScrub();
      }}
      onPointerCancel={endScrub}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse" && !scrubbing) setActiveIndex(null);
      }}
    >
      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className="h-full w-full"
        role="img"
        aria-label={`${days}-day regional price history`}
      >
        <defs>
          <linearGradient id={`${reactId}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-fill-top)" />
            <stop offset="100%" stopColor="var(--chart-fill-bottom)" />
          </linearGradient>
          <linearGradient id={`${reactId}-band`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-band-top)" />
            <stop offset="100%" stopColor="var(--chart-band-bottom)" />
          </linearGradient>
        </defs>

        {layout.yTicks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={layout.padL}
              x2={layout.width - layout.padR}
              y1={tick.y}
              y2={tick.y}
              className="price-cycle-grid"
            />
            <text
              x={layout.padL - 6}
              y={tick.y + 3}
              textAnchor="end"
              className="price-cycle-axis"
            >
              {tick.value.toFixed(0)}
            </text>
          </g>
        ))}

        {rangePath ? <path d={rangePath} fill={`url(#${reactId}-band)`} /> : null}
        {fillPath ? <path d={fillPath} fill={`url(#${reactId}-fill)`} /> : null}
        {medianLine ? (
          <path
            d={medianLine}
            fill="none"
            className="price-cycle-line"
            strokeWidth="2.4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}

        {today ? (
          <>
            <line
              x1={todayX}
              x2={todayX}
              y1={layout.padT}
              y2={layout.baseline}
              className="price-cycle-today-glow"
            />
            <line
              x1={todayX}
              x2={todayX}
              y1={layout.padT}
              y2={layout.baseline}
              className="price-cycle-today"
            />
            <circle
              cx={todayX}
              cy={layout.yAt(today.median)}
              r="4.5"
              className="price-cycle-today-dot"
            />
            <text
              x={todayX - 6}
              y={layout.padT + 12}
              textAnchor="end"
              className="price-cycle-today-label"
            >
              Today
            </text>
          </>
        ) : null}

        {stationPrice != null ? (
          <>
            <line
              x1={layout.padL}
              x2={layout.width - layout.padR}
              y1={layout.yAt(stationPrice)}
              y2={layout.yAt(stationPrice)}
              className="price-cycle-station-glow"
            />
            <line
              x1={layout.padL}
              x2={layout.width - layout.padR}
              y1={layout.yAt(stationPrice)}
              y2={layout.yAt(stationPrice)}
              className="price-cycle-station"
            />
            <text
              x={layout.width - layout.padR}
              y={layout.yAt(stationPrice) - 6}
              textAnchor="end"
              className="price-cycle-station-label"
            >
              Station {stationPrice.toFixed(1)}
            </text>
          </>
        ) : null}

        {lowPoint ? (
          <g>
            <circle
              cx={layout.xAt(layout.lowIndex)}
              cy={layout.yAt(lowPoint.p10)}
              r="3.4"
              className="price-cycle-low"
            />
            <text
              x={layout.xAt(layout.lowIndex)}
              y={Math.min(layout.baseline - 4, layout.yAt(lowPoint.p10) + 14)}
              textAnchor="middle"
              className="price-cycle-marker-label"
            >
              Low
            </text>
          </g>
        ) : null}
        {avgPoint &&
        Math.abs(layout.avgIndex - (series.length - 1)) > 1 &&
        Math.abs(layout.avgIndex - layout.highIndex) > 1 &&
        Math.abs(layout.avgIndex - layout.lowIndex) > 1 ? (
          <g>
            <circle
              cx={layout.xAt(layout.avgIndex)}
              cy={layout.yAt(avgPoint.median)}
              r="3.2"
              className="price-cycle-avg"
            />
            <text
              x={layout.xAt(layout.avgIndex)}
              y={layout.yAt(avgPoint.median) - 8}
              textAnchor="middle"
              className="price-cycle-marker-label"
            >
              Avg
            </text>
          </g>
        ) : null}
        {highPoint ? (
          <g>
            <circle
              cx={layout.xAt(layout.highIndex)}
              cy={layout.yAt(highPoint.p90)}
              r="3.4"
              className="price-cycle-high"
            />
            <text
              x={
                layout.highIndex > series.length - 4
                  ? layout.xAt(layout.highIndex) - 8
                  : layout.xAt(layout.highIndex)
              }
              y={Math.max(layout.padT + 10, layout.yAt(highPoint.p90) - 8)}
              textAnchor={layout.highIndex > series.length - 4 ? "end" : "middle"}
              className="price-cycle-marker-label"
            >
              High
            </text>
          </g>
        ) : null}

        {first ? (
          <text x={layout.padL} y={layout.height - 8} className="price-cycle-axis">
            {formatDay(first.date)}
          </text>
        ) : null}
        {mid && series.length > 4 ? (
          <text
            x={layout.xAt(Math.floor((series.length - 1) / 2))}
            y={layout.height - 8}
            textAnchor="middle"
            className="price-cycle-axis"
          >
            {formatDay(mid.date)}
          </text>
        ) : null}
        {today ? (
          <text
            x={layout.width - layout.padR}
            y={layout.height - 8}
            textAnchor="end"
            className="price-cycle-axis"
          >
            {formatDay(today.date)}
          </text>
        ) : null}

        {active && activeIndex != null ? (
          <>
            <line
              x1={activeX}
              x2={activeX}
              y1={layout.padT}
              y2={layout.baseline}
              className="price-cycle-crosshair"
            />
            <circle
              cx={activeX}
              cy={activeY}
              r="11"
              className="price-cycle-active-glow"
            />
            <circle cx={activeX} cy={activeY} r="5.2" className="price-cycle-active-dot" />
          </>
        ) : null}
      </svg>

      <div
        ref={pillRef}
        data-testid="chart-scrub-readout"
        className={cn(
          "price-cycle-readout pointer-events-none absolute left-0 top-0 min-w-[9.5rem] rounded-xl border px-2.5 py-1.5 shadow-sm",
          active ? "opacity-100" : "opacity-0",
        )}
      >
        {active ? (
          <>
            <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              {formatDay(active.date)}
            </p>
            <p className="font-mono text-sm font-semibold tabular-nums">
              {active.median.toFixed(1)}c
            </p>
            <p className="font-mono text-[10px] tabular-nums text-muted-foreground">
              L {active.p10.toFixed(1)} · H {active.p90.toFixed(1)}
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}
