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
import { DEFAULT_SEARCH_FILTERS, SYDNEY_SEARCH } from "@/lib/search-defaults";
import { analytics } from "@/src/lib/analytics";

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
    <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 rounded-2xl border bg-white px-5 py-8 text-center shadow-sm">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-[#007DFC]">
        <MapPinned className="h-6 w-6" />
      </div>
      <div className="space-y-2">
        <h2 className="text-2xl font-semibold tracking-tight">
          {outsideNsw
            ? "NSW is currently supported"
            : "No fuel stations found nearby"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {outsideNsw
            ? `${
                !locationLabel || locationLabel === "Near you"
                  ? "Your current location is outside"
                  : `${locationLabel} is outside`
              } New South Wales, which is the area Fuel Pulse currently covers. You can explore Sydney prices now, or pick another NSW suburb.`
            : "Try a larger radius, search another NSW suburb, or jump straight to Sydney prices."}
        </p>
      </div>
      <Link
        to="/search"
        search={SYDNEY_SEARCH}
        className={cn(buttonVariants(), "w-full sm:w-auto")}
        onClick={() =>
          analytics.suburbSearched({ source: "quick_pick", state: "NSW" })
        }
      >
        <Navigation className="mr-1 h-4 w-4" />
        Explore Sydney
      </Link>
      <div className="flex flex-wrap justify-center gap-2">
        {POPULAR_NSW_SEARCHES.map((item) => {
          const match = ready ? resolvePopularSearch(item.query) : undefined;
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
              className="rounded-full border bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-[#007DFC] hover:text-[#007DFC]"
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
    </div>
  );
}
