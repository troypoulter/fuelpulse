import { useEffect, useState } from "react";
import { Filter, TrendingUp } from "lucide-react";
import { DISCOUNT_PRESETS, type DiscountPresetId, type DiscountSettings } from "@/lib/discounts";
import { MAJOR_FILTER_BRANDS, type StationFilterState } from "@/lib/station-filters";
import type { BrandId } from "@/lib/brands";
import type { DailyHistoryPoint } from "@/lib/history";
import type { PriceVerdict } from "@/lib/verdict";
import { SWITCHER_REGIONS } from "@/lib/regions";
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
        "inline-flex shrink-0 items-center rounded-full border px-3 py-1.5 text-xs font-medium",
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
      className="rounded-2xl border border-border bg-card p-3 shadow-none"
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium">Filters</p>
        <button type="button" className="text-xs text-muted-foreground" onClick={onClose}>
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
  onClose,
}: {
  lat: number;
  lng: number;
  fuelType: string;
  regionKey: string;
  stationPrice?: number | null;
  onRegionChange: (region: string) => void;
  onClose: () => void;
}) {
  const [days, setDays] = useState<30 | 90>(30);
  const [payload, setPayload] = useState<TrendsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chartKey, setChartKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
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
  }, [days, fuelType, lat, lng, regionKey, stationPrice]);

  return (
    <div data-testid="trends-panel" className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <p className="text-sm font-medium">Price cycle</p>
          <p className="text-xs text-muted-foreground">{payload?.regionLabel ?? "Local history"}</p>
        </div>
        <button type="button" className="text-xs text-muted-foreground" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
        {SWITCHER_REGIONS.map((region) => (
          <button
            key={region.key}
            type="button"
            data-testid={`region-${region.key}`}
            className={cn(
              "shrink-0 rounded-full border px-2.5 py-1 text-xs",
              regionKey === region.key
                ? "border-foreground bg-foreground text-background"
                : "border-border",
            )}
            onClick={() => onRegionChange(region.key)}
          >
            {region.label}
          </button>
        ))}
      </div>
      <div className="mb-3 flex gap-1.5">
        {[30, 90].map((value) => (
          <button
            key={value}
            type="button"
            data-testid={`trends-days-${value}`}
            className={cn(
              "rounded-full border px-2.5 py-1 font-mono text-xs tabular-nums",
              days === value ? "border-foreground bg-foreground text-background" : "border-border",
            )}
            onClick={() => setDays(value as 30 | 90)}
          >
            {value}d
          </button>
        ))}
      </div>
      {payload?.verdict ? (
        <div className="mb-2 flex items-center gap-2">
          <PriceVerdictBadge verdict={payload.verdict} />
          <p data-testid="cycle-verdict" className="text-xs text-muted-foreground">
            {payload.cycle.label}
          </p>
        </div>
      ) : (
        <p className="mb-2 text-xs text-muted-foreground">Loading history…</p>
      )}
      {payload?.series.length ? (
        <div key={chartKey} className="price-cycle-swap">
          <PriceCycleChart
            series={payload.series}
            days={days}
            stationPrice={stationPrice}
          />
        </div>
      ) : null}
      {payload?.stats ? (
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
      {payload?.cycle.detail ? (
        <p className="mt-3 text-sm text-muted-foreground">{payload.cycle.detail}</p>
      ) : null}
      {payload?.verdict?.detail ? (
        <p className="mt-1 text-sm">{payload.verdict.detail}</p>
      ) : null}
      {error ? <p className="mt-2 text-xs text-muted-foreground">{error}</p> : null}
    </div>
  );
}
