import { describe, expect, it } from "vitest";
import { appUrlStateToNavigateSearch } from "../lib/app-url-router-search";
import { searchPayloadForNavigate } from "../src/hooks/use-app-url-sync";
import { serializeAppUrlSearch } from "../lib/url-state";

describe("searchPayloadForNavigate", () => {
  it("keeps viewport when closing a station during a suburb search", () => {
    const payload = searchPayloadForNavigate(
      {
        tab: "map",
        fuelType: "P95",
        stationId: null,
        lat: -33.8915,
        lng: 151.2767,
        location: "Bondi",
        filters: { brands: [], openNow: false, only24h: false },
        truePrice: false,
        tankSize: 50,
        consumption: 8,
        sortBy: "price",
        range: 90,
      },
      false,
    );
    const serialized = serializeAppUrlSearch(payload);
    expect(serialized.lat).toBe(-33.8915);
    expect(serialized.lng).toBe(151.2767);
    expect(serialized.fuel).toBe("P95");
    expect(serialized.q).toBe("Bondi");
    expect(appUrlStateToNavigateSearch(payload)).toMatchObject({
      lat: -33.8915,
      lng: 151.2767,
      q: "Bondi",
    });
  });
});
