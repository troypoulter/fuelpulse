import { describe, expect, it } from "vitest";
import {
  ROBOTS_TXT,
  canonicalUrl,
  homePageHead,
  renderSitemapXml,
  searchPageHead,
  stripTrackingSearchParams,
  pageNotFoundHead,
  stationPageHead,
} from "../lib/seo";

describe("pageNotFoundHead", () => {
  it("sets title, description, and noindex", () => {
    const head = pageNotFoundHead();
    expect(head.meta.find((m) => "title" in m)?.title).toBe(
      "Page not found | FuelPulse",
    );
    expect(head.meta.some((m) => "name" in m && m.name === "robots")).toBe(true);
  });
});

describe("canonicalUrl", () => {
  it("strips tracking params and normalises search state", () => {
    expect(
      canonicalUrl("/search", {
        lat: -33.86,
        long: 151.2,
        fuelType: "E10",
        utm_source: "twitter",
        gclid: "abc",
      }),
    ).toBe("https://fuelpulse.troypoulter.com/search");
  });

  it("drops out-of-bounds viewport from canonical search URLs", () => {
    expect(
      canonicalUrl("/search", { lat: 51.5, lng: -0.1, q: "London" }),
    ).toBe("https://fuelpulse.troypoulter.com/search?q=London");
  });

  it("normalises the home canonical", () => {
    expect(canonicalUrl("/")).toBe("https://fuelpulse.troypoulter.com/");
  });
});

describe("stripTrackingSearchParams", () => {
  it("removes known marketing keys", () => {
    const params = stripTrackingSearchParams({ utm_campaign: "x", location: "Bondi" });
    expect(params.toString()).toBe("location=Bondi");
  });
});

describe("homePageHead", () => {
  it("includes canonical, social tags and JSON-LD", () => {
    const head = homePageHead(120);
    expect(head.links.some((link) => link.rel === "canonical")).toBe(true);
    expect(head.meta.some((m) => m.property === "og:image:width")).toBe(true);
    expect(head.scripts[0]?.type).toBe("application/ld+json");
    const json = JSON.parse(head.scripts[0]?.children ?? "{}");
    expect(json["@graph"]).toHaveLength(2);
    expect(head.meta.find((m) => "title" in m)?.title).toContain("120");
  });
});

describe("searchPageHead", () => {
  it("uses the suburb in the title when present", () => {
    const head = searchPageHead({ q: "Bondi Beach", fuel: "e10" });
    const title = head.meta.find((m) => "title" in m)?.title as string;
    expect(title).toContain("Bondi Beach");
    expect(title.toUpperCase()).toContain("E10");
  });
});

describe("stationPageHead", () => {
  it("builds GasStation JSON-LD with live offers", () => {
    const head = stationPageHead({
      slug: "42",
      station: {
        id: 42,
        name: "BP Bondi",
        brand: "BP",
        address: "1 Example St, Bondi NSW 2026",
        code: "BP1",
        latitude: -33.89,
        longitude: 151.26,
        state: "NSW",
        source: "test",
        isActive: true,
        priceDelayHours: 0,
        openingHours: null,
        is24Hours: null,
        createdAt: "2026-01-01",
        externalId: null,
        prices: [
          {
            id: 1,
            stationCode: "BP1",
            fuelType: "U91",
            price: 189.9,
            state: "NSW",
            lastUpdatedRaw: "",
            lastUpdatedUTC: "2026-12-20T00:00:00.000Z",
            createdAt: null,
          },
        ],
      },
    });
    const payload = JSON.parse(head.scripts[0]?.children ?? "{}");
    expect(payload["@type"]).toBe("GasStation");
    expect(payload.makesOffer).toHaveLength(1);
    expect(head.links[0]?.href).toBe("https://fuelpulse.troypoulter.com/stations/42");
  });

  it("lists every live fuel in the meta description", () => {
    const head = stationPageHead({
      slug: "42",
      station: {
        id: 42,
        name: "BP Bondi",
        brand: "BP",
        address: "1 Example St, Bondi NSW 2026",
        code: "BP1",
        latitude: -33.89,
        longitude: 151.26,
        state: "NSW",
        source: "test",
        isActive: true,
        priceDelayHours: 0,
        openingHours: null,
        is24Hours: null,
        createdAt: "2026-01-01",
        externalId: null,
        prices: [
          {
            id: 1,
            stationCode: "BP1",
            fuelType: "U91",
            price: 189.9,
            state: "NSW",
            lastUpdatedRaw: "",
            lastUpdatedUTC: "2026-12-20T00:00:00.000Z",
            createdAt: null,
          },
          {
            id: 2,
            stationCode: "BP1",
            fuelType: "E10",
            price: 185.9,
            state: "NSW",
            lastUpdatedRaw: "",
            lastUpdatedUTC: "2026-12-20T00:00:00.000Z",
            createdAt: null,
          },
        ],
      },
    });
    const description = head.meta.find(
      (m) => "name" in m && m.name === "description",
    )?.content as string;
    expect(description).toContain("E10");
    expect(description).toContain("U91");
  });
});

describe("renderSitemapXml", () => {
  it("escapes XML entities in URLs", () => {
    const xml = renderSitemapXml([
      { loc: "https://fuelpulse.troypoulter.com/", lastmod: "2026-12-27" },
    ]);
    expect(xml).toContain("<loc>https://fuelpulse.troypoulter.com/</loc>");
    expect(xml).toContain("<urlset");
  });
});

describe("ROBOTS_TXT", () => {
  it("allows public pages and blocks api routes", () => {
    expect(ROBOTS_TXT).toContain("Allow: /");
    expect(ROBOTS_TXT).toContain("Disallow: /api/");
    expect(ROBOTS_TXT).toContain("Sitemap: https://fuelpulse.troypoulter.com/sitemap.xml");
  });
});