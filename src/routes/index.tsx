import { createFileRoute } from "@tanstack/react-router";
import { FuelMapApp } from "@/src/components/fuel-map-app";
import { homePageHead } from "@/lib/seo";
import { getCachedStationCount } from "@/lib/snapshot";

export const Route = createFileRoute("/")({
  loader: async () => ({
    stationCount: await getCachedStationCount(),
  }),
  head: ({ loaderData }) => homePageHead(loaderData?.stationCount ?? 0),
  component: Home,
});

function Home() {
  return (
    <>
      <h1 className="sr-only">
        Live Australian fuel prices — find the cheapest petrol, diesel and LPG near you
      </h1>
      <FuelMapApp />
    </>
  );
}