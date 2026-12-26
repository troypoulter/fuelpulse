import { convertToISO8601 } from "../utils";

export function fuelCheckTimestampToUtc(
  raw: string,
  state: string,
): string {
  const timezone =
    state.toUpperCase() === "TAS" ? "Australia/Hobart" : "Australia/Sydney";
  try {
    return convertToISO8601(raw, timezone);
  } catch {
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime())
      ? new Date().toISOString()
      : parsed.toISOString();
  }
}

export function waDateToUtc(raw: string): string {
  const parsed = new Date(`${raw}T00:00:00+08:00`);
  return Number.isNaN(parsed.getTime())
    ? new Date().toISOString()
    : parsed.toISOString();
}

export function isoToUtc(raw: string): string {
  const parsed = new Date(raw.endsWith("Z") || raw.includes("+") ? raw : `${raw}Z`);
  return Number.isNaN(parsed.getTime())
    ? new Date().toISOString()
    : parsed.toISOString();
}
