import type { FuelFreshness } from "@/lib/fuel-freshness";
import { cn } from "@/lib/utils";

export function FuelFreshnessBadge({
  freshness,
  className,
}: {
  freshness: FuelFreshness;
  className?: string;
}) {
  return (
    <span
      data-testid="fuel-freshness"
      data-freshness-tier={freshness.tier}
      className={cn(
        "inline-flex max-w-full items-center rounded-full px-2 py-0.5 text-[11px] font-medium",
        freshness.tier === "fresh" && "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
        freshness.tier === "aging" && "bg-amber-500/15 text-amber-800 dark:text-amber-300",
        (freshness.tier === "stale" || freshness.tier === "expired") &&
          "bg-amber-500/20 text-amber-900 dark:text-amber-200",
        className,
      )}
    >
      {freshness.tier === "stale" || freshness.tier === "expired"
        ? `Stale · ${freshness.label}`
        : freshness.label}
    </span>
  );
}
