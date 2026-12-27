import { useEffect, useLayoutEffect } from "react";
import {
  createFileRoute,
  Link,
  notFound,
  redirect,
  useNavigate,
} from "@tanstack/react-router";
import { ArrowLeft, MapPinOff } from "lucide-react";
import { FuelMapApp } from "@/src/components/fuel-map-app";
import { RouteErrorState } from "@/src/components/error-state";
import { StatusPanel } from "@/src/components/status-panel";
import { fetchStationDetails } from "@/src/server/fuel";
import {
  appUrlRouteSearchConfig,
  stringifyAppUrlLocationSearch,
  validateAppUrlSearch,
} from "@/lib/app-url-router-search";
import { filterLiveFuelPrices } from "@/lib/price-freshness";
import { formatStationAddress, formatStationName } from "@/lib/brands";
import {
  parseStationSlugParam,
  seedStationPageHistory,
} from "@/lib/station-slug";
import {
  serializeAppUrlSearch,
  parseAppUrlSearch,
  appSearch,
  type AppUrlState,
} from "@/lib/url-state";
import { stationPageHead, stationNotFoundHead } from "@/lib/seo";

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "isNotFound" in error &&
    (error as { isNotFound?: boolean }).isNotFound === true
  );
}

export const Route = createFileRoute("/stations/$slug")({
  ...appUrlRouteSearchConfig,
  loader: async ({ params, location }) => {
    const id = parseStationSlugParam(params.slug ?? "");
    if (id === null) {
      throw notFound();
    }
    const canonicalSlug = String(id);
    if (params.slug !== canonicalSlug) {
      throw redirect({
        to: "/stations/$slug",
        params: { slug: canonicalSlug },
        search: validateAppUrlSearch(
          location.search as Record<string, unknown>,
        ),
        statusCode: 301,
      });
    }
    try {
      const station = await fetchStationDetails({ data: { id } });
      if (!station) {
        throw notFound();
      }
      return {
        station: {
          ...station,
          prices: filterLiveFuelPrices(station.prices),
        },
        slug: canonicalSlug,
      };
    } catch (error) {
      if (isNotFoundError(error)) {
        throw error;
      }
      return { station: undefined, slug: canonicalSlug };
    }
  },
  head: ({ loaderData }) => {
    const station = loaderData?.station;
    if (!station) {
      return stationNotFoundHead();
    }
    return stationPageHead({
      station,
      slug: loaderData?.slug ?? String(station.id),
    });
  },
  component: StationPage,
  errorComponent: RouteErrorState,
  notFoundComponent: StationNotFound,
});

function stationUrlState(
  search: AppUrlState,
  station: NonNullable<ReturnType<typeof Route.useLoaderData>["station"]>,
): AppUrlState {
  const address = formatStationAddress(station.address);
  return parseAppUrlSearch({
    ...search,
    station: station.id,
    lat: search.lat ?? station.latitude,
    lng: search.lng ?? station.longitude,
    q: search.q ?? address,
    tab: search.tab === "saved" ? search.tab : "map",
  });
}

function parentSearchHref(
  search: AppUrlState,
  station: { latitude: number; longitude: number; address: string },
): string {
  const withoutStation = parseAppUrlSearch({
    ...search,
    station: undefined,
    lat: search.lat ?? station.latitude,
    lng: search.lng ?? station.longitude,
    q: search.q ?? formatStationAddress(station.address),
  });
  return `/search${stringifyAppUrlLocationSearch(serializeAppUrlSearch(withoutStation))}`;
}

function parentSearchFromHref(parentHref: string): AppUrlState {
  const parentUrl = new URL(parentHref, "http://local");
  return parseAppUrlSearch(
    Object.fromEntries(parentUrl.searchParams.entries()),
  );
}

function StationPage() {
  const { station, slug } = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const routeTarget = { to: "/stations/$slug" as const, slug };
  const parentHref = station ? parentSearchHref(search, station) : null;

  useLayoutEffect(() => {
    if (!parentHref) return;
    seedStationPageHistory(parentHref);
  }, [parentHref]);

  useEffect(() => {
    if (!parentHref) return;
    const parentSearch = parentSearchFromHref(parentHref);
    const onPop = () => {
      window.requestAnimationFrame(() => {
        const onStationPath = window.location.pathname.startsWith("/stations/");
        const params = new URLSearchParams(window.location.search);
        if (onStationPath && params.get("station") == null) {
          void navigate({ to: "/search", search: parentSearch, replace: true });
        }
      });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [navigate, parentHref]);

  if (!station) {
    const stationId = parseStationSlugParam(slug);
    const offlineState =
      stationId != null
        ? parseAppUrlSearch({
            ...search,
            station: stationId,
            tab: search.tab === "saved" ? search.tab : "map",
          })
        : search;
    return (
      <>
        <h1 className="sr-only">Station {slug}</h1>
        <FuelMapApp
          urlState={offlineState}
          routeTarget={stationId != null ? routeTarget : { to: "/" }}
        />
      </>
    );
  }

  const urlState = stationUrlState(search, station);
  const displayName = formatStationName(station.name);

  return (
    <>
      <h1 className="sr-only">{displayName} — live fuel prices</h1>
      <FuelMapApp urlState={urlState} routeTarget={routeTarget} />
    </>
  );
}

function StationNotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <StatusPanel
        icon={MapPinOff}
        title="Station not found"
        description="That station is not listed on FuelPulse."
        testId="station-not-found"
      >
        <Link
          to="/search"
          search={appSearch()}
          className="inline-flex min-h-11 items-center text-sm font-medium"
        >
          <ArrowLeft className="mr-1 h-4 w-4" />
          Back to search
        </Link>
      </StatusPanel>
    </div>
  );
}