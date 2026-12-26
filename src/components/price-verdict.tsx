import type { PriceVerdict } from "@/lib/verdict";
import { cn } from "@/lib/utils";

const TONE: Record<PriceVerdict["id"], string> = {
  great: "bg-emerald-600 text-white",
  good: "bg-emerald-700/90 text-white",
  average: "bg-slate-600 text-white",
  high: "bg-amber-600 text-white",
  rising: "bg-orange-600 text-white",
  falling: "bg-sky-700 text-white",
  typical: "bg-slate-600 text-white",
  steady: "bg-slate-600 text-white",
  elevated: "bg-amber-600 text-white",
  "below-average": "bg-emerald-700/90 text-white",
  insufficient: "bg-slate-500 text-white",
};

export function PriceVerdictBadge({
  verdict,
  compact = false,
  testId = "price-verdict",
}: {
  verdict: PriceVerdict | null | undefined;
  compact?: boolean;
  testId?: string;
}) {
  if (!verdict) return null;
  return (
    <span
      data-testid={testId}
      data-verdict={verdict.id}
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-full font-medium leading-none tracking-tight",
        compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs",
        TONE[verdict.id],
      )}
    >
      {verdict.label}
    </span>
  );
}
