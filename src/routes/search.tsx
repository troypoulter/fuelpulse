import { createFileRoute, Link } from "@tanstack/react-router";
import { SearchInputs } from "@/src/components/search-inputs";
import { StationCard } from "@/src/components/station-card";
import { SearchLoading } from "@/src/components/search-loading";
import { Separator } from "@/components/ui/separator";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Navigation } from "lucide-react";
import { fetchSearchResults } from "@/src/server/fuel";
import { isOutsideNsw } from "@/lib/geo";
import type { StationWithPricesAndDistance } from "@/lib/db/schema";

type SearchLoaderData =
  | { status: "idle" }
  | {
      status: "ready";
      lat: number;
      lng: number;
      fuelType: string;
      tankSize: number;
      stations: StationWithPricesAndDistance[];
    };

type SearchParams = {
  lat?: number;
  long?: number;
  fuelType?: string;
  radius?: number;
  tankSize?: number;
  sortBy?: string;
};

function asSearchNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.length > 0) {
    const parsed = Number.parseFloat(value.replaceAll('"', ""));
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function asSearchString(value: unknown): string | undefined {
  if (typeof value === "string" && value.length > 0) {
    return value.replaceAll('"', "");
  }
  return undefined;
}

export const Route = createFileRoute("/search")({
  validateSearch: (search: Record<string, unknown>): SearchParams => ({
    lat: asSearchNumber(search.lat),
    long: asSearchNumber(search.long),
    fuelType: asSearchString(search.fuelType),
    radius: asSearchNumber(search.radius),
    tankSize: asSearchNumber(search.tankSize),
    sortBy: asSearchString(search.sortBy),
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }): Promise<SearchLoaderData> => {
    const lat = deps.lat;
    const lng = deps.long;
    const radiusKm = deps.radius ?? 0;
    const tankSize = deps.tankSize ?? 0;
    const fuelType = deps.fuelType;
    const sortBy = deps.sortBy;

    if (
      lat === undefined ||
      lng === undefined ||
      !fuelType ||
      !radiusKm ||
      !tankSize ||
      !sortBy
    ) {
      return { status: "idle" as const };
    }

    const stations = await fetchSearchResults({
      data: { lat, lng, radiusKm, fuelType, sortBy },
    });

    return {
      status: "ready" as const,
      lat,
      lng,
      fuelType,
      tankSize,
      stations,
    };
  },
  head: () => ({
    meta: [
      { title: "Search - Fuel Pulse" },
      {
        name: "description",
        content:
          "Search and apply filters to find the best fuel price in Australia",
      },
    ],
  }),
  component: SearchPage,
  pendingComponent: SearchLayoutPending,
});

function SearchLayoutPending() {
  return (
    <div className="flex flex-col gap-y-4">
      <SearchInputs />
      <Separator />
      <SearchLoading />
    </div>
  );
}

function SearchPage() {
  const data = Route.useLoaderData();

  return (
    <div className="flex flex-col gap-y-4">
      <SearchInputs />
      <Separator />
      <SearchResults data={data} />
    </div>
  );
}

function SearchResults({
  data,
}: {
  data: SearchLoaderData;
}) {
  if (data.status === "idle") {
    return <SearchLoading />;
  }

  if (data.stations.length === 0) {
    const outside = isOutsideNsw(data.lat, data.lng);
    return (
      <div className="flex flex-col items-center justify-center gap-y-4 h-full">
        <div className="flex flex-col gap-y-2 text-center">
          <h2 className="text-2xl font-bold">No fuel stations found</h2>
          <p className="text-gray-500 mx-auto flex max-w-[980px] flex-col items-center text-balance">
            {outside
              ? "You are likely outside of New South Wales, Australia, which is currently the only area supported. You can click the button below to check out fuel prices in Sydney to see what it looks like!"
              : "Try increasing the search radius. You can click the button below to check out fuel prices in Sydney to see what it looks like!"}
          </p>
          <Link
            to="/search"
            search={{
              lat: -33.8930404,
              long: 151.2765367,
              fuelType: "E10",
              radius: 5,
              tankSize: 30,
              sortBy: "price",
            }}
            className={cn(buttonVariants())}
          >
            <Navigation className="mr-1 h-4 w-4" /> Check out fuel prices in
            Sydney
          </Link>
        </div>
      </div>
    );
  }

  const lowestPrice = data.stations.reduce((lowest, station) => {
    const stationPrice =
      station.prices.find((price) => price.fuelType === data.fuelType)?.price ??
      Infinity;
    return stationPrice < lowest ? stationPrice : lowest;
  }, Infinity);

  return (
    <div className="grid gap-2 md:gap-4 grid-cols-1 md:grid-cols-3 lg:grid-cols-4">
      {data.stations.map((station) => (
        <StationCard
          key={station.id}
          station={station}
          primaryFuelType={data.fuelType}
          lowestPrice={lowestPrice}
          tankSize={data.tankSize}
        />
      ))}
    </div>
  );
}
