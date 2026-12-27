import { createFileRoute } from "@tanstack/react-router";
import { FuelMapApp } from "@/src/components/fuel-map-app";
import { parseAppUrlSearch } from "@/lib/url-state";

export const Route = createFileRoute("/")({
  validateSearch: parseAppUrlSearch,
  component: Home,
  head: () => ({
    meta: [{ title: "Fuel Pulse" }],
  }),
});

function Home() {
  const urlState = Route.useSearch();
  return <FuelMapApp urlState={urlState} routePath="/" />;
}
