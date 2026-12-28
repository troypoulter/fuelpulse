import type { AuState } from "./states";
import { isAuState } from "./states";

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export type DayHours = {
  open: string;
  close: string;
};

export type OpeningHours = Partial<Record<Weekday, DayHours | null>>;

export type ParsedHours = {
  openingHours: string | null;
  is24Hours: boolean | null;
};

const STATE_TIMEZONES: Record<AuState, string> = {
  NSW: "Australia/Sydney",
  ACT: "Australia/Sydney",
  TAS: "Australia/Hobart",
  VIC: "Australia/Melbourne",
  QLD: "Australia/Brisbane",
  SA: "Australia/Adelaide",
  NT: "Australia/Darwin",
  WA: "Australia/Perth",
};

const DAY_ALIASES: Record<string, Weekday> = {
  mon: "mon",
  monday: "mon",
  tue: "tue",
  tues: "tue",
  tuesday: "tue",
  wed: "wed",
  wednesday: "wed",
  thu: "thu",
  thur: "thu",
  thurs: "thu",
  thursday: "thu",
  fri: "fri",
  friday: "fri",
  sat: "sat",
  saturday: "sat",
  sun: "sun",
  sunday: "sun",
};

export function timezoneForState(state: string | null | undefined): string {
  if (state && isAuState(state)) return STATE_TIMEZONES[state];
  return "Australia/Sydney";
}

export function parseClock(value: string | null | undefined): number | null {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase().replace(/\./g, "");
  if (!trimmed || trimmed === "-" || trimmed === "closed") return null;
  if (trimmed === "24:00" || trimmed === "2400") return 24 * 60;

  const ampm = trimmed.match(/^(\d{1,2})(?::?(\d{2}))?\s*(am|pm)$/);
  if (ampm) {
    let hour = Number(ampm[1]);
    const minute = Number(ampm[2] ?? "0");
    if (ampm[3] === "pm" && hour < 12) hour += 12;
    if (ampm[3] === "am" && hour === 12) hour = 0;
    return hour * 60 + minute;
  }

  const compact = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (compact) {
    return Number(compact[1]) * 60 + Number(compact[2]);
  }

  const digits = trimmed.match(/^(\d{3,4})$/);
  if (digits) {
    const raw = digits[1]!.padStart(4, "0");
    return Number(raw.slice(0, 2)) * 60 + Number(raw.slice(2));
  }

  return null;
}

export function formatClock(minutes: number): string {
  const normalised = ((minutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const hour24 = Math.floor(normalised / 60);
  const minute = normalised % 60;
  const suffix = hour24 >= 12 ? "pm" : "am";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return minute === 0
    ? `${hour12}${suffix}`
    : `${hour12}:${String(minute).padStart(2, "0")}${suffix}`;
}

function padClock(minutes: number): string {
  if (minutes >= 24 * 60) return "24:00";
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function truthyFlag(value: unknown): boolean | null {
  if (
    value === true ||
    value === 1 ||
    value === "1" ||
    value === "true" ||
    value === "Y" ||
    value === "yes"
  ) {
    return true;
  }
  if (
    value === false ||
    value === 0 ||
    value === "0" ||
    value === "false" ||
    value === "N" ||
    value === "no"
  ) {
    return false;
  }
  return null;
}

function weekdayFromUnknown(value: unknown): Weekday | null {
  if (typeof value !== "string") return null;
  return DAY_ALIASES[value.trim().toLowerCase()] ?? null;
}

export function serializeHours(hours: OpeningHours | null | undefined): string | null {
  if (!hours) return null;
  const compact: OpeningHours = {};
  let any = false;
  for (const day of WEEKDAYS) {
    if (!(day in hours)) continue;
    compact[day] = hours[day] ?? null;
    any = true;
  }
  return any ? JSON.stringify(compact) : null;
}

const COMPACT_SLOT = /^(x|\d{4}-\d{4})$/;

function compactClock(value: string): string {
  return value.replace(":", "").padStart(4, "0").slice(0, 4);
}

function expandClock(value: string): string {
  const digits = value.padStart(4, "0");
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

function compactSlot(slot: DayHours | null | undefined): string {
  if (!slot) return "x";
  return `${compactClock(slot.open)}-${compactClock(slot.close)}`;
}

function expandSlot(token: string): DayHours | null {
  if (token === "x") return null;
  const [open, close] = token.split("-");
  if (!open || !close) return null;
  return { open: expandClock(open), close: expandClock(close) };
}

export function isCompactSnapshotHours(value: string): boolean {
  const text = value.trim();
  if (text === "24") return true;
  if (text.startsWith("=") && COMPACT_SLOT.test(text.slice(1))) return true;
  const parts = text.split("|");
  return parts.length === WEEKDAYS.length && parts.every((part) => COMPACT_SLOT.test(part));
}

export function compactHoursForSnapshot(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  if (isCompactSnapshotHours(value)) return value.trim();
  const hours = parseStoredHours(value);
  if (!hours) return value;
  const tokens = WEEKDAYS.map((day) => compactSlot(hours[day]));
  if (tokens.every((token) => token === "0000-2400")) return "24";
  if (tokens.every((token) => token === tokens[0])) return `=${tokens[0]}`;
  return tokens.join("|");
}

export function expandHoursFromSnapshot(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = value.trim();
  if (!text) return null;
  if (!isCompactSnapshotHours(text)) return text;
  if (text === "24") {
    return serializeHours(
      Object.fromEntries(
        WEEKDAYS.map((day) => [day, { open: "00:00", close: "24:00" }]),
      ) as OpeningHours,
    );
  }
  const tokens = text.startsWith("=")
    ? Array.from({ length: WEEKDAYS.length }, () => text.slice(1))
    : text.split("|");
  const hours: OpeningHours = {};
  WEEKDAYS.forEach((day, index) => {
    hours[day] = expandSlot(tokens[index] ?? "x");
  });
  return serializeHours(hours);
}

export function parseStoredHours(value: string | null | undefined): OpeningHours | null {
  if (!value) return null;
  const expanded = expandHoursFromSnapshot(value) ?? value;
  try {
    const parsed = JSON.parse(expanded) as OpeningHours;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return parseHoursText(expanded).hours;
  }
}

export function parseHoursText(value: string | null | undefined): {
  hours: OpeningHours | null;
  is24Hours: boolean | null;
} {
  if (!value) return { hours: null, is24Hours: null };
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return { hours: null, is24Hours: null };
  if (/open\s*24\s*hours|24\s*hours|open\s*24h/i.test(text)) {
    return { hours: allDayHours(), is24Hours: true };
  }

  const hours: OpeningHours = {};
  const dayPattern =
    /\b(mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b\s*:?\s*([0-9:.apmAPM]+|closed|-)?\s*(?:-|–|to)?\s*([0-9:.apmAPM]+)?/gi;

  let match: RegExpExecArray | null;
  while ((match = dayPattern.exec(text)) !== null) {
    const day = weekdayFromUnknown(match[1] ?? "");
    if (!day) continue;
    const openRaw = match[2] ?? "";
    const closeRaw = match[3] ?? "";
    if (!openRaw || openRaw === "-" || /^closed$/i.test(openRaw)) {
      hours[day] = null;
      continue;
    }
    const open = parseClock(openRaw);
    const close = parseClock(closeRaw);
    if (open == null || close == null) {
      hours[day] = null;
      continue;
    }
    hours[day] = { open: padClock(open), close: padClock(close) };
  }

  return {
    hours: Object.keys(hours).length > 0 ? hours : null,
    is24Hours: isAlwaysOpen(hours) ? true : null,
  };
}

function allDayHours(): OpeningHours {
  return Object.fromEntries(
    WEEKDAYS.map((day) => [day, { open: "00:00", close: "24:00" }]),
  ) as OpeningHours;
}

function isAlwaysOpen(hours: OpeningHours | null): boolean {
  if (!hours) return false;
  return WEEKDAYS.every((day) => {
    const slot = hours[day];
    if (!slot) return false;
    const open = parseClock(slot.open);
    const close = parseClock(slot.close);
    return open === 0 && (close === 24 * 60 || close === 0);
  });
}

function hoursFromUnknown(value: unknown): OpeningHours | null {
  if (!value) return null;
  if (typeof value === "string") return parseHoursText(value).hours;
  if (Array.isArray(value)) {
    const hours: OpeningHours = {};
    for (const row of value) {
      if (!row || typeof row !== "object") continue;
      const record = row as Record<string, unknown>;
      const day =
        weekdayFromUnknown(record.day) ??
        weekdayFromUnknown(record.Day) ??
        weekdayFromUnknown(record.weekday) ??
        weekdayFromUnknown(record.name);
      if (!day) continue;
      const open = parseClock(
        String(record.open ?? record.Open ?? record.from ?? record.start ?? ""),
      );
      const close = parseClock(
        String(record.close ?? record.Close ?? record.to ?? record.end ?? ""),
      );
      hours[day] =
        open == null || close == null ? null : { open: padClock(open), close: padClock(close) };
    }
    return Object.keys(hours).length > 0 ? hours : null;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (record.usual_days && typeof record.usual_days === "object") {
      return hoursFromUnknown(
        Object.entries(record.usual_days as Record<string, unknown>).map(([day, slot]) => ({
          day,
          ...(typeof slot === "object" && slot ? slot : {}),
        })),
      );
    }
    const hours: OpeningHours = {};
    for (const [key, slot] of Object.entries(record)) {
      const day = weekdayFromUnknown(key);
      if (!day) continue;
      if (slot == null || slot === false) {
        hours[day] = null;
        continue;
      }
      if (typeof slot === "string") {
        const parsed = parseHoursText(`${key} ${slot}`).hours;
        hours[day] = parsed?.[day] ?? null;
        continue;
      }
      if (typeof slot === "object") {
        const row = slot as Record<string, unknown>;
        if (truthyFlag(row.is_24_hours) || truthyFlag(row.is24Hours)) {
          hours[day] = { open: "00:00", close: "24:00" };
          continue;
        }
        const open = parseClock(String(row.open ?? row.Open ?? row.from ?? ""));
        const close = parseClock(String(row.close ?? row.Close ?? row.to ?? ""));
        hours[day] =
          open == null || close == null ? null : { open: padClock(open), close: padClock(close) };
      }
    }
    return Object.keys(hours).length > 0 ? hours : null;
  }
  return null;
}

export function parseProviderHours(input: Record<string, unknown> | null | undefined): ParsedHours {
  if (!input) return { openingHours: null, is24Hours: null };

  const flag =
    truthyFlag(input.is24hours) ??
    truthyFlag(input.is24Hours) ??
    truthyFlag(input.is_24_hours) ??
    truthyFlag(input.Is24Hours) ??
    truthyFlag(input.open24Hours);

  const rawHours =
    input.tradinghours ??
    input.tradingHours ??
    input.openinghours ??
    input.openingHours ??
    input.opening_hours ??
    input.hours ??
    input.Hours ??
    input.OH ??
    input.site_features ??
    input.siteFeatures ??
    input.workingHours;

  const parsedText = typeof rawHours === "string" ? parseHoursText(rawHours) : null;
  const hours = parsedText?.hours ?? hoursFromUnknown(rawHours);
  const is24Hours =
    flag ?? parsedText?.is24Hours ?? (isAlwaysOpen(hours) ? true : hours ? false : null);

  return {
    openingHours: serializeHours(is24Hours ? (hours ?? allDayHours()) : hours),
    is24Hours,
  };
}

function zonedParts(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const weekday = parts.find((part) => part.type === "weekday")?.value ?? "Mon";
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  return {
    day: weekdayFromUnknown(weekday) ?? "mon",
    minutes: hour * 60 + minute,
  };
}

function previousDay(day: Weekday): Weekday {
  const index = WEEKDAYS.indexOf(day);
  return WEEKDAYS[(index + 6) % 7]!;
}

function isOpenAt(
  slot: DayHours | null | undefined,
  minutes: number,
  fromPrevious = false,
): boolean {
  if (!slot) return false;
  const open = parseClock(slot.open);
  const close = parseClock(slot.close);
  if (open == null || close == null) return false;
  if (open === 0 && (close === 24 * 60 || close === 0)) return true;
  if (close > open) return !fromPrevious && minutes >= open && minutes < close;
  if (fromPrevious) return minutes < close;
  return minutes >= open;
}

export type StationHoursStatus = {
  label: string;
  open: boolean;
  schedule: Array<{ day: Weekday; label: string }>;
};

export function stationHoursStatus(options: {
  openingHours?: string | null;
  is24Hours?: boolean | number | null;
  state?: string | null;
  now?: Date;
}): StationHoursStatus | null {
  const hours = parseStoredHours(options.openingHours ?? null);
  const always = options.is24Hours === true || options.is24Hours === 1 || isAlwaysOpen(hours);
  if (!always && !hours) return null;

  const schedule = WEEKDAYS.map((day) => {
    const slot = hours?.[day];
    if (always) return { day, label: "Open 24h" };
    if (!slot) return { day, label: "Closed" };
    return {
      day,
      label: `${formatClock(parseClock(slot.open) ?? 0)} – ${formatClock(parseClock(slot.close) ?? 0)}`,
    };
  });

  if (always) {
    return { label: "Open 24h", open: true, schedule };
  }

  const { day, minutes } = zonedParts(options.now ?? new Date(), timezoneForState(options.state));
  const today = hours?.[day] ?? null;
  const yesterday = hours?.[previousDay(day)] ?? null;
  const open = isOpenAt(today, minutes) || isOpenAt(yesterday, minutes, true);

  if (open) {
    const closeMinutes = parseClock(today?.close ?? yesterday?.close ?? "") ?? 0;
    return {
      label: `Open · Closes ${formatClock(closeMinutes)}`,
      open: true,
      schedule,
    };
  }

  for (let offset = 0; offset < 7; offset += 1) {
    const nextDay = WEEKDAYS[(WEEKDAYS.indexOf(day) + offset) % 7]!;
    const slot = hours?.[nextDay];
    if (!slot) continue;
    const openMinutes = parseClock(slot.open);
    if (openMinutes == null) continue;
    if (offset === 0 && minutes < openMinutes) {
      return {
        label: `Closed · Opens ${formatClock(openMinutes)}`,
        open: false,
        schedule,
      };
    }
    if (offset > 0) {
      return {
        label: `Closed · Opens ${formatClock(openMinutes)}`,
        open: false,
        schedule,
      };
    }
  }

  return { label: "Closed", open: false, schedule };
}

export function formatDayLabel(day: Weekday): string {
  return day[0]!.toUpperCase() + day.slice(1);
}
