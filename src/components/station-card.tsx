import type { StationWithPricesAndDistance } from "@/lib/db/schema";
import { MapPinned, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";
import { directionsUrl } from "@/lib/directions";
import { tankSavings } from "@/lib/search-local";
import {
  formatDistance,
  formatPrice,
  formatSavings,
  formatTankCost,
} from "@/lib/format";
import { BrandLogo } from "@/src/components/brand-logo";
import { StationHours } from "@/src/components/station-hours";
import { formatPriceAge } from "@/lib/price-age";
import { octaneUpgradeHint } from "@/lib/octane";
import { formatTomorrowDelta } from "@/lib/tomorrow";

export const StationCard = ({
  station,
  primaryFuelType,
  lowestPrice,
  nearbyAverage,
  tankSize,
  displayPrice,
  pumpPrice,
  tomorrowPrice,
  selected = false,
  favourite = false,
  onHover,
  onSelect,
  onToggleFavourite,
}: {
  station: StationWithPricesAndDistance;
  primaryFuelType: string;
  lowestPrice: number;
  nearbyAverage?: number;
  tankSize: number;
  displayPrice?: number;
  pumpPrice?: number;
  tomorrowPrice?: number;
  selected?: boolean;
  favourite?: boolean;
  onHover?: (id: number | null) => void;
  onSelect?: (id: number) => void;
  onToggleFavourite?: (id: number) => void;
}) => {
  const primaryFuel = station.prices.find((s) => s.fuelType === primaryFuelType);
  if (!primaryFuel) {
    return null;
  }

  const shownPrice = displayPrice ?? primaryFuel.price;
  const listedPump = pumpPrice ?? primaryFuel.price;
  const baseline = nearbyAverage ?? lowestPrice;
  const savingsVsAverage =
    baseline !== Infinity ? tankSavings(shownPrice, baseline, tankSize) : 0;
  const isCheapest = shownPrice === lowestPrice;
  const upgrade = octaneUpgradeHint(primaryFuelType, station.prices);
  const age = formatPriceAge(primaryFuel.lastUpdatedUTC, station.state);

  return (
    <article
      data-testid="station-card"
      data-station-name={station.name}
      className={cn(
        "rounded-xl border border-border bg-card p-3.5",
        isCheapest && "border-emerald-600/40",
        selected && "border-foreground",
      )}
      onMouseEnter={() => onHover?.(station.id)}
      onMouseLeave={() => onHover?.(null)}
      onClick={() => onSelect?.(station.id)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            {isCheapest ? (
              <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                Cheapest nearby
              </span>
            ) : null}
            {upgrade ? (
              <span
                data-testid="octane-upgrade"
                className="rounded-full border border-border px-1.5 py-0.5 font-mono text-[10px] tabular-nums"
              >
                {upgrade}
              </span>
            ) : null}
            {station.priceDelayHours > 0 ? (
              <span className="text-[11px] text-muted-foreground">
                {station.priceDelayHours}h delayed
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <BrandLogo brand={station.brand} name={station.name} size={28} />
            <h3 className="truncate text-[15px] font-medium tracking-tight">
              {station.name}
            </h3>
          </div>
          <p className="mt-0.5 truncate text-sm text-muted-foreground">
            {station.brand} · {station.address}
          </p>
          <StationHours
            openingHours={station.openingHours}
            is24Hours={station.is24Hours}
            state={station.state}
            compact
          />
        </div>
        <div className="flex flex-col items-end gap-2">
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {formatDistance(station.distance)}
          </span>
          <button
            type="button"
            aria-label={favourite ? "Remove favourite" : "Save favourite"}
            className="rounded-full p-1 text-muted-foreground hover:text-foreground"
            onClick={(event) => {
              event.stopPropagation();
              onToggleFavourite?.(station.id);
            }}
          >
            <Star
              className={cn("h-4 w-4", favourite && "fill-foreground text-foreground")}
            />
          </button>
        </div>
      </div>

      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <div className="font-mono text-2xl font-semibold tabular-nums tracking-tight">
            {formatPrice(shownPrice)}
          </div>
          <div className="text-xs text-muted-foreground">
            {primaryFuelType} · {formatTankCost(shownPrice, tankSize)} / {tankSize}L
            {shownPrice !== listedPump ? ` · pump ${formatPrice(listedPump)}` : ""}
          </div>
        </div>
        <div
          className={cn(
            "font-mono text-xs tabular-nums",
            savingsVsAverage > 0.05
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-muted-foreground",
          )}
        >
          {savingsVsAverage > 0.05
            ? `${formatSavings(savingsVsAverage)} / ${tankSize}L`
            : isCheapest
              ? "Best price"
              : "Near avg"}
        </div>
      </div>

      {age ? (
        <p data-testid="price-age" className="mt-2 text-xs text-muted-foreground">
          {age}
        </p>
      ) : null}
      {tomorrowPrice !== undefined ? (
        <p data-testid="tomorrow-price" className="mt-1 text-xs text-muted-foreground">
          {formatTomorrowDelta(listedPump, tomorrowPrice)}
        </p>
      ) : null}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <a
          href={directionsUrl(station.latitude, station.longitude, station.name)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => event.stopPropagation()}
          className="inline-flex h-10 items-center justify-center rounded-lg border border-border text-sm font-medium"
        >
          <MapPinned className="mr-1 h-4 w-4" />
          Directions
        </a>
        <Link
          to="/stations/$slug"
          params={{ slug: String(station.id) }}
          onClick={(event) => event.stopPropagation()}
          className="inline-flex h-10 items-center justify-center rounded-lg border border-border text-sm font-medium"
        >
          Details
        </Link>
      </div>
    </article>
  );
};
