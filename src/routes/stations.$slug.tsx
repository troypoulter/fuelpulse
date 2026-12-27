import { useEffect, useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowLeft, MapPinned, Moon, Sun } from "lucide-react";
import { fetchStationDetails } from "@/src/server/fuel";
import { RouteErrorState } from "@/src/components/error-state";
import { StationMapPanel } from "@/src/components/station-map-panel";
import { formatDistanceToNow } from "date-fns";
import { LAST_SEARCH_STORAGE_KEY } from "@/lib/search-defaults";
import { sydneyAppSearch } from "@/lib/url-state";
import { directionsUrl } from "@/lib/directions";
import { Badge } from "@/components/ui/badge";
import { BrandLogo } from "@/src/components/brand-logo";
import { StationHours } from "@/src/components/station-hours";
import { brandLabel, formatStationAddress, formatStationName } from "@/lib/brands";
import { getFuelFreshness } from "@/lib/fuel-freshness";
import { FuelFreshnessBadge } from "@/src/components/fuel-freshness-badge";
import { readPrefs } from "@/lib/prefs";
import { cycleTheme, resolveTheme } from "@/lib/theme";
import { filterLiveFuelPrices } from "@/lib/price-freshness";
import { TomorrowPricePill } from "@/src/components/tomorrow-price-pill";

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
    const displayName = station ? formatStationName(station.name) : "";
    const livePrices = station ? filterLiveFuelPrices(station.prices) : [];
    const description = station
      ? `Today's fuel prices for ${displayName}: ${livePrices
          .map((price) => `${price.fuelType}: ${price.price.toFixed(1)}`)
          .join(", ")}`
      : "";

    return {
      meta: [
        { title: station ? `${displayName} - Fuel Pulse` : "Fuel Pulse" },
        { name: "description", content: description },
      ],
    };
  },
  component: StationPage,
  errorComponent: RouteErrorState,
});

function readDarkMode(): boolean {
  if (typeof document === "undefined") return false;
  if (document.documentElement.classList.contains("dark")) return true;
  return resolveTheme(readPrefs().theme ?? "system") === "dark";
}

function useResolvedDarkMode(): boolean {
  const [dark, setDark] = useState(readDarkMode);

  useEffect(() => {
    const sync = () => {
      setDark(readDarkMode());
    };
    sync();
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", sync);
    window.addEventListener("storage", sync);
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("storage", sync);
      observer.disconnect();
    };
  }, []);

  return dark;
}

function StationPage() {
  const { station, slug } = Route.useLoaderData();
  const router = useRouter();
  const dark = useResolvedDarkMode();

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
    void router.navigate({ to: "/search", search: sydneyAppSearch() });
  };

  if (!station) {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-3">
        <div className="flex justify-end">
          <button
            type="button"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card"
            onClick={() => {
              cycleTheme();
            }}
            aria-label="Toggle colour theme"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
        <div className="rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <h1 className="text-2xl font-semibold">Station {slug} not found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            That station is not in the current Fuel Pulse listings.
          </p>
          <Button className="mt-4" asChild>
            <Link to="/search" search={sydneyAppSearch()}>
              Back to search
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const displayName = formatStationName(station.name);
  const displayBrand = brandLabel(station.brand, station.name);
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
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={goBackToSearch}
          className="inline-flex min-h-11 items-center text-sm font-medium text-foreground hover:underline"
        >
          <ArrowLeft className="mr-1 h-4 w-4" />
          Back to search
        </button>
        <button
          type="button"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card"
          onClick={() => {
            cycleTheme();
          }}
          aria-label="Toggle colour theme"
        >
          {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
      <div className="rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <BrandLogo brand={station.brand} name={station.name} size={32} />
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted-foreground">{displayBrand}</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">{displayName}</h1>
            <p className="mt-2 text-muted-foreground">{formatStationAddress(station.address)}</p>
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
              href={directionsUrl(station.latitude, station.longitude, displayName)}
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
        <div className="border-b border-border px-5 py-3 text-sm font-semibold">
          Station location
        </div>
        <div
          className="h-56 bg-background"
          data-testid="station-location-map"
        >
          <StationMapPanel
            stations={
              featuredPrice
                ? [
                    {
                      ...station,
                      name: displayName,
                      distance: 0,
                      price: featuredPrice.price,
                    },
                  ]
                : []
            }
            origin={{ lat: station.latitude, lng: station.longitude }}
            lowestPrice={featuredPrice?.price ?? 0}
            selectedId={station.id}
            className="h-full rounded-none"
            dark={dark}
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
            livePrices.map((price) => {
              const freshness = getFuelFreshness(price.lastUpdatedUTC);
              const tomorrowPrice = station.tomorrow?.[price.fuelType];
              return (
                <div
                  key={price.fuelType}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <span className="font-medium">{price.fuelType}</span>
                    <div className="mt-1">
                      <FuelFreshnessBadge freshness={freshness} />
                    </div>
                    {freshness.isStale && freshness.warning ? (
                      <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                        {freshness.warning}
                      </p>
                    ) : null}
                    {station.state === "WA" ? (
                      <TomorrowPricePill
                        today={price.price}
                        tomorrow={tomorrowPrice}
                        includeEffectiveCopy
                      />
                    ) : null}
                  </div>
                  <span className="font-mono text-lg font-semibold tabular-nums">
                    {price.price.toFixed(1)}c
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
