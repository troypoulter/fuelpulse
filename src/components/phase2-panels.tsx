import { useEffect, useState } from "react";
import { Bell, Filter, Percent, Sparkles, TrendingUp } from "lucide-react";
import { DISCOUNT_PRESETS, type DiscountPresetId, type DiscountSettings } from "@/lib/discounts";
import { MAJOR_FILTER_BRANDS, type StationFilterState } from "@/lib/station-filters";
import { BRAND_IDS, brandLabel, type BrandId } from "@/lib/brands";
import type { CycleVerdict, CyclePoint, HikeWatch } from "@/lib/cycle";
import type { SpotlightPayload } from "@/lib/spotlight";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PriceCycleChart } from "./price-cycle-chart";
import { BrandLogo } from "./brand-logo";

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
  icon?: "filter" | "trends" | "spotlight" | "discount";
}) {
  const Icon =
    icon === "filter"
      ? Filter
      : icon === "trends"
        ? TrendingUp
        : icon === "spotlight"
          ? Sparkles
          : icon === "discount"
            ? Percent
            : Bell;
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
  onChange,
  onClose,
}: {
  filters: StationFilterState;
  onChange: (next: StationFilterState) => void;
  onClose: () => void;
}) {
  const toggleBrand = (id: BrandId) => {
    const brands = filters.brands.includes(id)
      ? filters.brands.filter((brand) => brand !== id)
      : [...filters.brands, id];
    onChange({ ...filters, brands });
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
      <div className="flex gap-2">
        <button
          type="button"
          data-testid="filter-open-now"
          className={cn(
            "flex-1 rounded-full border px-3 py-1.5 text-xs font-medium",
            filters.openNow ? "border-foreground bg-foreground text-background" : "border-border",
          )}
          onClick={() => onChange({ ...filters, openNow: !filters.openNow })}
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
          onClick={() => onChange({ ...filters, only24h: !filters.only24h })}
        >
          24h
        </button>
      </div>
    </div>
  );
}

export function DiscountPanel({
  discounts,
  tankSize,
  consumption,
  onChange,
  onCarChange,
  onClose,
}: {
  discounts: DiscountSettings;
  tankSize: number;
  consumption: number;
  onChange: (next: DiscountSettings) => void;
  onCarChange: (next: { tankSize: number; consumption: number }) => void;
  onClose: () => void;
}) {
  const togglePreset = (id: DiscountPresetId) => {
    const presets = discounts.presets.includes(id)
      ? discounts.presets.filter((preset) => preset !== id)
      : [...discounts.presets, id];
    onChange({ ...discounts, enabled: true, presets });
  };

  return (
    <div
      data-testid="discount-panel"
      className="rounded-2xl border border-border bg-card p-3"
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium">True Price</p>
        <button type="button" className="text-xs text-muted-foreground" onClick={onClose}>
          Done
        </button>
      </div>
      <label className="mb-3 flex items-center justify-between text-sm">
        <span>Use net prices</span>
        <input
          data-testid="discount-enabled"
          type="checkbox"
          checked={discounts.enabled}
          onChange={(event) => onChange({ ...discounts, enabled: event.target.checked })}
        />
      </label>
      <div className="space-y-2">
        {DISCOUNT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            data-testid={`discount-preset-${preset.id}`}
            className={cn(
              "w-full rounded-xl border px-3 py-2 text-left",
              discounts.presets.includes(preset.id)
                ? "border-foreground"
                : "border-border",
            )}
            onClick={() => togglePreset(preset.id)}
          >
            <p className="text-sm font-medium">{preset.label}</p>
            <p className="text-xs text-muted-foreground">{preset.detail}</p>
          </button>
        ))}
      </div>
      <CustomBrandDiscount discounts={discounts} onChange={onChange} />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="text-xs text-muted-foreground">
          Tank size L
          <input
            data-testid="car-tank-size"
            className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 font-mono text-sm tabular-nums"
            inputMode="decimal"
            defaultValue={tankSize}
            onBlur={(event) => {
              const value = Number(event.target.value);
              if (Number.isFinite(value) && value > 0) {
                onCarChange({ tankSize: value, consumption });
              }
            }}
          />
        </label>
        <label className="text-xs text-muted-foreground">
          L/100 km
          <input
            data-testid="car-consumption"
            className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 font-mono text-sm tabular-nums"
            inputMode="decimal"
            defaultValue={consumption}
            onBlur={(event) => {
              const value = Number(event.target.value);
              if (Number.isFinite(value) && value > 0) {
                onCarChange({ tankSize, consumption: value });
              }
            }}
          />
        </label>
      </div>
    </div>
  );
}

function CustomBrandDiscount({
  discounts,
  onChange,
}: {
  discounts: DiscountSettings;
  onChange: (next: DiscountSettings) => void;
}) {
  const [brand, setBrand] = useState<BrandId>("ampol");
  const current = discounts.customByBrand[brand];

  const writeCustom = (next: { centsPerLitre?: number; percent?: number }) => {
    const cents = next.centsPerLitre;
    const percent = next.percent;
    const customByBrand = { ...discounts.customByBrand };
    if ((cents && cents > 0) || (percent && percent > 0)) {
      customByBrand[brand] = {
        centsPerLitre: cents && cents > 0 ? cents : undefined,
        percent: percent && percent > 0 ? percent : undefined,
      };
    } else {
      delete customByBrand[brand];
    }
    onChange({ ...discounts, enabled: true, customByBrand });
  };

  return (
    <div className="mt-3 space-y-2">
      <p className="text-xs text-muted-foreground">Custom discount per brand</p>
      <select
        data-testid="discount-custom-brand"
        className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm"
        value={brand}
        onChange={(event) => setBrand(event.target.value as BrandId)}
      >
        {BRAND_IDS.map((id) => (
          <option key={id} value={id}>
            {brandLabel(id)}
          </option>
        ))}
      </select>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-muted-foreground">
          Custom c/L
          <input
            key={`${brand}-cents`}
            data-testid="discount-custom-cents"
            className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 font-mono text-sm tabular-nums"
            inputMode="decimal"
            defaultValue={current?.centsPerLitre ?? ""}
            onBlur={(event) => {
              const value = Number(event.target.value);
              writeCustom({
                centsPerLitre: Number.isFinite(value) ? value : undefined,
                percent: current?.percent,
              });
            }}
          />
        </label>
        <label className="text-xs text-muted-foreground">
          Custom %
          <input
            key={`${brand}-percent`}
            data-testid="discount-custom-percent"
            className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 font-mono text-sm tabular-nums"
            inputMode="decimal"
            defaultValue={current?.percent ?? ""}
            onBlur={(event) => {
              const value = Number(event.target.value);
              writeCustom({
                centsPerLitre: current?.centsPerLitre,
                percent: Number.isFinite(value) ? value : undefined,
              });
            }}
          />
        </label>
      </div>
    </div>
  );
}

export function TrendsPanel({
  state,
  fuelType,
  onClose,
}: {
  state: string;
  fuelType: string;
  onClose: () => void;
}) {
  const [days, setDays] = useState<30 | 90>(30);
  const [series, setSeries] = useState<CyclePoint[]>([]);
  const [verdict, setVerdict] = useState<CycleVerdict | null>(null);
  const [hike, setHike] = useState<HikeWatch | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    void fetch(`/api/trends?state=${state}&fuelType=${fuelType}&days=${days}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Trends unavailable");
        return response.json() as Promise<{
          series: CyclePoint[];
          verdict: CycleVerdict;
          hike: HikeWatch;
        }>;
      })
      .then((payload) => {
        if (cancelled) return;
        setSeries(payload.series);
        setVerdict(payload.verdict);
        setHike(payload.hike);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the price cycle.");
      });
    return () => {
      cancelled = true;
    };
  }, [days, fuelType, state]);

  return (
    <div data-testid="trends-panel" className="rounded-2xl border border-border bg-card p-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium">Trends / Cycle</p>
        <button type="button" className="text-xs text-muted-foreground" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="mb-2 flex gap-1.5">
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
      {verdict ? (
        <p
          data-testid="cycle-verdict"
          className="mb-2 inline-flex rounded-full border border-border px-2.5 py-1 text-xs font-medium"
        >
          {verdict.label}
        </p>
      ) : (
        <p className="mb-2 text-xs text-muted-foreground">Loading cycle…</p>
      )}
      {series.length ? <PriceCycleChart series={series} days={days} /> : null}
      {hike ? (
        <p data-testid="hike-watch" className="mt-2 text-xs text-muted-foreground">
          Hike Watch: {hike.detected ? "hike detected" : "no statewide hike"} ·{" "}
          {Math.round(hike.jumpedShare * 100)}% jumped ≥{hike.thresholdCents}c
        </p>
      ) : null}
      {error ? <p className="mt-2 text-xs text-muted-foreground">{error}</p> : null}
    </div>
  );
}

export function SpotlightPanel({
  spotlight,
  onSelect,
  onClose,
}: {
  spotlight: SpotlightPayload | null;
  onSelect: (id: number) => void;
  onClose: () => void;
}) {
  return (
    <div data-testid="spotlight-panel" className="min-h-0 flex-1 space-y-3 overflow-y-auto pb-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Spotlight · {spotlight?.state ?? "…"}</p>
        <button type="button" className="text-xs text-muted-foreground" onClick={onClose}>
          Close
        </button>
      </div>
      {spotlight?.cheapestSevenEleven ? (
        <button
          type="button"
          data-testid="spotlight-seven-eleven"
          className="flex w-full items-center justify-between rounded-xl border border-border px-3 py-2 text-left"
          onClick={() => onSelect(spotlight.cheapestSevenEleven!.id)}
        >
          <div className="flex items-center gap-2">
            <BrandLogo
              brand={spotlight.cheapestSevenEleven.brand}
              name={spotlight.cheapestSevenEleven.name}
              size={22}
            />
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                Cheapest 7-Eleven
              </p>
              <p className="text-sm font-medium">{spotlight.cheapestSevenEleven.name}</p>
            </div>
          </div>
          <p className="font-mono text-lg font-semibold tabular-nums">
            {formatPrice(spotlight.cheapestSevenEleven.price)}
          </p>
        </button>
      ) : null}
      <div>
        <p className="mb-1 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
          Cheapest in state
        </p>
        <div className="space-y-1.5">
          {spotlight?.cheapest.map((station) => (
            <button
              key={station.id}
              type="button"
              data-testid="spotlight-station"
              className="flex w-full items-center justify-between rounded-xl border border-border px-3 py-2 text-left"
              onClick={() => onSelect(station.id)}
            >
              <span className="flex min-w-0 items-center gap-2">
                <BrandLogo brand={station.brand} name={station.name} size={22} />
                <span className="truncate text-sm">{station.name}</span>
              </span>
              <span className="font-mono text-sm tabular-nums">{formatPrice(station.price)}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
          Cheapest suburbs
        </p>
        <div className="space-y-1.5">
          {spotlight?.suburbs.map((suburb) => (
            <div
              key={suburb.suburb}
              data-testid="spotlight-suburb"
              className="flex items-center justify-between rounded-xl border border-border px-3 py-2"
            >
              <span className="text-sm">{suburb.suburb}</span>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                {formatPrice(suburb.cheapest)} · {suburb.spread.toFixed(1)}c spread
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
