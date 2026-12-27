import { createFileRoute } from "@tanstack/react-router";
import { FuelMapApp } from "@/src/components/fuel-map-app";
import { RouteErrorState } from "@/src/components/error-state";
import { LAST_SEARCH_STORAGE_KEY } from "@/lib/search-defaults";
import { searchPageHead } from "@/lib/seo";
import { useEffect } from "react";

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
  head: ({ match }) =>
    searchPageHead(match.search as unknown as Record<string, unknown>),
  component: SearchPage,
  errorComponent: RouteErrorState,
});

function SearchPage() {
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

  const place =
    typeof search.location === "string" && search.location.length > 0
      ? search.location
      : "your area";

  return (
    <>
      <h1 className="sr-only">Search live fuel prices near {place}</h1>
      <FuelMapApp initialSearch={search} />
    </>
  );
}
