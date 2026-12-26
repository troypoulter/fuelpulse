import { describe, expect, it } from "vitest";
import { compactSnapshotStationHours } from "../lib/snapshot";

describe("snapshot hours compaction", () => {
  it("shrinks verbose WA openingHours JSON", () => {
    const hours = JSON.stringify({
      mon: { open: "06:00", close: "21:00" },
      tue: { open: "06:00", close: "21:00" },
      wed: { open: "06:00", close: "21:00" },
      thu: { open: "06:00", close: "21:00" },
      fri: { open: "06:00", close: "21:00" },
      sat: { open: "06:00", close: "21:00" },
      sun: { open: "06:00", close: "21:00" },
    });
    const [station] = compactSnapshotStationHours([
      {
        id: 1,
        code: "WA:1",
        name: "Test",
        brand: "BP",
        address: "Perth WA 6000",
        state: "WA",
        lat: -31.95,
        lng: 115.86,
        delay: 0,
        prices: { U91: 170 },
        updated: { U91: "2026-12-26T00:00:00.000Z" },
        hours,
      },
    ]);
    expect(station?.hours).toBe("=0600-2100");
    expect((station?.hours ?? "").length).toBeLessThan(hours.length);
  });
});
