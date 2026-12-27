import { useState } from "react";
import { cn } from "@/lib/utils";
import { DISCOUNT_PRESETS, type DiscountSettings } from "@/lib/discounts";
import { MAJOR_FILTER_BRANDS, type StationFilterState } from "@/lib/station-filters";
import {
  RADIUS_KM_OPTIONS,
  brandFilterLabel,
  hoursFilterLabel,
  radiusFilterLabel,
  sortFilterLabel,
  truePriceFilterLabel,
} from "@/lib/filter-labels";
import {
  FilterPickerOption,
  FilterPickerPill,
} from "@/src/components/filter-picker-pill";

const MAP_FUEL_CODES = ["E10", "U91", "P95", "P98", "DL", "PDL", "LPG"] as const;

export function MapFilterRow({
  fuelType,
  sortBy,
  radiusKm,
  filters,
  discounts,
  onFuelTypeChange,
  onSortChange,
  onRadiusChange,
  onFiltersChange,
  onDiscountsChange,
  className,
}: {
  fuelType: string;
  sortBy: string;
  radiusKm: number;
  filters: StationFilterState;
  discounts: DiscountSettings;
  onFuelTypeChange: (fuel: string) => void;
  onSortChange: (sort: "price" | "distance") => void;
  onRadiusChange: (radiusKm: number) => void;
  onFiltersChange: (filters: StationFilterState) => void;
  onDiscountsChange: (discounts: DiscountSettings) => void;
  className?: string;
}) {
  const [openPill, setOpenPill] = useState<string | null>(null);
  const close = () => setOpenPill(null);
  const open = (id: string) => setOpenPill((current) => (current === id ? null : id));

  const toggleBrand = (id: (typeof MAJOR_FILTER_BRANDS)[number]["id"]) => {
    const brands = filters.brands.includes(id)
      ? filters.brands.filter((brand) => brand !== id)
      : [...filters.brands, id];
    onFiltersChange({ ...filters, brands });
  };

  const togglePreset = (id: (typeof DISCOUNT_PRESETS)[number]["id"]) => {
    const presets = discounts.presets.includes(id)
      ? discounts.presets.filter((preset) => preset !== id)
      : [...discounts.presets, id];
    onDiscountsChange({ ...discounts, enabled: true, presets });
  };

  return (
    <div
      data-testid="map-filter-row"
      className={cn("flex items-stretch gap-1 pb-0.5", className)}
    >
      <FilterPickerPill
        testId="filter-pill-fuel"
        label="Fuel"
        value={fuelType}
        open={openPill === "fuel"}
        onOpenChange={(next) => (next ? open("fuel") : close())}
      >
        {MAP_FUEL_CODES.map((code) => (
          <FilterPickerOption
            key={code}
            testId={`filter-fuel-${code}`}
            selected={fuelType === code}
            onSelect={() => {
              onFuelTypeChange(code);
              close();
            }}
          >
            <span className="font-mono tabular-nums">{code}</span>
          </FilterPickerOption>
        ))}
      </FilterPickerPill>

      <FilterPickerPill
        testId="filter-pill-sort"
        label="Sort"
        value={sortFilterLabel(sortBy)}
        open={openPill === "sort"}
        onOpenChange={(next) => (next ? open("sort") : close())}
      >
        {(
          [
            ["price", "Cheapest"],
            ["distance", "Closest"],
          ] as const
        ).map(([value, label]) => (
          <FilterPickerOption
            key={value}
            testId={`filter-sort-${value}`}
            selected={sortBy === value}
            onSelect={() => {
              onSortChange(value);
              close();
            }}
          >
            {label}
          </FilterPickerOption>
        ))}
      </FilterPickerPill>

      <FilterPickerPill
        testId="filter-pill-radius"
        label="Range"
        value={radiusFilterLabel(radiusKm)}
        open={openPill === "radius"}
        onOpenChange={(next) => (next ? open("radius") : close())}
      >
        {RADIUS_KM_OPTIONS.map((value) => (
          <FilterPickerOption
            key={value}
            testId={`filter-radius-${value}`}
            selected={radiusKm === value}
            onSelect={() => {
              onRadiusChange(value);
              close();
            }}
          >
            {value} km
          </FilterPickerOption>
        ))}
      </FilterPickerPill>

      <FilterPickerPill
        testId="filter-pill-brand"
        label="Brand"
        value={brandFilterLabel(filters)}
        active={filters.brands.length > 0}
        open={openPill === "brand"}
        onOpenChange={(next) => (next ? open("brand") : close())}
      >
        <FilterPickerOption
          testId="filter-brand-clear"
          selected={filters.brands.length === 0}
          onSelect={() => {
            onFiltersChange({ ...filters, brands: [] });
            close();
          }}
        >
          All brands
        </FilterPickerOption>
        {MAJOR_FILTER_BRANDS.map((brand) => (
          <FilterPickerOption
            key={brand.id}
            testId={`filter-brand-${brand.id}`}
            selected={filters.brands.includes(brand.id)}
            onSelect={() => toggleBrand(brand.id)}
          >
            {brand.label}
          </FilterPickerOption>
        ))}
      </FilterPickerPill>

      <FilterPickerPill
        testId="filter-pill-hours"
        label="Hours"
        value={hoursFilterLabel(filters)}
        active={filters.openNow || filters.only24h}
        open={openPill === "hours"}
        onOpenChange={(next) => (next ? open("hours") : close())}
      >
        <FilterPickerOption
          testId="filter-hours-any"
          selected={!filters.openNow && !filters.only24h}
          onSelect={() => {
            onFiltersChange({ ...filters, openNow: false, only24h: false });
            close();
          }}
        >
          Any hours
        </FilterPickerOption>
        <FilterPickerOption
          testId="filter-open-now"
          selected={filters.openNow}
          onSelect={() =>
            onFiltersChange({ ...filters, openNow: !filters.openNow })
          }
        >
          Open now
        </FilterPickerOption>
        <FilterPickerOption
          testId="filter-24h"
          selected={filters.only24h}
          onSelect={() =>
            onFiltersChange({ ...filters, only24h: !filters.only24h })
          }
        >
          24 hours
        </FilterPickerOption>
      </FilterPickerPill>

      <FilterPickerPill
        testId="filter-pill-true-price"
        label="True"
        value={truePriceFilterLabel(discounts)}
        active={discounts.enabled}
        open={openPill === "true-price"}
        onOpenChange={(next) => (next ? open("true-price") : close())}
      >
        <FilterPickerOption
          testId="discount-enabled-off"
          selected={!discounts.enabled}
          onSelect={() => {
            onDiscountsChange({ ...discounts, enabled: false, presets: [] });
            close();
          }}
        >
          Off
        </FilterPickerOption>
        <FilterPickerOption
          testId="discount-enabled-on"
          selected={discounts.enabled && discounts.presets.length === 0}
          onSelect={() => {
            onDiscountsChange({ ...discounts, enabled: true, presets: [] });
            close();
          }}
        >
          On (no presets)
        </FilterPickerOption>
        {DISCOUNT_PRESETS.map((preset) => (
          <FilterPickerOption
            key={preset.id}
            testId={`discount-preset-${preset.id}`}
            selected={discounts.presets.includes(preset.id)}
            onSelect={() => togglePreset(preset.id)}
          >
            <span className="font-medium">{preset.label}</span>
            <span className="ml-1 text-xs text-muted-foreground">{preset.detail}</span>
          </FilterPickerOption>
        ))}
      </FilterPickerPill>
    </div>
  );
}