import { formatTomorrowPriceCallout } from "@/lib/tomorrow";
import { cn } from "@/lib/utils";

export function TomorrowPricePill({
  today,
  tomorrow,
  compact = false,
  includeEffectiveCopy = false,
  omitUnchanged = false,
  testId = "tomorrow-price",
  className,
}: {
  today: number;
  tomorrow?: number;
  compact?: boolean;
  includeEffectiveCopy?: boolean;
  omitUnchanged?: boolean;
  testId?: string;
  className?: string;
}) {
  if (tomorrow === undefined) return null;
  const callout = formatTomorrowPriceCallout(today, tomorrow, {
    includeEffectiveCopy,
    omitUnchanged,
  });
  if (!callout) return null;

  return (
    <p
      data-testid={testId}
      data-tomorrow-tone={callout.tone}
      className={cn(
        "inline-flex max-w-full flex-wrap items-center gap-x-1.5 rounded-full px-2 py-0.5 font-mono text-[11px] tabular-nums",
        compact ? "mt-1" : "mt-2",
        callout.tone === "drop" &&
          "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
        callout.tone === "jump" &&
          "bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300",
        callout.tone === "same" && "bg-muted text-muted-foreground",
        className,
      )}
    >
      <span>{callout.label}</span>
      {callout.detail ? (
        <span className="font-sans text-[10px] font-medium normal-case tracking-normal">
          {callout.detail}
        </span>
      ) : null}
    </p>
  );
}
