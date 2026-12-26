export function formatTomorrowDelta(today: number, tomorrow: number): string {
  const delta = Math.round((tomorrow - today) * 10) / 10;
  if (Math.abs(delta) < 0.05) return "Tomorrow unchanged";
  if (delta > 0) return `Tomorrow +${delta.toFixed(0)}c — fill today`;
  return `Tomorrow ${delta.toFixed(0)}c — wait`;
}

export type TomorrowPriceTone = "drop" | "jump" | "same";

export type TomorrowPriceCallout = {
  tone: TomorrowPriceTone;
  delta: number;
  label: string;
  detail: string;
};

export function tomorrowPriceDelta(today: number, tomorrow: number): number {
  return Math.round((tomorrow - today) * 10) / 10;
}

export function formatTomorrowPriceCallout(
  today: number,
  tomorrow: number,
  options?: { includeEffectiveCopy?: boolean; omitUnchanged?: boolean },
): TomorrowPriceCallout | null {
  const delta = tomorrowPriceDelta(today, tomorrow);
  const includeEffectiveCopy = options?.includeEffectiveCopy === true;
  const omitUnchanged = options?.omitUnchanged === true;
  const detail = includeEffectiveCopy ? "From 6am tomorrow" : "";

  if (Math.abs(delta) < 0.05) {
    if (omitUnchanged) return null;
    return {
      tone: "same",
      delta: 0,
      label: "Tomorrow same",
      detail,
    };
  }

  const signed = `${delta > 0 ? "+" : ""}${delta.toFixed(1)}c`;
  return {
    tone: delta < 0 ? "drop" : "jump",
    delta,
    label: `Tomorrow ${tomorrow.toFixed(1)}c (${signed})`,
    detail,
  };
}

export function perthDateKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Perth",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isActiveWaTomorrowDate(
  effectiveDate: string,
  now = new Date(),
): boolean {
  const day = effectiveDate.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  return day >= perthDateKey(now);
}

export function isWaTomorrowWindow(now = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Perth",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  return hour > 14 || (hour === 14 && minute >= 30);
}
