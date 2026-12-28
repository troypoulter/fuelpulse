import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { MapPinned } from "lucide-react";
import {
  loadPostcodes,
  POPULAR_NSW_SEARCHES,
  postcodesReady,
  resolvePopularSearch,
} from "@/lib/postcodes";
import { DEFAULT_SEARCH_FILTERS } from "@/lib/search-defaults";
import { appSearch } from "@/lib/url-state";
import { analytics } from "@/src/lib/analytics";
import { StatusPanel } from "@/src/components/status-panel";

export function EmptySearchState() {
  const [ready, setReady] = useState(postcodesReady);

  useEffect(() => {
    if (ready) return;
    void loadPostcodes().then(() => setReady(true));
  }, [ready]);

  return (
    <StatusPanel
      icon={MapPinned}
      title="No fuel stations found nearby"
      description="Try a wider search area, another suburb, or adjust filters."
      className="max-w-xl px-5 py-6"
      testId="empty-search-state"
    >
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
