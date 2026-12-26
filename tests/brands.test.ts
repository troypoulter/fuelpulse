import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BRAND_IDS, brandLogoFiles, brandLogoSrc, resolveBrandId } from "../lib/brands";

describe("brand matching", () => {
  it("normalizes Australian brand variants", () => {
    expect(resolveBrandId("7-Eleven")).toBe("seven-eleven");
    expect(resolveBrandId("7 Eleven")).toBe("seven-eleven");
    expect(resolveBrandId("Ampol Foodary")).toBe("ampol");
    expect(resolveBrandId("EG Ampol")).toBe("eg-ampol");
    expect(resolveBrandId("Coles Express")).toBe("coles");
    expect(resolveBrandId("Reddy Express")).toBe("reddy");
    expect(resolveBrandId("BP Connect")).toBe("bp");
    expect(resolveBrandId("Caltex")).toBe("caltex");
    expect(resolveBrandId("Woolworths")).toBe("woolworths");
    expect(resolveBrandId("Everyday Rewards")).toBe("everyday");
    expect(resolveBrandId("Enhance")).toBe("enhance");
    expect(resolveBrandId("Westside Petroleum")).toBe("westside");
    expect(resolveBrandId("Independent Fuel Co")).toBe("independent");
  });

  it("points every brand at a vendored local logo file", () => {
    for (const id of BRAND_IDS) {
      const src = brandLogoSrc(id);
      expect(src.startsWith("/brands/")).toBe(true);
      expect(existsSync(`public${src}`)).toBe(true);
    }
    expect(brandLogoFiles()).toHaveLength(BRAND_IDS.length);
    expect(brandLogoSrc("Unknown Servo")).toBe("/brands/independent.svg");
  });
});
