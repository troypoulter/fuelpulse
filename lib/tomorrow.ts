export function formatTomorrowDelta(today: number, tomorrow: number): string {
  const delta = Math.round((tomorrow - today) * 10) / 10;
  if (Math.abs(delta) < 0.05) return "Tomorrow unchanged";
  if (delta > 0) return `Tomorrow +${delta.toFixed(0)}c — fill today`;
  return `Tomorrow ${delta.toFixed(0)}c — wait`;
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
