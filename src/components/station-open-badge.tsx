import { stationHoursStatus } from "@/lib/hours";
import { cn } from "@/lib/utils";

export function StationOpenBadge({
  openingHours,
  is24Hours,
  state,
  className,
}: {
  openingHours?: string | null;
  is24Hours?: number | boolean | null;
  state?: string | null;
  className?: string;
}) {
  const status = stationHoursStatus({ openingHours, is24Hours, state });
  if (!status) return null;

  return (
    <span
      data-testid="station-open-status"
      data-open={status.open ? "open" : "closed"}
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]",
        status.open
          ? "bg-emerald-600 text-white"
          : "bg-slate-500 text-white dark:bg-slate-600",
        className,
      )}
    >
      {status.open ? "Open" : "Closed"}
    </span>
  );
}
