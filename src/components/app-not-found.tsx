import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { appSearch } from "@/lib/url-state";

export function AppNotFoundPage() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center px-4 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        That URL is not part of FuelPulse. Head back to the live fuel map to
        search suburbs and stations.
      </p>
      <Link
        to="/"
        search={appSearch()}
        className="mt-4 inline-flex min-h-11 items-center text-sm font-medium"
      >
        <ArrowLeft className="mr-1 h-4 w-4" />
        Back to map
      </Link>
    </div>
  );
}