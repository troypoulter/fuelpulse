import { createFileRoute } from "@tanstack/react-router";
import { FuelMapApp } from "@/src/components/fuel-map-app";
import { RouteErrorState } from "@/src/components/error-state";
import { LAST_SEARCH_STORAGE_KEY } from "@/lib/search-defaults";
import { searchPageHead } from "@/lib/seo";
import { parseAppUrlSearch, serializeAppUrlSearch } from "@/lib/url-state";
import { useEffect } from "react";

export const Route = createFileRoute("/search")({
  validateSearch: parseAppUrlSearch,
  head: ({ match }) =>
    searchPageHead(match.search as unknown as Record<string, unknown>),
  component: SearchPage,
  errorComponent: RouteErrorState,
});

function SearchPage() {
  const search = Route.useSearch();

  useEffect(() => {
    if (search.lat !== undefined && search.lng !== undefined) {
      const serialized = serializeAppUrlSearch(search);
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(serialized)) {
        if (value !== undefined) params.set(key, String(value));
      }
      sessionStorage.setItem(LAST_SEARCH_STORAGE_KEY, `?${params.toString()}`);
    }
  }, [search]);

  const place = search.q ?? search.area ?? "your area";

  return (
    <>
      <h1 className="sr-only">Search live fuel prices near {place}</h1>
      <FuelMapApp urlState={search} routePath="/search" />
    </>
  );
}