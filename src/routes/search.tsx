import { createFileRoute } from "@tanstack/react-router";
import { SearchInputs } from "@/src/components/search-inputs";
import { SearchLoading } from "@/src/components/search-loading";
import { SearchResultsView } from "@/src/components/search-results-view";
import { EmptySearchState } from "@/src/components/empty-search-state";
import { RouteErrorState } from "@/src/components/error-state";
import { fetchSearchResults } from "@/src/server/fuel";
import { isOutsideNsw } from "@/lib/geo";
import type { StationWithPricesAndDistance } from "@/lib/db/schema";
import {
  DEFAULT_SEARCH_FILTERS,
  LAST_SEARCH_STORAGE_KEY,
} from "@/lib/search-defaults";
import { useEffect } from "react";

type SearchLoaderData =
  | { status: "idle" }
  | {
      status: "ready";
      lat: number;
      lng: number;
      fuelType: string;
      tankSize: number;
      location?: string;
      stations: StationWithPricesAndDistance[];
    };

type SearchParams = {
  lat?: number;
  long?: number;
  fuelType?: string;
  radius?: number;
  tankSize?: number;
  sortBy?: string;
  location?: string;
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
    location: asSearchString(search.location),
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }): Promise<SearchLoaderData> => {
    const lat = deps.lat;
    const lng = deps.long;
    const radiusKm = deps.radius ?? DEFAULT_SEARCH_FILTERS.radius;
    const tankSize = deps.tankSize ?? DEFAULT_SEARCH_FILTERS.tankSize;
    const fuelType = deps.fuelType ?? DEFAULT_SEARCH_FILTERS.fuelType;
    const sortBy = deps.sortBy ?? DEFAULT_SEARCH_FILTERS.sortBy;

    if (lat === undefined || lng === undefined) {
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
      location: deps.location,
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
  errorComponent: RouteErrorState,
});

function SearchLayoutPending() {
  return (
    <div className="flex flex-col gap-y-4">
      <SearchInputs />
      <SearchLoading />
    </div>
  );
}

function SearchPage() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();

  useEffect(() => {
    if (search.lat !== undefined && search.long !== undefined) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(search)) {
        if (value !== undefined) {
          params.set(key, String(value));
        }
      }
      sessionStorage.setItem(LAST_SEARCH_STORAGE_KEY, `?${params.toString()}`);
    }
  }, [search]);

  return (
    <div className="flex flex-col gap-y-4">
      <SearchInputs />
      <SearchResults data={data} />
    </div>
  );
}

function SearchResults({ data }: { data: SearchLoaderData }) {
  if (data.status === "idle") {
    return (
      <div className="rounded-2xl border bg-white px-5 py-10 text-center shadow-sm">
        <h2 className="text-xl font-semibold">Search a suburb or postcode</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Enter an Australian suburb or postcode, or use your location to compare
          nearby fuel prices.
        </p>
      </div>
    );
  }

  if (data.stations.length === 0) {
    return (
      <EmptySearchState
        outsideNsw={isOutsideNsw(data.lat, data.lng)}
        locationLabel={data.location}
      />
    );
  }

  return <SearchResultsView data={data} />;
}
