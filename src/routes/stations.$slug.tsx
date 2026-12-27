import { createFileRoute } from "@tanstack/react-router";
import { FuelMapApp } from "@/src/components/fuel-map-app";
import { RouteErrorState } from "@/src/components/error-state";
import { fetchStationDetails } from "@/src/server/fuel";
import { appUrlRouteSearchConfig } from "@/lib/app-url-router-search";
import { filterLiveFuelPrices } from "@/lib/price-freshness";
import { formatStationAddress, formatStationName } from "@/lib/brands";
import { parseAppUrlSearch, type AppUrlState } from "@/lib/url-state";
import { stationPageHead } from "@/lib/seo";

export const Route = createFileRoute("/stations/$slug")({
  ...appUrlRouteSearchConfig,
  loader: async ({ params }) => {
    const id = Number.parseFloat(params.slug ?? "0");
    const station = Number.isFinite(id)
      ? await fetchStationDetails({ data: { id } })
      : undefined;
    return {
      station: station
        ? { ...station, prices: filterLiveFuelPrices(station.prices) }
        : undefined,
      slug: params.slug,
    };
  },
  head: ({ loaderData }) => {
    const station = loaderData?.station;
    if (!station) {
      return {
        meta: [
          { title: "Station not found | FuelPulse" },
          {
            name: "description",
            content: "This fuel station is not listed on FuelPulse.",
          },
          { name: "robots", content: "noindex, follow" },
        ],
      };
    }
    return stationPageHead({ station, slug: loaderData?.slug ?? String(station.id) });
  },
  component: StationPage,
  errorComponent: RouteErrorState,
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

function StationPage() {
  const { station, slug } = Route.useLoaderData();
  const search = Route.useSearch();
  const routeTarget = { to: "/stations/$slug" as const, slug };

  if (!station) {
    return (
      <>
        <h1 className="sr-only">Station {slug} not found</h1>
        <FuelMapApp
          urlState={search}
          routeTarget={{ to: "/" }}
        />
      </>
    );
  }

  const displayName = formatStationName(station.name);
  const urlState = stationUrlState(search, station);

  return (
    <>
      <h1 className="sr-only">{displayName} — live fuel prices</h1>
      <FuelMapApp urlState={urlState} routeTarget={routeTarget} />
    </>
  );
}