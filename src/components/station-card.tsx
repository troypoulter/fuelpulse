import { formatDistanceToNow } from "date-fns";
import type { StationWithPricesAndDistance } from "@/lib/db/schema";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MapPinned, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";

export const StationCard = ({
  station,
  primaryFuelType,
  lowestPrice,
  tankSize,
  selected = false,
  onHover,
  onSelect,
}: {
  station: StationWithPricesAndDistance;
  primaryFuelType: string;
  lowestPrice: number;
  tankSize: number;
  selected?: boolean;
  onHover?: (id: number | null) => void;
  onSelect?: (id: number) => void;
}) => {
  const primaryFuel = station.prices.find((s) => s.fuelType === primaryFuelType);
  if (!primaryFuel) {
    return null;
  }

  const tankCost = (primaryFuel.price / 100) * tankSize;
  const lowestTankCost =
    lowestPrice !== Infinity ? (lowestPrice / 100) * tankSize : tankCost;
  const savings = tankCost - lowestTankCost;
  const isCheapest = primaryFuel.price === lowestPrice;

  return (
    <article
      className={cn(
        "rounded-2xl border bg-white p-4 shadow-sm transition-shadow",
        isCheapest && "border-emerald-400 ring-1 ring-emerald-200",
        selected && "border-[#007DFC] ring-2 ring-[#007DFC]/20",
      )}
      onMouseEnter={() => onHover?.(station.id)}
      onMouseLeave={() => onHover?.(null)}
      onClick={() => onSelect?.(station.id)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {isCheapest ? (
            <Badge className="mb-2 bg-emerald-600 hover:bg-emerald-600">
              Cheapest nearby
            </Badge>
          ) : null}
          <h3 className="truncate text-base font-semibold tracking-tight">
            {station.name}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {station.brand} · {station.address}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
          {station.distance.toFixed(1)} km
        </span>
      </div>

      <div className="mt-4 flex items-end justify-between gap-3">
        <div>
          <div className="text-2xl font-bold tracking-tight">
            {tankCost.toLocaleString("en-AU", {
              style: "currency",
              currency: "AUD",
            })}
          </div>
          <div className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">
              {primaryFuel.price.toFixed(1)}c/L
            </span>{" "}
            {primaryFuelType} · {tankSize}L tank
          </div>
        </div>
        <div
          className={cn(
            "rounded-full px-2.5 py-1 text-xs font-semibold",
            isCheapest
              ? "bg-emerald-50 text-emerald-700"
              : "bg-amber-50 text-amber-700",
          )}
        >
          {isCheapest ? "Best price" : `+$${savings.toFixed(2)}`}
        </div>
      </div>

      {primaryFuel.lastUpdatedUTC ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Updated {formatDistanceToNow(new Date(primaryFuel.lastUpdatedUTC))} ago
        </p>
      ) : null}

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="outline" size="sm" asChild>
          <a
            href={`https://maps.google.com/?saddr=Current+Location&daddr=${encodeURIComponent(station.address)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => event.stopPropagation()}
          >
            <MapPinned className="mr-1 h-4 w-4" />
            Directions
          </a>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link
            to="/stations/$slug"
            params={{ slug: String(station.id) }}
            onClick={(event) => event.stopPropagation()}
          >
            <Info className="mr-1 h-4 w-4" /> Details
          </Link>
        </Button>
      </div>
    </article>
  );
};
