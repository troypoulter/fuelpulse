import { Link } from "@tanstack/react-router";
import { ArrowLeft, FileQuestion } from "lucide-react";
import { appSearch } from "@/lib/url-state";
import { StatusPanel } from "@/src/components/status-panel";

export function AppNotFoundPage() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4">
      <StatusPanel
        icon={FileQuestion}
        title="Page not found"
        description="That URL is not part of FuelPulse. Head back to the live fuel map to search suburbs and stations."
        testId="app-not-found"
      >
        <Link
          to="/"
          search={appSearch()}
          className="inline-flex min-h-11 items-center text-sm font-medium"
        >
          <ArrowLeft className="mr-1 h-4 w-4" />
          Back to map
        </Link>
      </StatusPanel>
    </div>
  );
}
