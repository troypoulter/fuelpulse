import { useEffect, useMemo, useState } from "react";
import { Filter, TrendingUp } from "lucide-react";
import {
  FilterPickerOption,
  FilterPickerPill,
} from "@/src/components/filter-picker-pill";
import { DISCOUNT_PRESETS, type DiscountPresetId, type DiscountSettings } from "@/lib/discounts";
import { MAJOR_FILTER_BRANDS, type StationFilterState } from "@/lib/station-filters";
import type { BrandId } from "@/lib/brands";
import type { DailyHistoryPoint } from "@/lib/history";
import type { PriceVerdict } from "@/lib/verdict";
import {
  classifyRegion,
  historyRegionOptions,
  regionByKey,
  type PriceRegion,
} from "@/lib/regions";
import { MIN_REPRESENTATIVE_HISTORY_DAYS } from "@/lib/history-quality";
import { DEFAULT_HISTORY_DAYS } from "@/lib/verdict";
import {
  formatTrendsTankSummary,
  formatWeeklyDelta,
  weeklyAverageDelta,
} from "@/lib/trends-display";
import { formatDistance, formatPrice } from "@/lib/format";
import { brandLabel, formatStationAddress, formatStationName } from "@/lib/brands";
import { cn } from "@/lib/utils";
import { PriceCycleChart } from "./price-cycle-chart";
import { PriceVerdictBadge } from "./price-verdict";
import { BrandLogo } from "./brand-logo";
import { FuelFreshnessBadge } from "./fuel-freshness-badge";
import { ShareLinkButton } from "@/src/components/share-link-button";
import { stationFuelFreshness } from "@/lib/home-display";
import type { StationWithPricesAndDistance } from "@/lib/db/schema";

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
  state: string;
  region: string;
  regionLabel: string;
};

export type TrendsCheapestStation = StationWithPricesAndDistance & {
  shownPrice: number;
};

export function PriceCycleSheet({
  lat,
  lng,
  fuelType,
  regionKey,
  tankSize = 50,
  cheapestStations = [],
  onSelectStation,
  onRegionChange,
  onFuelTypeChange,
  onDaysChange,
  initialDays = DEFAULT_HISTORY_DAYS,
  areaPinned = false,
  onClose,
  layout = "sheet",
}: {
  lat: number;
  lng: number;
  fuelType: string;
  regionKey: string;
  tankSize?: number;
  cheapestStations?: TrendsCheapestStation[];
  onSelectStation?: (stationId: number) => void;
  onRegionChange: (region: string) => void;
  onFuelTypeChange?: (fuelType: string) => void;
  onDaysChange?: (days: 30 | 90) => void;
  initialDays?: 30 | 90;
  areaPinned?: boolean;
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
  const [openTrendsPill, setOpenTrendsPill] = useState<string | null>(null);
  const selectedRegion = regionByKey(regionKey);
  const viewportRegion = classifyRegion(lat, lng);
  const regionOptions = useMemo(() => {
    const listed = historyRegionOptions(
      availableRegions?.map((region) => region.key),
    );
    if (!selectedRegion) return listed;
    if (listed.some((region) => region.key === selectedRegion.key)) return listed;
    return [selectedRegion, ...listed];
  }, [availableRegions, selectedRegion]);
  const loading = !payload && !error;
  const empty = Boolean(payload && payload.series.length === 0);
  const sparseHistory =
    Boolean(payload?.series.length) &&
    payload!.series.length < MIN_REPRESENTATIVE_HISTORY_DAYS;
  const showFillAdvice =
    Boolean(payload?.series.length) &&
    (areaPinned || payload?.state === viewportRegion.state);
  const weekDelta = payload?.series ? weeklyAverageDelta(payload.series) : null;
  const todayAvg = payload?.series.at(-1)?.median ?? payload?.stats?.average ?? null;
  const pageLayout = layout === "page";
  const areaLabel = payload?.regionLabel ?? selectedRegion?.label ?? "this area";
  const tankSummary =
    pageLayout && payload?.stats && todayAvg != null
      ? formatTrendsTankSummary({
          todayCents: todayAvg,
          lowCents: payload.stats.low,
          highCents: payload.stats.high,
          tankLitres: tankSize,
          days,
        })
      : null;

  useEffect(() => {
    setDays(initialDays);
  }, [initialDays]);

  useEffect(() => {
    setChartKey((current) => current + 1);
  }, [regionKey, days]);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/trends?fuelType=${encodeURIComponent(fuelType)}&regions=1`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { regions?: Array<{ key: string }> } | null) => {
        if (cancelled || !body?.regions) return;
        setAvailableRegions(
          historyRegionOptions(body.regions.map((region) => region.key)),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [fuelType]);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setPayload(null);
    const params = new URLSearchParams({
      fuelType,
      days: String(days),
      region: regionKey,
      lat: String(lat),
      lng: String(lng),
    });
    void fetch(`/api/trends?${params.toString()}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Trends unavailable");
        return response.json() as Promise<TrendsResponse>;
      })
      .then((next) => {
        if (!cancelled) setPayload(next);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load price history.");
      });
    return () => {
      cancelled = true;
    };
  }, [days, fuelType, lat, lng, regionKey, reloadKey]);

  const regionLabel =
    payload?.regionLabel ?? selectedRegion?.label ?? "Local";
  const shortRegionLabel = regionLabel
    .replace(/^Greater\s+/i, "")
    .replace(/\s+NSW$/i, "")
    .split(" ")[0]!;

  return (
    <div data-testid="trends-panel" className="flex min-h-0 flex-1 flex-col">
      <div className="sticky top-0 z-10 shrink-0 border-b border-border bg-background px-3 pb-2 pt-1">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className="truncate text-sm font-medium">
            {pageLayout ? "Trends" : "Price cycle"}
            <span className="ml-1.5 font-normal text-muted-foreground">
              · {regionLabel}
            </span>
          </p>
          {pageLayout ? (
            <ShareLinkButton testId="trends-share-link" className="h-8 shrink-0 px-2 text-xs" />
          ) : (
            <button
              type="button"
              className="inline-flex h-11 shrink-0 items-center px-2 text-xs text-muted-foreground"
              onClick={onClose}
            >
              Close
            </button>
          )}
        </div>
        {pageLayout ? (
          <div data-testid="trends-filter-row" className="flex gap-1">
            <FilterPickerPill
              testId="trends-filter-fuel"
              label="Fuel"
              value={fuelType}
              open={openTrendsPill === "fuel"}
              onOpenChange={(open) =>
                setOpenTrendsPill(open ? "fuel" : null)
              }
            >
              {TRENDS_FUEL_PILLS.map((code) => (
                <FilterPickerOption
                  key={code}
                  testId={`trends-fuel-${code}`}
                  selected={fuelType === code}
                  onSelect={() => {
                    onFuelTypeChange?.(code);
                    setOpenTrendsPill(null);
                  }}
                >
                  <span className="font-mono tabular-nums">{code}</span>
                </FilterPickerOption>
              ))}
            </FilterPickerPill>
            <FilterPickerPill
              testId="trends-filter-area"
              label="Area"
              value={shortRegionLabel}
              open={openTrendsPill === "area"}
              onOpenChange={(open) => setOpenTrendsPill(open ? "area" : null)}
            >
              {(regionOptions.length > 0
                ? regionOptions
                : selectedRegion
                  ? [selectedRegion]
                  : []
              ).map((region) => (
                <FilterPickerOption
                  key={region.key}
                  testId={`trends-area-${region.key}`}
                  selected={regionKey === region.key}
                  onSelect={() => {
                    onRegionChange(region.key);
                    setOpenTrendsPill(null);
                  }}
                >
                  {region.label}
                </FilterPickerOption>
              ))}
            </FilterPickerPill>
            <FilterPickerPill
              testId="trends-filter-range"
              label="Range"
              value={`${days}d`}
              open={openTrendsPill === "range"}
              onOpenChange={(open) => setOpenTrendsPill(open ? "range" : null)}
            >
              {[30, 90].map((value) => (
                <FilterPickerOption
                  key={value}
                  testId={`trends-days-${value}`}
                  selected={days === value}
                  onSelect={() => {
                    const next = value as 30 | 90;
                    setDays(next);
                    onDaysChange?.(next);
                    setOpenTrendsPill(null);
                  }}
                >
                  {value} days
                </FilterPickerOption>
              ))}
            </FilterPickerPill>
          </div>
        ) : (
          <>
            <label className="mb-2 block">
              <select
                data-testid="cycle-region-select"
                className="cycle-region-select h-11 w-full appearance-none rounded-xl border border-border bg-background px-3 text-sm text-foreground"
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
            </label>
            <div className="flex gap-1.5">
              {[30, 90].map((value) => (
                <button
                  key={value}
                  type="button"
                  data-testid={`trends-days-${value}`}
                  className={cn(
                    "fuel-focus-ring inline-flex min-h-11 items-center rounded-full border px-2.5 font-mono text-xs tabular-nums",
                    days === value
                      ? "border-foreground bg-foreground text-background"
                      : "border-border",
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
          </>
        )}
        <select
          data-testid="cycle-region-select"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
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
      </div>
      <div
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 touch-pan-y",
          pageLayout ? "overflow-hidden pb-1 pt-1.5" : "pb-[max(1rem,env(safe-area-inset-bottom))] pt-3",
        )}
      >
        {loading ? (
          <div
            data-testid="cycle-loading"
            className="mb-3 space-y-2"
            aria-busy="true"
            aria-label="Loading price history"
          >
            <div className="h-4 w-2/3 max-w-xs animate-pulse rounded bg-muted" />
            <div className="h-32 w-full animate-pulse rounded-xl bg-muted/80" />
          </div>
        ) : null}
        {empty ? (
          <p data-testid="cycle-empty" className="mb-2 text-sm text-muted-foreground">
            {payload?.cycle.label ??
              `No price history yet for ${selectedRegion?.label ?? "this area"}`}
          </p>
        ) : null}
        {sparseHistory ? (
          <p
            data-testid="cycle-building-banner"
            className="mb-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
          >
            {payload?.cycle.detail ||
              `Only ${payload?.series.length ?? 0} days recorded so far — the ${days}d view will fill in over time.`}
          </p>
        ) : null}
        {showFillAdvice && payload?.verdict ? (
          <div className="mb-2 flex min-w-0 items-center gap-2">
            <PriceVerdictBadge verdict={payload.verdict} />
            <p
              data-testid="cycle-verdict"
              className="min-w-0 truncate text-xs text-muted-foreground"
            >
              {payload.verdict.fillHint || payload.cycle.label}
            </p>
          </div>
        ) : payload?.series.length ? (
          <p data-testid="cycle-verdict" className="mb-2 text-xs text-muted-foreground">
            {sparseHistory
              ? payload.cycle.label
              : `Building history for ${selectedRegion?.label ?? "this area"}`}
          </p>
        ) : payload?.cycle.label ? (
          <p data-testid="cycle-verdict" className="mb-2 text-xs text-muted-foreground">
            {payload.cycle.label}
          </p>
        ) : null}
        {pageLayout ? (
          <div
            data-testid="history-stats"
            className="mb-1.5 grid grid-cols-3 gap-1.5 text-center"
          >
            <div className="rounded-xl border border-border bg-background px-2 py-2">
              <p className="text-[9px] uppercase tracking-wide text-muted-foreground">Today</p>
              <p className="font-mono text-lg font-semibold tabular-nums">
                {todayAvg != null ? `${todayAvg.toFixed(1)}c` : "—"}
              </p>
              <p className="truncate text-[10px] text-muted-foreground">
                {weekDelta == null ? "…" : formatWeeklyDelta(weekDelta)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background px-2 py-2">
              <p className="text-[9px] uppercase tracking-wide text-muted-foreground">Low</p>
              <p className="font-mono text-lg font-semibold tabular-nums">
                {payload?.stats ? `${payload.stats.low.toFixed(1)}c` : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background px-2 py-2">
              <p className="text-[9px] uppercase tracking-wide text-muted-foreground">High</p>
              <p className="font-mono text-lg font-semibold tabular-nums">
                {payload?.stats ? `${payload.stats.high.toFixed(1)}c` : "—"}
              </p>
            </div>
          </div>
        ) : null}
        {payload?.series.length ? (
          <div key={chartKey} className="price-cycle-swap">
            <PriceCycleChart
              series={payload.series}
              days={days}
              compact={pageLayout}
            />
          </div>
        ) : null}
        {tankSummary && showFillAdvice && !pageLayout ? (
          <div
            data-testid="trends-tank-summary"
            className="mt-3 rounded-2xl border border-border bg-background px-3 py-3"
          >
            <p className="font-mono text-base font-semibold tabular-nums">{tankSummary.headline}</p>
            <p className="mt-1 text-sm text-muted-foreground">{tankSummary.detail}</p>
          </div>
        ) : null}
        {pageLayout && tankSummary && showFillAdvice ? (
          <p
            data-testid="trends-tank-summary"
            className="mt-1 truncate text-center text-[11px] text-muted-foreground"
          >
            {tankSummary.headline}
          </p>
        ) : null}
        {pageLayout && cheapestStations.length > 0 ? (
          <div
            data-testid="trends-cheapest-card"
            className="hidden"
          >
            <p className="text-sm font-medium">
              Cheapest in {areaLabel} right now
            </p>
            <ul className="mt-2 divide-y divide-border">
              {cheapestStations.map((station) => {
                const freshness = stationFuelFreshness(station, fuelType);
                const displayName = formatStationName(station.name);
                return (
                  <li key={station.id}>
                    <button
                      type="button"
                      data-testid={`trends-cheapest-${station.id}`}
                      className="flex min-h-11 w-full items-center gap-2 py-2 text-left"
                      onClick={() => onSelectStation?.(station.id)}
                    >
                      <BrandLogo brand={station.brand} name={station.name} size={28} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{displayName}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {brandLabel(station.brand, station.name)} ·{" "}
                          {formatStationAddress(station.address)}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2">
                          <FuelFreshnessBadge freshness={freshness} />
                          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                            {formatDistance(station.distance)}
                          </span>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-base font-semibold tabular-nums">
                        {formatPrice(station.shownPrice)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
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
        {showFillAdvice && (payload?.verdict?.detail || payload?.cycle.detail) ? (
          <p className="mt-3 text-sm text-muted-foreground">
            {payload.verdict?.detail || payload.cycle.detail}
          </p>
        ) : null}
        {!showFillAdvice && payload?.series.length && !areaPinned ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Pick an area with price history, or search this market once data is available.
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
