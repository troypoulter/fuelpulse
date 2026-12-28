import { createFileRoute } from "@tanstack/react-router";
import { FuelMapApp } from "@/src/components/fuel-map-app";
import { appUrlRouteSearchConfig } from "@/lib/app-url-router-search";
import { homePageHead } from "@/lib/seo";
import { fetchStationCount } from "@/src/server/fuel";

export const Route = createFileRoute("/")({
  ...appUrlRouteSearchConfig,
  loader: async () => ({
    stationCount: await fetchStationCount(),
  }),
  head: ({ loaderData }) => homePageHead(loaderData?.stationCount ?? 0),
  component: Home,
});

function Home() {
  const urlState = Route.useSearch();
  return (
    <>
      <h1 className="sr-only">
        Live Australian fuel prices — find the cheapest petrol, diesel and LPG near you
      </h1>
      <FuelMapApp urlState={urlState} routeTarget={{ to: "/" }} />
    </>
  );
}
