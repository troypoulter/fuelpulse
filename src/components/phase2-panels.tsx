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
import { cn } from "@/lib/utils";
import { PriceCycleChart } from "./price-cycle-chart";
import { PriceVerdictBadge } from "./price-verdict";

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

const MOBILE_FUEL_PILLS = ["E10", "U91", "P95", "P98", "DL", "PDL", "LPG"] as const;

export function PriceCycleSheet({
  lat,
  lng,
  fuelType,
  regionKey,
  stationPrice,
  onRegionChange,
  onClose,
  onFuelTypeChange,
  viewportFit = false,
}: {
  lat: number;
  lng: number;
  fuelType: string;
  regionKey: string;
  stationPrice?: number | null;
  onRegionChange: (region: string) => void;
  onClose: () => void;
  onFuelTypeChange?: (fuelType: string) => void;
  /** Full-screen phone layout: no inner scroll, chart fills remaining height. */
  viewportFit?: boolean;
}) {
  const [days, setDays] = useState<30 | 90>(DEFAULT_HISTORY_DAYS);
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

  const regionSelect = (
    <select
      data-testid="cycle-region-select"
      className={cn(
        "cycle-region-select min-w-0 flex-1 appearance-none rounded-lg border border-border bg-background text-foreground",
        viewportFit
          ? "h-9 truncate px-2 text-xs"
          : "h-11 w-full rounded-xl px-3 text-sm",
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

  const dayPills = (
    <div className="flex shrink-0 gap-1">
      {[30, 90].map((value) => (
        <button
          key={value}
          type="button"
          data-testid={`trends-days-${value}`}
          className={cn(
            "rounded-full border font-mono text-xs tabular-nums",
            viewportFit ? "px-2 py-0.5" : "px-2.5 py-1",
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
  );

  const compactStats = payload?.stats ? (
    <div
      data-testid="history-stats"
      className={cn(
        "rounded-xl border border-border bg-muted/30",
        viewportFit ? "px-2 py-1.5 text-[10px]" : "mt-2 grid grid-cols-3 gap-2 px-2 py-2 text-center",
      )}
    >
      {viewportFit ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {payload.verdict ? (
            <div className="flex min-w-0 items-center gap-1.5">
              <PriceVerdictBadge verdict={payload.verdict} compact />
              <span
                data-testid="cycle-verdict"
                className="truncate text-muted-foreground"
              >
                {payload.verdict.fillHint || payload.cycle.label}
              </span>
            </div>
          ) : payload.cycle.label ? (
            <span data-testid="cycle-verdict" className="text-muted-foreground">
              {payload.cycle.label}
            </span>
          ) : null}
          <span className="font-mono tabular-nums">
            Low {payload.stats.low.toFixed(1)}c
          </span>
          <span className="font-mono tabular-nums">
            Avg {payload.stats.average.toFixed(1)}c
          </span>
          <span className="font-mono tabular-nums">
            High {payload.stats.high.toFixed(1)}c
          </span>
        </div>
      ) : (
        <>
          <div>
            <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              Low
            </p>
            <p className="font-mono text-sm tabular-nums">
              {payload.stats.low.toFixed(1)}c
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              Average
            </p>
            <p className="font-mono text-sm tabular-nums">
              {payload.stats.average.toFixed(1)}c
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              High
            </p>
            <p className="font-mono text-sm tabular-nums">
              {payload.stats.high.toFixed(1)}c
            </p>
          </div>
        </>
      )}
    </div>
  ) : null;

  return (
    <div
      data-testid="trends-panel"
      className={cn(
        "flex min-h-0 flex-1 flex-col",
        viewportFit && "overflow-hidden",
      )}
    >
      <div
        className={cn(
          "z-10 shrink-0 border-b border-border bg-background",
          viewportFit
            ? "space-y-1.5 px-3 pb-2 pt-[max(0.35rem,env(safe-area-inset-top))]"
            : "sticky top-0 bg-card px-4 pb-3",
        )}
      >
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <p
              id={viewportFit ? "fuel-map-sheet-title" : undefined}
              className={cn("font-medium", viewportFit ? "text-sm" : "text-sm")}
            >
              {viewportFit ? "Trends" : "Price cycle"}
            </p>
            {!viewportFit ? (
              <p className="text-xs text-muted-foreground">
                {payload?.regionLabel ?? selectedRegion?.label ?? "Local history"}
              </p>
            ) : null}
          </div>
          {!viewportFit ? (
            <button
              type="button"
              className="inline-flex h-11 items-center px-2 text-xs text-muted-foreground"
              onClick={onClose}
            >
              Close
            </button>
          ) : null}
          {viewportFit ? dayPills : null}
        </div>
        <div className={cn("flex items-center gap-2", !viewportFit && "mb-3")}>
          {viewportFit ? (
            <>
              <span className="sr-only">Area</span>
              {regionSelect}
            </>
          ) : (
            <label className="mb-3 block flex-1">
              <span className="mb-1 block text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                Area
              </span>
              {regionSelect}
            </label>
          )}
          {!viewportFit ? dayPills : null}
        </div>
        {viewportFit && onFuelTypeChange ? (
          <div className="fuel-chip-row flex gap-1 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none]">
            {MOBILE_FUEL_PILLS.map((code) => (
              <button
                key={code}
                type="button"
                className={cn(
                  "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[11px] tabular-nums",
                  fuelType === code
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card",
                )}
                onClick={() => onFuelTypeChange(code)}
              >
                {code}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          viewportFit
            ? "gap-2 overflow-hidden px-3 pb-2 pt-2"
            : "overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 touch-pan-y",
        )}
      >
        {loading ? (
          <p data-testid="cycle-loading" className="text-xs text-muted-foreground">
            Loading history…
          </p>
        ) : null}
        {empty ? (
          <p data-testid="cycle-empty" className="text-sm text-muted-foreground">
            {payload?.cycle.label ??
              `No price history yet for ${selectedRegion?.label ?? "this area"}`}
          </p>
        ) : null}
        {!viewportFit && payload?.verdict ? (
          <div className="mb-2 flex min-w-0 items-center gap-2">
            <PriceVerdictBadge verdict={payload.verdict} />
            <p
              data-testid="cycle-verdict"
              className="min-w-0 truncate text-xs text-muted-foreground"
            >
              {payload.verdict.fillHint || payload.cycle.label}
            </p>
          </div>
        ) : !viewportFit && payload?.cycle.label ? (
          <p data-testid="cycle-verdict" className="mb-2 text-xs text-muted-foreground">
            {payload.cycle.label}
          </p>
        ) : null}
        {compactStats}
        {payload?.series.length ? (
          <div
            key={chartKey}
            className={cn(
              "price-cycle-swap min-h-0",
              viewportFit && "flex flex-1 flex-col",
            )}
          >
            <PriceCycleChart
              series={payload.series}
              days={days}
              stationPrice={stationPrice}
              compact={viewportFit}
              fill={viewportFit}
            />
          </div>
        ) : null}
        {!viewportFit && payload?.verdict?.detail ? (
          <p className="mt-3 text-sm text-muted-foreground">{payload.verdict.detail}</p>
        ) : !viewportFit && payload?.cycle.detail ? (
          <p className="mt-3 text-sm text-muted-foreground">{payload.cycle.detail}</p>
        ) : null}
        {error ? (
          <div className="flex flex-col items-start gap-2">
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
}: {
  lat: number;
  lng: number;
  fuelType: string;
  regionKey: string;
  stationPrice: number;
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
      className="mt-2 max-md:mt-1.5 md:mt-3"
    >
      <div className="mb-1 flex items-center justify-between gap-2 max-md:mb-0.5">
        <p className="text-sm font-medium max-md:text-xs">Price history</p>
        <div className="flex shrink-0 gap-1">
          {[30, 90].map((value) => (
            <button
              key={value}
              type="button"
              data-testid={`station-history-days-${value}`}
              className={cn(
                "rounded-full border font-mono text-xs tabular-nums max-md:px-2 max-md:py-0.5",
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
          className="price-cycle-swap max-md:[&_.price-cycle-chart]:h-[132px] overscroll-contain"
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
            fill={false}
          />
        </div>
      ) : null}
      {payload?.stats ? (
        <p
          data-testid="station-history-stats"
          className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[10px] tabular-nums text-muted-foreground max-md:hidden"
        >
          <span>Low {payload.stats.low.toFixed(1)}c</span>
          <span>Avg {payload.stats.average.toFixed(1)}c</span>
          <span>High {payload.stats.high.toFixed(1)}c</span>
        </p>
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
