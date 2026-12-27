import { useEffect, useState } from "react";
import { Filter, TrendingUp } from "lucide-react";
import { DISCOUNT_PRESETS, type DiscountPresetId, type DiscountSettings } from "@/lib/discounts";
import { MAJOR_FILTER_BRANDS, type StationFilterState } from "@/lib/station-filters";
import type { BrandId } from "@/lib/brands";
import type { DailyHistoryPoint } from "@/lib/history";
import type { PriceVerdict } from "@/lib/verdict";
import {
  closestHistoryRegion,
  historyRegionOptions,
  regionByKey,
  type PriceRegion,
} from "@/lib/regions";
import { DEFAULT_HISTORY_DAYS } from "@/lib/verdict";
import { ShareLinkButton } from "@/src/components/share-link-button";
import {
  cheapestHistoryDay,
  formatHistoryDay,
  formatWeeklyDelta,
  weeklyAverageDelta,
} from "@/lib/trends-display";
import { cn } from "@/lib/utils";
import { PriceCycleChart } from "./price-cycle-chart";
import { PriceVerdictBadge } from "./price-verdict";

const TRENDS_FUEL_PILLS = ["E10", "U91", "P95", "P98", "DL", "PDL", "LPG"] as const;

export function ToolChip({
  active,
  label,
  testId,
  onClick,
  icon,
}: {
  active?: boolean;
  label: string;
  testId: string;
  onClick: () => void;
  icon?: "filter" | "trends";
}) {
  const Icon = icon === "trends" ? TrendingUp : Filter;
  return (
    <button
      type="button"
      data-testid={testId}
      className={cn(
        "inline-flex h-11 shrink-0 items-center rounded-full border px-3 text-xs font-medium",
        active
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-card/95 text-foreground",
      )}
      onClick={onClick}
    >
      <Icon className="mr-1 h-3.5 w-3.5" />
      {label}
    </button>
  );
}

export function FilterPanel({
  filters,
  discounts,
  onFiltersChange,
  onDiscountsChange,
  onClose,
}: {
  filters: StationFilterState;
  discounts: DiscountSettings;
  onFiltersChange: (next: StationFilterState) => void;
  onDiscountsChange: (next: DiscountSettings) => void;
  onClose: () => void;
}) {
  const toggleBrand = (id: BrandId) => {
    const brands = filters.brands.includes(id)
      ? filters.brands.filter((brand) => brand !== id)
      : [...filters.brands, id];
    onFiltersChange({ ...filters, brands });
  };

  const togglePreset = (id: DiscountPresetId) => {
    const presets = discounts.presets.includes(id)
      ? discounts.presets.filter((preset) => preset !== id)
      : [...discounts.presets, id];
    onDiscountsChange({ ...discounts, enabled: true, presets });
  };

  return (
    <div
      data-testid="filter-panel"
      className="max-h-[min(52dvh,28rem)] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-3 shadow-none"
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium">Filters</p>
        <button
          type="button"
          className="inline-flex h-11 items-center px-2 text-xs text-muted-foreground"
          onClick={onClose}
        >
          Done
        </button>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {MAJOR_FILTER_BRANDS.map((brand) => (
          <button
            key={brand.id}
            type="button"
            data-testid={`filter-brand-${brand.id}`}
            className={cn(
              "rounded-full border px-2.5 py-1 text-xs",
              filters.brands.includes(brand.id)
                ? "border-foreground bg-foreground text-background"
                : "border-border",
            )}
            onClick={() => toggleBrand(brand.id)}
          >
            {brand.label}
          </button>
        ))}
      </div>
      <div className="mb-3 flex gap-2">
        <button
          type="button"
          data-testid="filter-open-now"
          className={cn(
            "flex-1 rounded-full border px-3 py-1.5 text-xs font-medium",
            filters.openNow ? "border-foreground bg-foreground text-background" : "border-border",
          )}
          onClick={() => onFiltersChange({ ...filters, openNow: !filters.openNow })}
        >
          Open now
        </button>
        <button
          type="button"
          data-testid="filter-24h"
          className={cn(
            "flex-1 rounded-full border px-3 py-1.5 text-xs font-medium",
            filters.only24h ? "border-foreground bg-foreground text-background" : "border-border",
          )}
          onClick={() => onFiltersChange({ ...filters, only24h: !filters.only24h })}
        >
          24h
        </button>
      </div>
      <div data-testid="discount-panel" className="border-t border-border pt-3">
        <label className="mb-2 flex items-center justify-between text-sm">
          <span>True Price discounts</span>
          <input
            data-testid="discount-enabled"
            type="checkbox"
            checked={discounts.enabled}
            onChange={(event) =>
              onDiscountsChange({ ...discounts, enabled: event.target.checked })
            }
          />
        </label>
        <div className="space-y-1.5">
          {DISCOUNT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`discount-preset-${preset.id}`}
              className={cn(
                "w-full rounded-xl border px-3 py-2 text-left",
                discounts.presets.includes(preset.id) ? "border-foreground" : "border-border",
              )}
              onClick={() => togglePreset(preset.id)}
            >
              <p className="text-sm font-medium">{preset.label}</p>
              <p className="text-xs text-muted-foreground">{preset.detail}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

type TrendsResponse = {
  series: DailyHistoryPoint[];
  stats: { low: number; average: number; high: number } | null;
  verdict: PriceVerdict | null;
  cycle: { label: string; detail: string };
  region: string;
  regionLabel: string;
};

export function PriceCycleSheet({
  lat,
  lng,
  fuelType,
  regionKey,
  stationPrice,
  onRegionChange,
  onFuelTypeChange,
  onDaysChange,
  initialDays = DEFAULT_HISTORY_DAYS,
  onClose,
  layout = "sheet",
}: {
  lat: number;
  lng: number;
  fuelType: string;
  regionKey: string;
  stationPrice?: number | null;
  onRegionChange: (region: string) => void;
  onFuelTypeChange?: (fuelType: string) => void;
  onDaysChange?: (days: 30 | 90) => void;
  initialDays?: 30 | 90;
  onClose: () => void;
  layout?: "sheet" | "page";
}) {
  const [days, setDays] = useState<30 | 90>(initialDays);
  const [payload, setPayload] = useState<TrendsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chartKey, setChartKey] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [availableRegions, setAvailableRegions] = useState<PriceRegion[] | null>(
    null,
  );
  const selectedRegion = regionByKey(regionKey);
  const regionOptions = historyRegionOptions(
    availableRegions?.map((region) => region.key),
  );
  const loading = !payload && !error;
  const empty = Boolean(payload && payload.series.length === 0);
  const cheapestDay = payload?.series ? cheapestHistoryDay(payload.series) : null;
  const weekDelta = payload?.series ? weeklyAverageDelta(payload.series) : null;
  const todayAvg = payload?.series.at(-1)?.median ?? payload?.stats?.average ?? null;
  const pageLayout = layout === "page";

  useEffect(() => {
    setDays(initialDays);
  }, [initialDays]);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/trends?fuelType=${encodeURIComponent(fuelType)}&regions=1`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { regions?: Array<{ key: string }> } | null) => {
        if (cancelled || !body?.regions) return;
        const next = historyRegionOptions(body.regions.map((region) => region.key));
        setAvailableRegions(next);
        if (next.length === 0) return;
        if (next.some((region) => region.key === regionKey)) return;
        const fallback = closestHistoryRegion(
          lat,
          lng,
          next.map((region) => region.key),
        );
        if (fallback) onRegionChange(fallback.key);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [fuelType, lat, lng, onRegionChange, regionKey]);

  useEffect(() => {
    let cancelled = false;
    setPayload(null);
    setError(null);
    const params = new URLSearchParams({
      fuelType,
      days: String(days),
      region: regionKey,
      lat: String(lat),
      lng: String(lng),
    });
    if (stationPrice != null) params.set("price", String(stationPrice));
    void fetch(`/api/trends?${params.toString()}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Trends unavailable");
        return response.json() as Promise<TrendsResponse>;
      })
      .then((next) => {
        if (!cancelled) {
          setPayload(next);
          setChartKey((current) => current + 1);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Could not load price history.");
      });
    return () => {
      cancelled = true;
    };
  }, [days, fuelType, lat, lng, regionKey, reloadKey, stationPrice]);

  const dayPills = (
    <div className="flex shrink-0 gap-1">
      {[30, 90].map((value) => (
        <button
          key={value}
          type="button"
          data-testid={`trends-days-${value}`}
          className={cn(
            "rounded-full border px-2 py-0.5 font-mono text-xs tabular-nums",
            days === value ? "border-foreground bg-foreground text-background" : "border-border",
            !pageLayout && "px-2.5 py-1",
          )}
          onClick={() => {
            const next = value as 30 | 90;
            setDays(next);
            onDaysChange?.(next);
          }}
        >
          {value}d
        </button>
      ))}
    </div>
  );

  const regionSelect = (
    <select
      data-testid="cycle-region-select"
      className={cn(
        "cycle-region-select appearance-none rounded-xl border border-border bg-background text-sm text-foreground",
        pageLayout ? "h-9 min-w-0 flex-1 px-2.5" : "h-11 w-full px-3",
      )}
      value={regionKey}
      onChange={(event) => onRegionChange(event.target.value)}
    >
      {(regionOptions.length > 0
        ? regionOptions
        : selectedRegion
          ? [selectedRegion]
          : []
      ).map((region) => (
        <option key={region.key} value={region.key}>
          {region.label}
        </option>
      ))}
    </select>
  );

  return (
    <div data-testid="trends-panel" className="flex min-h-0 flex-1 flex-col">
      <div
        className={cn(
          "sticky top-0 z-10 shrink-0 border-b border-border bg-card",
          pageLayout
            ? "space-y-1.5 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]"
            : "px-4 pb-3",
        )}
      >
        {pageLayout ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <p className="text-base font-medium leading-tight">Trends</p>
              <div className="flex items-center gap-2">
                {dayPills}
                <ShareLinkButton testId="trends-share-link" className="h-8 px-2 text-xs" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                Area
              </span>
              {regionSelect}
            </div>
            <div className="flex gap-1 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {TRENDS_FUEL_PILLS.map((code) => (
                <button
                  key={code}
                  type="button"
                  className={cn(
                    "inline-flex h-8 shrink-0 items-center rounded-full border px-2.5 font-mono text-[11px] tabular-nums",
                    fuelType === code
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-background text-foreground",
                  )}
                  onClick={() => onFuelTypeChange?.(code)}
                >
                  {code}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Price cycle</p>
                <p className="text-xs text-muted-foreground">
                  {payload?.regionLabel ?? selectedRegion?.label ?? "Local history"}
                </p>
              </div>
              <button
                type="button"
                className="inline-flex h-11 items-center px-2 text-xs text-muted-foreground"
                onClick={onClose}
              >
                Close
              </button>
            </div>
            <label className="mb-3 block">
              <span className="mb-1 block text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                Area
              </span>
              {regionSelect}
            </label>
            {dayPills}
          </>
        )}
      </div>
      <div
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y",
          pageLayout
            ? "flex min-h-0 flex-col gap-1.5 overflow-y-auto overscroll-contain px-3 pb-2 pt-1.5"
            : "px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3",
        )}
      >
        {loading ? (
          <p data-testid="cycle-loading" className="mb-2 text-xs text-muted-foreground">
            Loading history…
          </p>
        ) : null}
        {empty ? (
          <p data-testid="cycle-empty" className="mb-2 text-sm text-muted-foreground">
            {payload?.cycle.label ??
              `No price history yet for ${selectedRegion?.label ?? "this area"}`}
          </p>
        ) : null}
        {pageLayout ? (
          <div
            data-testid="history-stats"
            className="shrink-0 space-y-1 rounded-xl border border-border bg-background px-2 py-1.5"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              {payload?.verdict ? (
                <>
                  <PriceVerdictBadge verdict={payload.verdict} compact />
                  <p
                    data-testid="cycle-verdict"
                    className="min-w-0 truncate text-[11px] text-muted-foreground"
                  >
                    {payload.verdict.fillHint || payload.cycle.label}
                  </p>
                </>
              ) : payload?.cycle.label ? (
                <p data-testid="cycle-verdict" className="truncate text-[11px] text-muted-foreground">
                  {payload.cycle.label}
                </p>
              ) : null}
            </div>
            <div className="grid grid-cols-3 gap-2 text-[10px]">
              <div className="min-w-0">
                <p className="text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                  Today
                </p>
                <p className="font-mono text-sm font-semibold tabular-nums leading-tight">
                  {todayAvg != null ? `${todayAvg.toFixed(1)}c` : "—"}
                </p>
                <p className="truncate text-muted-foreground">
                  {weekDelta == null ? "…" : formatWeeklyDelta(weekDelta)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                  Cheapest
                </p>
                {cheapestDay ? (
                  <>
                    <p className="font-mono text-sm font-semibold tabular-nums leading-tight">
                      {cheapestDay.median.toFixed(1)}c
                    </p>
                    <p className="truncate text-muted-foreground">
                      {formatHistoryDay(cheapestDay.date)}
                    </p>
                  </>
                ) : (
                  <p className="text-muted-foreground">…</p>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                  Range
                </p>
                {payload?.stats ? (
                  <>
                    <p className="font-mono text-sm font-semibold tabular-nums leading-tight">
                      {payload.stats.low.toFixed(1)}–{payload.stats.high.toFixed(1)}c
                    </p>
                    <p className="truncate font-mono text-muted-foreground tabular-nums">
                      Δ{(payload.stats.high - payload.stats.low).toFixed(1)}c
                    </p>
                  </>
                ) : empty ? (
                  <p className="text-muted-foreground">Building history</p>
                ) : (
                  <p className="text-muted-foreground">…</p>
                )}
              </div>
            </div>
          </div>
        ) : payload?.verdict ? (
          <div className="mb-2 flex min-w-0 items-center gap-2">
            <PriceVerdictBadge verdict={payload.verdict} />
            <p
              data-testid="cycle-verdict"
              className="min-w-0 truncate text-xs text-muted-foreground"
            >
              {payload.verdict.fillHint || payload.cycle.label}
            </p>
          </div>
        ) : payload?.cycle.label ? (
          <p data-testid="cycle-verdict" className="mb-2 text-xs text-muted-foreground">
            {payload.cycle.label}
          </p>
        ) : null}
        {payload?.series.length ? (
          <div
            key={chartKey}
            className={cn(
              "price-cycle-swap",
              pageLayout && "flex min-h-0 flex-1 flex-col",
            )}
          >
            <PriceCycleChart
              series={payload.series}
              days={days}
              stationPrice={stationPrice}
              fill={pageLayout}
              compact={!pageLayout}
            />
          </div>
        ) : null}
        {payload?.stats && !pageLayout ? (
          <div
            data-testid="history-stats"
            className="mt-2 grid grid-cols-3 gap-2 text-center"
          >
            <div className="rounded-xl border border-border px-2 py-2">
              <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Low</p>
              <p className="font-mono text-sm tabular-nums">{payload.stats.low.toFixed(1)}c</p>
            </div>
            <div className="rounded-xl border border-border px-2 py-2">
              <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Average</p>
              <p className="font-mono text-sm tabular-nums">{payload.stats.average.toFixed(1)}c</p>
            </div>
            <div className="rounded-xl border border-border px-2 py-2">
              <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">High</p>
              <p className="font-mono text-sm tabular-nums">{payload.stats.high.toFixed(1)}c</p>
            </div>
          </div>
        ) : null}
        {payload?.verdict?.detail || payload?.cycle.detail ? (
          <p className={cn("text-sm text-muted-foreground", pageLayout ? "hidden" : "mt-3")}>
            {payload.verdict?.detail || payload.cycle.detail}
          </p>
        ) : null}
        {error ? (
          <div className="mt-2 flex flex-col items-start gap-2">
            <p className="text-sm text-muted-foreground">{error}</p>
            <button
              type="button"
              data-testid="cycle-retry"
              className="inline-flex h-11 items-center rounded-full border border-border px-4 text-sm font-medium"
              onClick={() => setReloadKey((current) => current + 1)}
            >
              Retry
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function StationPriceHistory({
  lat,
  lng,
  fuelType,
  regionKey,
  stationPrice,
  chartFill = false,
}: {
  lat: number;
  lng: number;
  fuelType: string;
  regionKey: string;
  stationPrice: number;
  /** Let the chart grow in a flex column (mobile station sheet). */
  chartFill?: boolean;
}) {
  const [days, setDays] = useState<30 | 90>(DEFAULT_HISTORY_DAYS);
  const [payload, setPayload] = useState<TrendsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chartKey, setChartKey] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const loading = !payload && !error;

  useEffect(() => {
    let cancelled = false;
    setPayload(null);
    setError(null);
    const params = new URLSearchParams({
      fuelType,
      days: String(days),
      region: regionKey,
      lat: String(lat),
      lng: String(lng),
      price: String(stationPrice),
    });
    void fetch(`/api/trends?${params.toString()}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Trends unavailable");
        return response.json() as Promise<TrendsResponse>;
      })
      .then((next) => {
        if (!cancelled) {
          setPayload(next);
          setChartKey((current) => current + 1);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Could not load price history.");
      });
    return () => {
      cancelled = true;
    };
  }, [days, fuelType, lat, lng, regionKey, reloadKey, stationPrice]);

  return (
    <div
      data-testid="station-price-history"
      className={cn(
        "mt-3 max-md:mt-1.5",
        chartFill && "flex min-h-0 flex-1 flex-col max-md:min-h-0",
      )}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 max-md:mb-1">
        <div className="min-w-0">
          <p className="text-sm font-medium max-md:text-[13px]">Price history</p>
          <p className="truncate text-xs text-muted-foreground max-md:hidden">
            {payload?.regionLabel ?? "Local area"}
          </p>
        </div>
        <div className="flex shrink-0 gap-1.5">
          {[30, 90].map((value) => (
            <button
              key={value}
              type="button"
              data-testid={`station-history-days-${value}`}
              className={cn(
                "rounded-full border px-2.5 py-1 font-mono text-xs tabular-nums",
                days === value
                  ? "border-foreground bg-foreground text-background"
                  : "border-border",
              )}
              onClick={() => setDays(value as 30 | 90)}
            >
              {value}d
            </button>
          ))}
        </div>
      </div>
      {loading ? (
        <p className="mb-2 text-xs text-muted-foreground">Loading history…</p>
      ) : null}
      {payload?.series.length ? (
        <div
          key={chartKey}
          className={cn(
            "price-cycle-swap overscroll-contain",
            chartFill &&
              "flex min-h-[120px] min-h-0 flex-1 flex-col max-md:h-[120px] max-md:max-h-[min(36dvh,10rem)] max-md:flex-none",
          )}
          onTouchMove={(event) => {
            if (event.target instanceof Element && event.target.closest(".price-cycle-chart")) {
              event.stopPropagation();
            }
          }}
        >
          <PriceCycleChart
            series={payload.series}
            days={days}
            stationPrice={stationPrice}
            compact
            fill={chartFill}
          />
        </div>
      ) : null}
      {payload?.stats ? (
        <div
          data-testid="station-history-stats"
          className="mt-1.5 grid grid-cols-3 gap-1.5 text-center max-md:mt-1 max-md:gap-1"
        >
          <div className="rounded-lg border border-border px-1.5 py-1 max-md:rounded-md max-md:py-0.5">
            <p className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground max-md:text-[8px]">
              Low
            </p>
            <p className="font-mono text-sm tabular-nums max-md:text-xs">
              {payload.stats.low.toFixed(1)}c
            </p>
          </div>
          <div className="rounded-lg border border-border px-1.5 py-1 max-md:rounded-md max-md:py-0.5">
            <p className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground max-md:text-[8px]">
              Avg
            </p>
            <p className="font-mono text-sm tabular-nums max-md:text-xs">
              {payload.stats.average.toFixed(1)}c
            </p>
          </div>
          <div className="rounded-lg border border-border px-1.5 py-1 max-md:rounded-md max-md:py-0.5">
            <p className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground max-md:text-[8px]">
              High
            </p>
            <p className="font-mono text-sm tabular-nums max-md:text-xs">
              {payload.stats.high.toFixed(1)}c
            </p>
          </div>
        </div>
      ) : null}
      {error ? (
        <div className="mt-2 flex flex-col items-start gap-2">
          <p className="text-sm text-muted-foreground">{error}</p>
          <button
            type="button"
            data-testid="station-history-retry"
            className="inline-flex h-11 items-center rounded-full border border-border px-4 text-sm font-medium"
            onClick={() => setReloadKey((current) => current + 1)}
          >
            Retry
          </button>
        </div>
      ) : null}
    </div>
  );
}
