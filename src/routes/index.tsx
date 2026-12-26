import { createFileRoute, getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  PageHeader,
  PageHeaderDescription,
  PageHeaderHeading,
} from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { HelpCircle, Loader2, LocateFixed } from "lucide-react";
import { SuburbSearch } from "@/src/components/suburb-search";
import {
  POPULAR_NSW_SEARCHES,
  resolvePopularSearch,
} from "@/lib/postcodes";
import { DEFAULT_SEARCH_FILTERS } from "@/lib/search-defaults";

const rootRouteApi = getRouteApi("__root__");

export const Route = createFileRoute("/")({
  component: Home,
  head: () => ({
    meta: [{ title: "Fuel Pulse" }],
  }),
});

function Home() {
  const { stationCount: totalStations } = rootRouteApi.useLoaderData();
  const navigate = useNavigate();
  const [locating, setLocating] = useState(false);

  const goToSearch = (lat: number, lng: number, location?: string) => {
    void navigate({
      to: "/search",
      search: {
        lat,
        long: lng,
        location,
        ...DEFAULT_SEARCH_FILTERS,
      },
    });
  };

  const useMyLocation = () => {
    setLocating(true);
    if (!navigator.geolocation) {
      setLocating(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        goToSearch(
          position.coords.latitude,
          position.coords.longitude,
          "Near you",
        );
      },
      () => {
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 },
    );
  };

  return (
    <div className="pb-8">
      <PageHeader className="max-w-3xl py-6 md:py-10">
        <PageHeaderHeading className="text-3xl md:text-5xl">
          Find the cheapest fuel near you
        </PageHeaderHeading>
        <PageHeaderDescription>
          Compare live prices across {totalStations.toLocaleString()} stations.
          Search a suburb or postcode, or use your location.
        </PageHeaderDescription>
        <div className="mt-4 flex w-full max-w-2xl flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <SuburbSearch
              onSelect={(match) =>
                goToSearch(match.lat, match.lng, match.label)
              }
            />
            <Button
              type="button"
              variant="outline"
              className="h-12 shrink-0 rounded-xl"
              disabled={locating}
              onClick={useMyLocation}
            >
              {locating ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <LocateFixed className="mr-1 h-4 w-4" />
              )}
              Use my location
            </Button>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {POPULAR_NSW_SEARCHES.map((item) => {
              const match = resolvePopularSearch(item.query);
              if (!match) return null;
              return (
                <Link
                  key={item.label}
                  to="/search"
                  search={{
                    lat: match.lat,
                    long: match.lng,
                    location: match.label,
                    ...DEFAULT_SEARCH_FILTERS,
                  }}
                  className="rounded-full border bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:border-[#007DFC] hover:text-[#007DFC]"
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      </PageHeader>
      <div className="flex flex-col items-center justify-center space-y-4">
        <h3 className="text-2xl font-semibold tracking-tight text-center">
          Currently supported states and territories
        </h3>
        <img
          src="/australia_coverage.png"
          alt="Australia Coverage"
          width={450}
          height={450}
          className="h-auto w-full max-w-[360px]"
        />
        <div className="flex space-x-4">
          <div className="text-emerald-500 text-lg tracking-tight font-bold">
            Supported
          </div>
          <div className="text-orange-500 text-lg tracking-tight font-bold">
            Coming Soon
          </div>
          <div className="text-red-500 text-lg tracking-tight font-bold">
            Not Supported
          </div>
        </div>
        <Alert className="max-w-lg">
          <HelpCircle className="h-4 w-4" />
          <AlertTitle>Why is Victoria not supported?</AlertTitle>
          <AlertDescription>
            Victoria does not provide a public API for fuel prices, unlike the
            other states and territories.
          </AlertDescription>
        </Alert>
      </div>
    </div>
  );
}
