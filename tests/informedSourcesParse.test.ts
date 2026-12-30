import { describe, expect, it } from "vitest";
import sitesFixture from "./fixtures/fpdapi-get-full-site-details-sample.json";
import pricesFixture from "./fixtures/fpdapi-get-sites-prices-sample.json";
import {
  parseInformedSourcesPrices,
  parseInformedSourcesSites,
} from "../lib/fuelApi/adapters/informedSourcesParse";

describe("informedSources FPDAPI parsing", () => {
  it("maps manual sample site and price rows into feed records", () => {
    const brandNames = new Map([[2, "Caltex"]]);
    const fuelNames = new Map([
      [2, "Unleaded"],
      [4, "LPG"],
    ]);

    const stations = parseInformedSourcesSites(sitesFixture.S, "QLD", brandNames);
    expect(stations).toHaveLength(1);
    expect(stations[0]).toMatchObject({
      code: "QLD:61290151",
      externalId: "61290151",
      name: "Caltex Surat",
      brand: "Caltex",
      state: "QLD",
      latitude: -27.151797,
      longitude: 149.067802,
      source: "informed_sources",
    });

    const prices = parseInformedSourcesPrices(pricesFixture.SitePrices, "QLD", fuelNames);
    expect(prices).toHaveLength(1);
    expect(prices[0]).toMatchObject({
      stationCode: "QLD:61477713",
      fuelType: "U91",
      price: 167.9,
      state: "QLD",
      lastUpdatedRaw: "2018-10-25T22:55:00",
    });
  });
});
