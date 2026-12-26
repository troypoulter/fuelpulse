import { timezoneForState } from "./hours";

export function formatPriceAge(
  iso: string | null | undefined,
  state?: string | null,
  now = new Date(),
): string | null {
  if (!iso) return null;
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return null;

  const deltaMs = Math.max(0, now.getTime() - then.getTime());
  const minutes = Math.round(deltaMs / 60000);
  if (minutes < 60) {
    return minutes <= 1 ? "Updated just now" : `Updated ${minutes}m ago`;
  }

  const timeZone = timezoneForState(state);
  const dayFmt = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const timeFmt = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  const today = dayFmt.format(now);
  const thenDay = dayFmt.format(then);
  const timeLabel = timeFmt.format(then).replace(".", "").toLowerCase();

  if (thenDay === today) return `Today ${timeLabel}`;

  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  if (thenDay === dayFmt.format(yesterday)) return `Yesterday ${timeLabel}`;

  const hours = Math.round(minutes / 60);
  if (hours < 48) return `Updated ${hours}h ago`;
  return then.toLocaleDateString("en-AU", { timeZone, day: "numeric", month: "short" });
}
