import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { AlertTriangle, Navigation, RotateCcw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { USER_FACING_FUEL_ERROR } from "@/lib/errors";
import { appSearch } from "@/lib/url-state";
import { SYDNEY_SEARCH } from "@/lib/search-defaults";
import { StatusPanel } from "@/src/components/status-panel";

export function ErrorState({
  reset,
  title = "Something went wrong",
}: {
  reset?: ErrorComponentProps["reset"];
  title?: string;
}) {
  const router = useRouter();

  return (
    <StatusPanel
      icon={AlertTriangle}
      title={title}
      description={USER_FACING_FUEL_ERROR}
      testId="error-state"
    >
      <Button
        type="button"
        onClick={() => {
          reset?.();
          void router.invalidate();
        }}
      >
        <RotateCcw className="mr-1 h-4 w-4" />
        Retry
      </Button>
      <Link
        to="/"
        search={appSearch({
          lat: SYDNEY_SEARCH.lat,
          lng: SYDNEY_SEARCH.long,
          fuel: SYDNEY_SEARCH.fuelType,
        })}
        className={cn(buttonVariants({ variant: "outline" }))}
      >
        <Navigation className="mr-1 h-4 w-4" />
        Back to map
      </Link>
    </StatusPanel>
  );
}

export function RouteErrorState(props: ErrorComponentProps) {
  return <ErrorState reset={props.reset} />;
}
