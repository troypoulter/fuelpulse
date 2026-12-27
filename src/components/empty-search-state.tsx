import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { MapPinned, Navigation } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  loadPostcodes,
  POPULAR_NSW_SEARCHES,
  postcodesReady,
  resolvePopularSearch,
} from "@/lib/postcodes";
import { DEFAULT_SEARCH_FILTERS } from "@/lib/search-defaults";
import { appSearch, sydneyAppSearch } from "@/lib/url-state";
import { analytics } from "@/src/lib/analytics";
import { StatusPanel } from "@/src/components/status-panel";

export function EmptySearchState({
  outsideNsw,
  locationLabel,
}: {
  outsideNsw: boolean;
  locationLabel?: string;
}) {
  const [ready, setReady] = useState(postcodesReady);

  useEffect(() => {
    if (ready) return;
    void loadPostcodes().then(() => setReady(true));
  }, [ready]);

  return (
    <StatusPanel
      icon={MapPinned}
      title={
        outsideNsw
          ? "NSW is currently supported"
          : "No fuel stations found nearby"
      }
      description={
        outsideNsw
          ? `${
              !locationLabel || locationLabel === "Near you"
                ? "Your current location is outside"
                : `${locationLabel} is outside`
            } New South Wales, which is the area Fuel Pulse currently covers. You can explore Sydney prices now, or pick another NSW suburb.`
          : "Try a larger radius, search another NSW suburb, or jump straight to Sydney prices."
      }
      className="max-w-xl px-5 py-8"
      testId="empty-search-state"
    >
      <Link
        to="/search"
        search={sydneyAppSearch()}
        className={cn(buttonVariants(), "w-full sm:w-auto")}
        onClick={() =>
          analytics.suburbSearched({ source: "quick_pick", state: "NSW" })
        }
      >
        <Navigation className="mr-1 h-4 w-4" />
        Explore Sydney
      </Link>
      <div className="flex w-full flex-wrap justify-center gap-2">
        {POPULAR_NSW_SEARCHES.map((item) => {
          const match = ready ? resolvePopularSearch(item.query) : undefined;
          if (!match) return null;
          return (
            <Link
              key={item.label}
              to="/search"
              search={appSearch({
                lat: match.lat,
                lng: match.lng,
                q: match.label,
                fuel: DEFAULT_SEARCH_FILTERS.fuelType,
                tank: DEFAULT_SEARCH_FILTERS.tankSize,
                sort: DEFAULT_SEARCH_FILTERS.sortBy,
              })}
              className="fuel-choice-chip inline-flex min-h-11 items-center rounded-full border border-border bg-muted/50 px-3 text-sm font-medium text-foreground hover:border-foreground"
              onClick={() =>
                analytics.suburbSearched({
                  source: "quick_pick",
                  state: match.state,
                })
              }
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </StatusPanel>
  );
}