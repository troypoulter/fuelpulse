import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Expand, Info, MapPinned, Shrink } from "lucide-react";
import { StationCard } from "@/src/components/station-card";
import { StationMapPanel } from "@/src/components/station-map-panel";
import { Button } from "@/components/ui/button";
import type { StationWithPricesAndDistance } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import {
  LAST_SEARCH_STORAGE_KEY,
  nearbyLocationPhrase,
} from "@/lib/search-defaults";
import { formatStationAddress, formatStationName } from "@/lib/brands";
import {
  pickBestNearbySearchStation,
  stationFuelFreshness,
} from "@/lib/home-display";
import { stationPumpPrice } from "@/lib/search-local";
import { appSearch } from "@/lib/url-state";

type ReadySearch = {
  lat: number;
  lng: number;
  fuelType: string;
  tankSize: number;
  location?: string;
  stations: StationWithPricesAndDistance[];
};

export function SearchResultsView({ data }: { data: ReadySearch }) {
  const [view, setView] = useState<"list" | "map">("list");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [mapExpanded, setMapExpanded] = useState(false);

  const cheapestNearby = pickBestNearbySearchStation(data.stations, data.fuelType);
  const lowestPrice =
    stationPumpPrice(cheapestNearby ?? data.stations[0]!, data.fuelType) ?? Infinity;

  const mapStations = useMemo(
    () =>
      data.stations.flatMap((station) => {
        const price = station.prices.find(
          (entry) => entry.fuelType === data.fuelType,
        )?.price;
        return price === undefined
          ? []
          : [
              {
                ...station,
                price,
                freshnessTier: stationFuelFreshness(station, data.fuelType).tier,
              },
            ];
      }),
    [data.fuelType, data.stations],
  );

  const selectedStation =
    mapStations.find((station) => station.id === selectedId) ?? null;

  useEffect(() => {
    sessionStorage.setItem(LAST_SEARCH_STORAGE_KEY, window.location.search);
  }, [data.lat, data.lng, data.fuelType, data.tankSize, data.location]);

  const locationLabel = nearbyLocationPhrase(data.location);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Showing {data.fuelType} prices near{" "}
          <span className="font-semibold text-foreground">{locationLabel}</span>
        </p>
        <div className="sticky top-[72px] z-20 flex items-center gap-2 lg:hidden">
          <div className="grid w-full grid-cols-2 rounded-full border bg-white p-1 shadow-sm">
            <button
              type="button"
              className={cn(
                "rounded-full px-4 py-2 text-sm font-semibold",
                view === "list" ? "bg-[#007DFC] text-white" : "text-slate-600",
              )}
              onClick={() => setView("list")}
            >
              List
            </button>
            <button
              type="button"
              className={cn(
                "rounded-full px-4 py-2 text-sm font-semibold",
                view === "map" ? "bg-[#007DFC] text-white" : "text-slate-600",
              )}
              onClick={() => setView("map")}
            >
              Map
            </button>
          </div>
        </div>
      </div>

      <div
        className={cn(
          "lg:grid lg:gap-4",
          mapExpanded
            ? "lg:grid-cols-1"
            : "lg:grid-cols-[minmax(0,1fr)_minmax(340px,42%)]",
        )}
      >
        <div
          className={cn(
            "flex flex-col gap-3",
            view === "map" && "hidden lg:flex",
            mapExpanded && "lg:hidden",
          )}
        >
          {data.stations.map((station) => (
            <StationCard
              key={station.id}
              station={station}
              primaryFuelType={data.fuelType}
              cheapestNearbyId={cheapestNearby?.id ?? null}
              tankSize={data.tankSize}
              nearbyAverage={
                data.stations.length
                  ? data.stations.reduce((sum, row) => {
                      const price =
                        row.prices.find((entry) => entry.fuelType === data.fuelType)
                          ?.price ?? 0;
                      return sum + price;
                    }, 0) / data.stations.length
                  : undefined
              }
              closestDistanceKm={data.stations.reduce(
                (closest, row) => Math.min(closest, row.distance),
                Infinity,
              )}
              selected={station.id === selectedId || station.id === hoveredId}
              onHover={setHoveredId}
              onSelect={setSelectedId}
            />
          ))}
        </div>

        <div
          className={cn(
            "relative",
            view === "list" && "hidden lg:flex",
            "lg:sticky lg:top-[80px] lg:h-[min(620px,calc(100dvh-280px))] lg:flex-col",
            view === "map" &&
              "flex h-[min(420px,calc(100dvh-430px))] min-h-[300px] flex-col",
          )}
        >
          <div className="mb-2 hidden justify-end lg:flex">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMapExpanded((open) => !open)}
            >
              {mapExpanded ? (
                <>
                  <Shrink className="mr-1 h-4 w-4" /> Split view
                </>
              ) : (
                <>
                  <Expand className="mr-1 h-4 w-4" /> Expand map
                </>
              )}
            </Button>
          </div>
          <StationMapPanel
            stations={mapStations}
            origin={{ lat: data.lat, lng: data.lng }}
            lowestPrice={lowestPrice}
            selectedId={selectedId}
            hoveredId={hoveredId}
            onSelect={setSelectedId}
            onHover={setHoveredId}
            className="h-full min-h-0 flex-1"
          />
          {selectedStation ? (
            <div className="absolute inset-x-2 bottom-2 z-10 rounded-2xl border bg-white p-3 shadow-lg lg:inset-x-3 lg:bottom-3 lg:p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold">
                    {formatStationName(selectedStation.name)}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {formatStationAddress(selectedStation.address)}
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold">
                  {selectedStation.distance.toFixed(1)} km
                </span>
              </div>
              <div className="mt-2 flex items-end justify-between">
                <div>
                  <div className="text-xl font-bold">
                    {((selectedStation.price / 100) * data.tankSize).toLocaleString(
                      "en-AU",
                      { style: "currency", currency: "AUD" },
                    )}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {selectedStation.price.toFixed(1)}c/L · {data.tankSize}L
                  </div>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Button variant="outline" size="sm" asChild>
                  <a
                    href={`https://maps.google.com/?saddr=Current+Location&daddr=${encodeURIComponent(selectedStation.address)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MapPinned className="mr-1 h-4 w-4" />
                    Directions
                  </a>
                </Button>
                <Button size="sm" asChild>
                  <Link
                    to="/stations/$slug"
                    params={{ slug: String(selectedStation.id) }}
                    search={appSearch({
                      station: selectedStation.id,
                      lat: selectedStation.latitude,
                      lng: selectedStation.longitude,
                    })}
                  >
                    <Info className="mr-1 h-4 w-4" />
                    Details
                  </Link>
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
