import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { MapPinned } from "lucide-react";
import { fetchStationDetails } from "@/src/server/fuel";

export const Route = createFileRoute("/stations/$slug")({
  loader: async ({ params }) => {
    const id = Number.parseFloat(params.slug ?? "0");
    const station = Number.isFinite(id)
      ? await fetchStationDetails({ data: { id } })
      : undefined;
    return { station, slug: params.slug };
  },
  head: ({ loaderData }) => {
    const station = loaderData?.station;
    const description = station
      ? `Today's fuel prices for ${station.name}: ${station.prices
          .map((price) => `${price.fuelType}: ${price.price.toFixed(1)}`)
          .join(", ")}`
      : "";

    return {
      meta: [
        { title: station ? `${station.name} - Fuel Pulse` : "Fuel Pulse" },
        { name: "description", content: description },
      ],
    };
  },
  component: StationPage,
});

function StationPage() {
  const { station, slug } = Route.useLoaderData();

  if (!station) {
    return (
      <div>
        <h1>Station {slug} not found</h1>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start bg-white p-6 rounded-xl shadow-xl">
      <h1 className="text-4xl font-bold tracking-tight">{station.name}</h1>
      <div className="flex flex-row mt-2 gap-x-2 items-center">
        <Button variant="default" size="sm" asChild>
          <a
            href={`https://maps.google.com/?saddr=Current+Location&daddr=${encodeURIComponent(
              station.address,
            )}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MapPinned className="mr-1 h-4 w-4" />
            Get Directions
          </a>
        </Button>
        <p className="text-base">{station.address}</p>
      </div>
      <div className="text-lg font-semibold mt-4 mb-2">
        Today's Fuel Prices
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Fuel Type</TableHead>
            <TableHead>Per Litre</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {station.prices.map((price) => (
            <TableRow key={price.fuelType}>
              <TableCell className="font-semibold">{price.fuelType}</TableCell>
              <TableCell>{price.price}c/L</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
