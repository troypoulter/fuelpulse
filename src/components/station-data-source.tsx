import { stationAttributionDisplay } from "@/lib/data-attributions";
import { cn } from "@/lib/utils";

/** Compact, consistent data-source credit on station cards and the map sheet. */
export function StationDataSource({
  source,
  state,
  className,
}: {
  source: string;
  state: string | null | undefined;
  className?: string;
}) {
  const { cardText, reportWrongPriceUrl } = stationAttributionDisplay({ source, state });

  return (
    <div
      data-testid="station-attribution"
      className={cn("mt-1.5 border-t border-border/50 pt-1.5", className)}
    >
      <p
        data-testid="station-source-line"
        className="text-[10px] leading-snug text-muted-foreground [text-wrap:pretty]"
      >
        {cardText}
        {reportWrongPriceUrl ? (
          <>
            {" · "}
            <a
              href={reportWrongPriceUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="station-report-wrong-price"
              className="font-medium text-foreground underline-offset-2 hover:underline"
              onClick={(event) => event.stopPropagation()}
            >
              Report wrong price
            </a>
          </>
        ) : null}
      </p>
    </div>
  );
}
