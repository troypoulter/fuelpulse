import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { AlertTriangle, Navigation, RotateCcw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { USER_FACING_FUEL_ERROR } from "@/lib/errors";
import { SYDNEY_SEARCH } from "@/lib/search-defaults";

export function ErrorState({
  reset,
  title = "Something went wrong",
}: {
  reset?: ErrorComponentProps["reset"];
  title?: string;
}) {
  const router = useRouter();

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col items-center gap-4 rounded-2xl border bg-white px-6 py-10 text-center shadow-sm">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-[#007DFC]">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{USER_FACING_FUEL_ERROR}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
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
          search={SYDNEY_SEARCH}
          className={cn(buttonVariants({ variant: "outline" }))}
        >
          <Navigation className="mr-1 h-4 w-4" />
          Back to Sydney search
        </Link>
      </div>
    </div>
  );
}

export function RouteErrorState(props: ErrorComponentProps) {
  return <ErrorState reset={props.reset} />;
}
