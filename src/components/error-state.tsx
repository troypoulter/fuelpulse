import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { AlertTriangle, Navigation, RotateCcw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { USER_FACING_FUEL_ERROR } from "@/lib/errors";
import { sydneyAppSearch } from "@/lib/url-state";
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
        to="/search"
        search={sydneyAppSearch()}
        className={cn(buttonVariants({ variant: "outline" }))}
      >
        <Navigation className="mr-1 h-4 w-4" />
        Back to Sydney search
      </Link>
    </StatusPanel>
  );
}

export function RouteErrorState(props: ErrorComponentProps) {
  return <ErrorState reset={props.reset} />;
}