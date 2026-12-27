import { createFileRoute, redirect } from "@tanstack/react-router";
import { FuelMapApp } from "@/src/components/fuel-map-app";
import { RouteErrorState } from "@/src/components/error-state";
import { LAST_SEARCH_STORAGE_KEY } from "@/lib/search-defaults";
import { appUrlRouteSearchConfig } from "@/lib/app-url-router-search";
import { searchPageHead } from "@/lib/seo";
import { appSearch, parseAppUrlSearch, serializeAppUrlSearch } from "@/lib/url-state";
import { useEffect } from "react";

export const Route = createFileRoute("/search")({
  ...appUrlRouteSearchConfig,
  beforeLoad: ({ search }) => {
    const normalized = serializeAppUrlSearch(parseAppUrlSearch(search));
    if (Object.keys(normalized).length === 0) {
      throw redirect({ to: "/", search: appSearch(), statusCode: 301 });
    }
  },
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
      <FuelMapApp urlState={search} routeTarget={{ to: "/search" }} />
    </>
  );
}