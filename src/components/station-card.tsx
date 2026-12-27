import type { StationWithPricesAndDistance } from "@/lib/db/schema";
import { MapPinned, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";
import { directionsUrl } from "@/lib/directions";
import { formatDistance, formatPrice } from "@/lib/format";
import { BrandLogo } from "@/src/components/brand-logo";
import { StationHours } from "@/src/components/station-hours";
import { PriceVerdictBadge } from "@/src/components/price-verdict";
import { FuelFreshnessBadge } from "@/src/components/fuel-freshness-badge";
import type { PriceVerdict } from "@/lib/verdict";
import { octaneUpgradeHint } from "@/lib/octane";
import { brandLabel, formatStationAddress, formatStationName } from "@/lib/brands";
import {
  extraDetourKm,
  formatNearbyTankSavings,
  stationFuelFreshness,
} from "@/lib/home-display";
import { TomorrowPricePill } from "@/src/components/tomorrow-price-pill";
import { appSearch } from "@/lib/url-state";

export const StationCard = ({
  station,
  primaryFuelType,
  cheapestNearbyId = null,
  nearbyAverage,
  tankSize,
  closestDistanceKm,
  litresPer100Km,
  displayPrice,
  pumpPrice,
  tomorrowPrice,
  showTomorrowPrice = false,
  verdict,
  selected = false,
  favourite = false,
  onHover,
  onSelect,
  onToggleFavourite,
}: {
  station: StationWithPricesAndDistance;
  primaryFuelType: string;
  cheapestNearbyId?: number | null;
  nearbyAverage?: number;
  tankSize: number;
  closestDistanceKm?: number;
  litresPer100Km?: number;
  displayPrice?: number;
  pumpPrice?: number;
  tomorrowPrice?: number;
  showTomorrowPrice?: boolean;
  verdict?: PriceVerdict | null;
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
  const isCheapest =
    cheapestNearbyId != null && station.id === cheapestNearbyId;
  const displayName = formatStationName(station.name);
  const displayBrand = brandLabel(station.brand, station.name);
  const freshness = stationFuelFreshness(station, primaryFuelType);
  const savingsLabel =
    nearbyAverage != null
      ? formatNearbyTankSavings({
          stationPriceCents: shownPrice,
          areaAverageCents: nearbyAverage,
          extraDistanceKm: extraDetourKm(
            station.distance,
            closestDistanceKm ?? station.distance,
          ),
          tankLitres: tankSize,
          litresPer100Km,
        })
      : null;

  return (
    <article
      data-testid="station-card"
      data-station-name={displayName}
      data-freshness-tier={freshness.tier}
      className={cn(
        "rounded-2xl border border-border bg-card p-4 max-md:p-3",
        isCheapest && "border-emerald-600/40",
        selected && "border-foreground",
        freshness.isStale && "opacity-80",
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
            <PriceVerdictBadge verdict={verdict} compact />
            <FuelFreshnessBadge freshness={freshness} />
            {octaneUpgradeHint(primaryFuelType, station.prices) ? (
              <span
                data-testid="octane-upgrade"
                className="font-mono text-[10px] tabular-nums text-muted-foreground"
              >
                {octaneUpgradeHint(primaryFuelType, station.prices)}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <BrandLogo brand={station.brand} name={station.name} size={32} />
            <h3 className="truncate text-base font-medium tracking-tight">
              {displayName}
            </h3>
          </div>
          <p
            data-testid="station-address"
            className="mt-0.5 truncate text-sm text-muted-foreground"
          >
            {displayBrand} · {formatStationAddress(station.address)}
          </p>
          {freshness.isStale && freshness.warning ? (
            <p
              data-testid="stale-price-hint"
              className="mt-1 text-xs text-amber-800 dark:text-amber-300"
            >
              {freshness.warning}
            </p>
          ) : null}
          <StationHours
            openingHours={station.openingHours}
            is24Hours={station.is24Hours}
            state={station.state}
            compact
          />
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <span className="whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground">
            {formatDistance(station.distance)}
          </span>
          <button
            type="button"
            aria-label={favourite ? "Remove favourite" : "Save favourite"}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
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

      <div className="mt-2 flex items-end justify-between gap-3 max-md:mt-2">
        <div>
          <div
            data-testid="station-card-price"
            className="font-mono text-[1.7rem] font-semibold tabular-nums tracking-tight"
          >
            {formatPrice(shownPrice)}
          </div>
          <div className="text-xs text-muted-foreground">
            {primaryFuelType}
            {shownPrice !== listedPump ? ` · pump ${formatPrice(listedPump)}` : ""}
          </div>
          {savingsLabel ? (
            <p
              data-testid="tank-savings"
              className="mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"
            >
              {savingsLabel}
            </p>
          ) : null}
          {showTomorrowPrice ? (
            <TomorrowPricePill
              today={listedPump}
              tomorrow={tomorrowPrice}
              compact
              omitUnchanged
            />
          ) : null}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <a
          href={directionsUrl(station.latitude, station.longitude, displayName)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => event.stopPropagation()}
          className="inline-flex h-11 items-center justify-center rounded-lg border border-border text-sm font-medium"
        >
          <MapPinned className="mr-1 h-4 w-4" />
          Directions
        </a>
        <Link
          to="/stations/$slug"
          params={{ slug: String(station.id) }}
          search={appSearch({
            station: station.id,
            lat: station.latitude,
            lng: station.longitude,
          })}
          onClick={(event) => event.stopPropagation()}
          className="inline-flex h-11 items-center justify-center rounded-lg border border-border text-sm font-medium"
        >
          Details
        </Link>
      </div>
    </article>
  );
};
