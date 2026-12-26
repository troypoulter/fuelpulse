import { createFileRoute } from "@tanstack/react-router";
import { FuelMapApp } from "@/src/components/fuel-map-app";

export const Route = createFileRoute("/")({
  component: Home,
  head: () => ({
    meta: [{ title: "Fuel Pulse" }],
  }),
});

function Home() {
  return <FuelMapApp />;
}
