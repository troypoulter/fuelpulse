import { describe, expect, it } from "vitest";
import {
  MAX_PRICE_AGE_DAYS,
  filterLiveFuelPrices,
  isLiveFuelPrice,
  sanitizeSnapshotStation,
  sanitizeSnapshotStations,
} from "../lib/price-freshness";
import type { SnapshotStation } from "../lib/snapshot";
import { classifyRegion } from "../lib/regions";
import { cycleFillVerdict } from "../lib/verdict";
import { parseReconcileStep, providerForState } from "../lib/fuelApi/reconcile";

const NOW = new Date("2026-12-26T12:00:00.000Z");

function station(
  overrides: Partial<SnapshotStation> & Pick<SnapshotStation, "prices" | "updated">,
): SnapshotStation {
  return {
    id: 1,
    code: "NSW-1",
    name: "Test Servo",
    brand: "Ampol",
    address: "1 Test St",
    state: "NSW",
    lat: -33.8,
    lng: 151.2,
    delay: 0,
    ...overrides,
  };
}

describe("live snapshot freshness filters", () => {
  it("keeps a fresh positive fuel price", () => {
    expect(
      isLiveFuelPrice({
        fuelType: "E10",
        price: 179.9,
        lastUpdatedUTC: "2026-12-20T00:00:00.000Z",
        now: NOW,
      }),
    ).toBe(true);
  });

  it("drops EV, zero prices, and prices older than 30 days", () => {
    expect(MAX_PRICE_AGE_DAYS).toBe(30);
    expect(
      isLiveFuelPrice({
        fuelType: "EV",
        price: 0,
        lastUpdatedUTC: "2026-12-25T00:00:00.000Z",
        now: NOW,
      }),
    ).toBe(false);
    expect(
      isLiveFuelPrice({
        fuelType: "U91",
        price: 0,
        lastUpdatedUTC: "2026-12-25T00:00:00.000Z",
        now: NOW,
      }),
    ).toBe(false);
    expect(
      isLiveFuelPrice({
        fuelType: "E10",
        price: 155.9,
        lastUpdatedUTC: "2026-07-01T00:00:00.000Z",
        now: NOW,
      }),
    ).toBe(false);
  });

  it("omits EV-only and fully stale stations from the snapshot", () => {
    const evOnly = station({
      name: "Exploren charger",
      prices: { EV: 0 },
      updated: { EV: "2026-12-25T00:00:00.000Z" },
    });
    const stale = station({
      id: 2,
      name: "Metro Fuel Hornsby",
      prices: { E10: 155.9 },
      updated: { E10: "2026-07-01T00:00:00.000Z" },
    });
    const live = station({
      id: 3,
      prices: { E10: 179.9, EV: 0 },
      updated: {
        E10: "2026-12-24T00:00:00.000Z",
        EV: "2026-12-24T00:00:00.000Z",
      },
    });

    expect(sanitizeSnapshotStation(evOnly, NOW)).toBeNull();
    expect(sanitizeSnapshotStation(stale, NOW)).toBeNull();
    expect(sanitizeSnapshotStations([evOnly, stale, live], NOW)).toEqual([
      expect.objectContaining({
        id: 3,
        prices: { E10: 179.9 },
      }),
    ]);
  });

  it("filters station query rows with the same live-price helper", () => {
    expect(
      filterLiveFuelPrices(
        [
          {
            fuelType: "E10",
            price: 179.9,
            lastUpdatedUTC: "2026-12-20T00:00:00.000Z",
          },
          {
            fuelType: "EV",
            price: 0,
            lastUpdatedUTC: "2026-12-25T00:00:00.000Z",
          },
          {
            fuelType: "U91",
            price: 0,
            lastUpdatedUTC: "2026-12-25T00:00:00.000Z",
          },
          {
            fuelType: "P95",
            price: 199.9,
            lastUpdatedUTC: "2026-07-01T00:00:00.000Z",
          },
        ],
        NOW,
      ),
    ).toEqual([
      {
        fuelType: "E10",
        price: 179.9,
        lastUpdatedUTC: "2026-12-20T00:00:00.000Z",
      },
    ]);
  });
});

describe("viewport regions and empty cycle copy", () => {
  it("classifies Hornsby as Greater Sydney and Melbourne as Greater Melbourne", () => {
    expect(classifyRegion(-33.704, 151.099, "NSW").key).toBe("sydney");
    expect(classifyRegion(-37.8136, 144.9631, "VIC").key).toBe("melbourne");
  });

  it("returns a concise empty history label instead of a loading hang", () => {
    expect(cycleFillVerdict(null, "Greater Melbourne").label).toBe(
      "No price history yet for Greater Melbourne",
    );
    expect(cycleFillVerdict(null, "Greater Melbourne").detail).toBe("");
  });
});

describe("reconcile query helpers", () => {
  it("parses step and maps WA to the FuelWatch provider", () => {
    expect(parseReconcileStep("history")).toBe("history");
    expect(parseReconcileStep("nope")).toBe("all");
    expect(providerForState("WA")).toBe("wa");
    expect(providerForState("TAS")).toBe("nsw_tas");
    expect(providerForState("QLD")).toBe("qld");
    expect(providerForState("SA")).toBe("sa");
  });
});
