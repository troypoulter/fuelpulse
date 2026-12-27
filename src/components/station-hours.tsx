import { useState } from "react";
import { formatDayLabel, stationHoursStatus } from "@/lib/hours";
import { cn } from "@/lib/utils";
import { StationOpenBadge } from "@/src/components/station-open-badge";

export function StationHours({
  openingHours,
  is24Hours,
  state,
  compact = false,
  defaultScheduleExpanded = true,
}: {
  openingHours?: string | null;
  is24Hours?: number | boolean | null;
  state?: string | null;
  compact?: boolean;
  defaultScheduleExpanded?: boolean;
}) {
  const [scheduleExpanded, setScheduleExpanded] = useState(defaultScheduleExpanded);
  const status = stationHoursStatus({ openingHours, is24Hours, state });
  if (!status) return null;

  const showScheduleToggle = !compact && status.schedule.length > 0;
  const summaryRow = (
    <>
      <StationOpenBadge
        openingHours={openingHours}
        is24Hours={is24Hours}
        state={state}
      />
      <p
        className={cn(
          "text-xs font-medium",
          status.open
            ? "text-emerald-700 dark:text-emerald-400"
            : "text-muted-foreground",
        )}
      >
        {status.label}
      </p>
    </>
  );

  return (
    <div className={cn("fuel-station-hours", compact ? "mt-0.5" : "mt-2")}>
      {showScheduleToggle ? (
        <button
          type="button"
          data-testid="station-hours-toggle"
          className="flex w-full flex-wrap items-center gap-1.5 text-left"
          aria-expanded={scheduleExpanded}
          onClick={() => setScheduleExpanded((open) => !open)}
        >
          {summaryRow}
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">{summaryRow}</div>
      )}
      {compact || !scheduleExpanded ? null : (
        <dl
          data-testid="station-hours-schedule"
          className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground"
        >
          {status.schedule.map((row) => (
            <div key={row.day} className="contents">
              <dt>{formatDayLabel(row.day)}</dt>
              <dd className="font-mono tabular-nums">{row.label}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}