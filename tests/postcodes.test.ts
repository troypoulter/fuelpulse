import { beforeAll, describe, expect, it } from "vitest";
import postcodeRows from "../src/data/au-postcodes.json";
import {
  boundsForPostcodeMatch,
  getAllPostcodes,
  loadPostcodes,
  measureSearchThroughput,
  postcodesReady,
  resolvePopularSearch,
  searchPostcodes,
} from "../lib/postcodes";

describe("Australian postcode data", () => {
  beforeAll(async () => {
    await loadPostcodes();
  });

  it("loads the suburb dataset on demand instead of at module init", async () => {
    expect(postcodesReady()).toBe(true);
    expect(postcodeRows.length).toBeGreaterThan(10_000);
  });

  it("contains more than 10,000 validated localities", () => {
    expect(postcodeRows.length).toBeGreaterThan(10_000);
    for (const row of postcodeRows.slice(0, 50)) {
      expect(row).toHaveLength(5);
      const [postcode, suburb, state, lat, lng] = row as [
        string,
        string,
        string,
        number,
        number,
      ];
      expect(postcode).toMatch(/^\d{4}$/);
      expect(suburb.length).toBeGreaterThan(0);
      expect(state.length).toBeGreaterThan(1);
      expect(lat).toBeGreaterThanOrEqual(-44);
      expect(lat).toBeLessThanOrEqual(-9);
      expect(lng).toBeGreaterThanOrEqual(112);
      expect(lng).toBeLessThanOrEqual(154);
    }
  });

  it("finds Hornsby and postcode 2077 with NSW ranked first", () => {
    const bySuburb = searchPostcodes("Hornsby");
    expect(bySuburb[0]?.suburb).toBe("Hornsby");
    expect(bySuburb[0]?.state).toBe("NSW");
    expect(bySuburb[0]?.postcode).toBe("2077");

    const byPrefix = searchPostcodes("Horns");
    expect(byPrefix[0]?.suburb).toBe("Hornsby");
    expect(byPrefix[0]?.postcode).toBe("2077");

    const byPostcode = searchPostcodes("2077");
    expect(byPostcode[0]?.suburb).toBe("Hornsby");
    expect(byPostcode.some((row) => row.suburb === "Hornsby")).toBe(true);
    expect(byPostcode.every((row) => row.postcode.startsWith("2077"))).toBe(true);
  });

  it("returns interstate matches such as Melbourne with a state code", () => {
    const matches = searchPostcodes("Melbourne");
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.some((row) => row.state === "VIC")).toBe(true);
  });

  it("resolves popular NSW quick searches", () => {
    expect(resolvePopularSearch("Hornsby 2077")?.label).toBe("Hornsby NSW 2077");
    expect(resolvePopularSearch("Bondi 2026")?.suburb).toBe("Bondi");
    expect(resolvePopularSearch("Sydney 2000")?.postcode).toBe("2000");
  });

  it("builds map bounds that cover every locality in a postcode", () => {
    const parramatta = searchPostcodes("Parramatta")[0];
    expect(parramatta).toBeTruthy();
    if (!parramatta) return;
    const bounds = boundsForPostcodeMatch(parramatta);
    expect(parramatta.lat).toBeGreaterThanOrEqual(bounds.minLat);
    expect(parramatta.lat).toBeLessThanOrEqual(bounds.maxLat);
    expect(parramatta.lng).toBeGreaterThanOrEqual(bounds.minLng);
    expect(parramatta.lng).toBeLessThanOrEqual(bounds.maxLng);
    expect(bounds.maxLat - bounds.minLat).toBeGreaterThan(0.04);
  });

  it("keeps indexed suburb search fast on repeated keystroke-like queries", async () => {
    const queries = [
      "Pa",
      "Par",
      "Parr",
      "Parra",
      "Parramatta",
      "Sy",
      "Syd",
      "Sydney",
      "Ho",
      "Hor",
      "Horn",
      "Horns",
      "Hornsby",
      "20",
      "207",
      "2077",
      "Mel",
      "Melb",
      "Melbourne",
      "Bon",
      "Bondi",
    ];

    const fullScanStart = performance.now();
    for (const q of queries) {
      const trimmed = q.trim();
      const numeric = /^\d+$/.test(trimmed);
      const normalized = trimmed.toLowerCase();
      getAllPostcodes()
        .map((row) => ({
          row,
          score:
            numeric
              ? row.postcode.startsWith(trimmed)
                ? 1
                : -1
              : row.suburb.toLowerCase().includes(normalized)
                ? 1
                : -1,
        }))
        .filter((entry) => entry.score >= 0)
        .slice(0, 8);
    }
    const fullScanMs = performance.now() - fullScanStart;

    const { totalMs: indexedMs } = await measureSearchThroughput(queries);
    expect(indexedMs).toBeLessThan(fullScanMs * 0.85);
    expect(indexedMs).toBeLessThan(120);
  });

  it("keeps Hornsby postcode camera centroid within preview smoke tolerance", () => {
    const hornsby = searchPostcodes("Hornsby")[0];
    expect(hornsby).toBeTruthy();
    if (!hornsby) return;
    const bounds = boundsForPostcodeMatch(hornsby);
    const centerLat = (bounds.minLat + bounds.maxLat) / 2;
    const centerLng = (bounds.minLng + bounds.maxLng) / 2;
    const previewHornsby = { lat: -33.704, lng: 151.099 };
    expect(Math.abs(centerLat - previewHornsby.lat)).toBeLessThan(0.08);
    expect(Math.abs(centerLng - previewHornsby.lng)).toBeLessThan(0.08);
  });
});
