import { describe, expect, it } from "vitest";
import { brandLogoMarkup, resolveBrandId } from "../lib/brands";

describe("brand matching", () => {
  it("normalizes Australian brand variants", () => {
    expect(resolveBrandId("7-Eleven")).toBe("seven-eleven");
    expect(resolveBrandId("7 Eleven")).toBe("seven-eleven");
    expect(resolveBrandId("Ampol Foodary")).toBe("ampol");
    expect(resolveBrandId("EG Ampol")).toBe("eg-ampol");
    expect(resolveBrandId("Coles Express")).toBe("coles");
    expect(resolveBrandId("Reddy Express")).toBe("coles");
    expect(resolveBrandId("BP Connect")).toBe("bp");
    expect(resolveBrandId("Caltex")).toBe("ampol");
    expect(resolveBrandId("Independent Fuel Co")).toBe("independent");
  });

  it("returns inline SVG for known and fallback brands", () => {
    expect(brandLogoMarkup("BP")).toContain("<svg");
    expect(brandLogoMarkup("Unknown Servo")).toContain("<svg");
  });
});
