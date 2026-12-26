import { describe, expect, it } from "vitest";
import {
  compactHoursForSnapshot,
  expandHoursFromSnapshot,
  parseStoredHours,
  stationHoursStatus,
} from "../lib/hours";

const WEEKLY = JSON.stringify({
  mon: { open: "06:00", close: "20:30" },
  tue: { open: "06:00", close: "20:30" },
  wed: { open: "06:00", close: "20:30" },
  thu: { open: "06:00", close: "20:30" },
  fri: { open: "06:00", close: "20:30" },
  sat: { open: "06:00", close: "20:30" },
  sun: { open: "06:00", close: "20:30" },
});

const MIXED = JSON.stringify({
  mon: { open: "06:00", close: "22:00" },
  tue: { open: "06:00", close: "22:00" },
  wed: { open: "06:00", close: "22:00" },
  thu: { open: "06:00", close: "22:00" },
  fri: { open: "06:00", close: "22:00" },
  sat: { open: "07:00", close: "21:00" },
  sun: { open: "07:00", close: "21:00" },
});

describe("compact snapshot opening hours", () => {
  it("collapses identical weekly hours and 24h stations", () => {
    expect(compactHoursForSnapshot(WEEKLY)).toBe("=0600-2030");
    expect(
      compactHoursForSnapshot(
        JSON.stringify({
          mon: { open: "00:00", close: "24:00" },
          tue: { open: "00:00", close: "24:00" },
          wed: { open: "00:00", close: "24:00" },
          thu: { open: "00:00", close: "24:00" },
          fri: { open: "00:00", close: "24:00" },
          sat: { open: "00:00", close: "24:00" },
          sun: { open: "00:00", close: "24:00" },
        }),
      ),
    ).toBe("24");
    expect(compactHoursForSnapshot(WEEKLY)!.length).toBeLessThan(WEEKLY.length / 4);
  });

  it("round-trips mixed weekday hours back to display JSON", () => {
    const compact = compactHoursForSnapshot(MIXED);
    expect(compact).toBe("0600-2200|0600-2200|0600-2200|0600-2200|0600-2200|0700-2100|0700-2100");
    const expanded = expandHoursFromSnapshot(compact);
    expect(parseStoredHours(expanded)?.sat).toEqual({ open: "07:00", close: "21:00" });
    const status = stationHoursStatus({
      openingHours: compact,
      state: "WA",
      now: new Date("2026-12-26T02:00:00Z"),
    });
    expect(status?.label).toMatch(/Open|Closed/);
  });
});
