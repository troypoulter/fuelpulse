import { describe, expect, it } from "vitest";
import {
  parseHoursText,
  parseProviderHours,
  stationHoursStatus,
} from "../lib/hours";

describe("opening hours parsing", () => {
  it("parses WA FuelWatch site features", () => {
    const parsed = parseHoursText(
      "Fuel Cards EFTPOS, Open Mon: 06:00-22:00, Tue: 06:00-22:00, Wed: 06:00-22:00, Thu: 06:00-22:00, Fri: 06:00-22:00, Sat: 07:00-21:00, Sun: 07:00-21:00",
    );
    expect(parsed.hours?.mon).toEqual({ open: "06:00", close: "22:00" });
    expect(parsed.hours?.sun).toEqual({ open: "07:00", close: "21:00" });
  });

  it("detects 24 hour stations", () => {
    expect(parseHoursText("Open 24 hours").is24Hours).toBe(true);
    expect(parseProviderHours({ is24hours: true }).is24Hours).toBe(true);
  });

  it("does not invent hours when a provider omits them", () => {
    expect(parseProviderHours({ name: "BP" })).toEqual({
      openingHours: null,
      is24Hours: null,
    });
  });
});

describe("live station hours", () => {
  it("reports 24 hour stations", () => {
    const status = stationHoursStatus({
      is24Hours: true,
      state: "NSW",
      now: new Date("2026-12-26T02:00:00Z"),
    });
    expect(status?.label).toBe("Open 24h");
  });

  it("reports closing and opening times in the station timezone", () => {
    const hours = JSON.stringify({
      sat: { open: "06:00", close: "22:00" },
    });
    const open = stationHoursStatus({
      openingHours: hours,
      state: "NSW",
      now: new Date("2026-12-26T01:00:00Z"),
    });
    expect(open?.label).toBe("Open · Closes 10pm");

    const closed = stationHoursStatus({
      openingHours: hours,
      state: "NSW",
      now: new Date("2026-12-25T18:00:00Z"),
    });
    expect(closed?.label).toBe("Closed · Opens 6am");
  });
});
