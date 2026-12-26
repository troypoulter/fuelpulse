import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowLeft, MapPinned } from "lucide-react";
import { fetchStationDetails } from "@/src/server/fuel";
import { RouteErrorState } from "@/src/components/error-state";
import { StationMapPanel } from "@/src/components/station-map-panel";
import { formatDistanceToNow } from "date-fns";
import { LAST_SEARCH_STORAGE_KEY, SYDNEY_SEARCH } from "@/lib/search-defaults";
import { directionsUrl } from "@/lib/directions";
import { Badge } from "@/components/ui/badge";
import { BrandLogo } from "@/src/components/brand-logo";
import { StationHours } from "@/src/components/station-hours";
import { filterLiveFuelPrices } from "@/lib/price-freshness";

export const Route = createFileRoute("/stations/$slug")({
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
    const livePrices = station ? filterLiveFuelPrices(station.prices) : [];
    const description = station
      ? `Today's fuel prices for ${station.name}: ${livePrices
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
  errorComponent: RouteErrorState,
});

function StationPage() {
  const { station, slug } = Route.useLoaderData();
  const router = useRouter();

  const goBackToSearch = () => {
    const stored = sessionStorage.getItem(LAST_SEARCH_STORAGE_KEY);
    if (stored) {
      router.history.push(`/search${stored}`);
      return;
    }
    if (window.history.length > 1) {
      router.history.back();
      return;
    }
    void router.navigate({ to: "/search", search: SYDNEY_SEARCH });
  };

  if (!station) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border bg-white p-6 text-center shadow-sm">
        <h1 className="text-2xl font-semibold">Station {slug} not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          That station is not in the current Fuel Pulse listings.
        </p>
        <Button className="mt-4" asChild>
          <Link to="/search" search={SYDNEY_SEARCH}>
            Back to search
          </Link>
        </Button>
      </div>
    );
  }

  const livePrices = filterLiveFuelPrices(station.prices);

  const latestUpdate = livePrices
    .map((price) => price.lastUpdatedUTC)
    .filter(Boolean)
    .sort()
    .at(-1);

  const featuredPrice =
    livePrices.find((price) => price.fuelType === "E10") ?? livePrices[0];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <button
        type="button"
        onClick={goBackToSearch}
        className="inline-flex items-center text-sm font-medium text-foreground hover:underline"
      >
        <ArrowLeft className="mr-1 h-4 w-4" />
        Back to search
      </button>
      <div className="rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <BrandLogo brand={station.brand} name={station.name} size={32} />
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted-foreground">{station.brand}</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">{station.name}</h1>
            <p className="mt-2 text-muted-foreground">{station.address}</p>
            <StationHours
              openingHours={station.openingHours}
              is24Hours={station.is24Hours}
              state={station.state}
            />
          </div>
        </div>
        {latestUpdate ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Prices updated {formatDistanceToNow(new Date(latestUpdate))} ago
          </p>
        ) : null}
        {station.priceDelayHours > 0 ? (
          <Badge className="mt-2" variant="secondary">
            {station.priceDelayHours}h delayed
          </Badge>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild>
            <a
              href={directionsUrl(station.latitude, station.longitude, station.name)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MapPinned className="mr-1 h-4 w-4" />
              Get Directions
            </a>
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b px-5 py-3 text-sm font-semibold">
          Station location
        </div>
        <div className="h-56">
          <StationMapPanel
            stations={
              featuredPrice
                ? [
                    {
                      ...station,
                      distance: 0,
                      price: featuredPrice.price,
                    },
                  ]
                : []
            }
            origin={{ lat: station.latitude, lng: station.longitude }}
            lowestPrice={featuredPrice?.price ?? 0}
            className="h-full rounded-none"
          />
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="text-lg font-medium">Today&apos;s fuel prices</h2>
        <div className="mt-3 divide-y divide-border">
          {livePrices.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">
              No live fuel prices in the last 30 days.
            </p>
          ) : (
            livePrices.map((price) => (
              <div
                key={price.fuelType}
                className="flex items-center justify-between py-3"
              >
                <span className="font-medium">{price.fuelType}</span>
                <span className="font-mono text-lg font-semibold tabular-nums">
                  {price.price.toFixed(1)}c
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
