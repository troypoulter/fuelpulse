import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BRAND_IDS,
  brandLabel,
  brandLogoFiles,
  brandLogoSrc,
  formatStationAddress,
  formatStationName,
  resolveBrandId,
} from "../lib/brands";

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

  it("matches OTR before leftover Shell naming", () => {
    expect(resolveBrandId("OTR")).toBe("otr");
    expect(resolveBrandId("On The Run")).toBe("otr");
    expect(resolveBrandId("Shell", "OTR Hindmarsh")).toBe("otr");
    expect(resolveBrandId("OTR Shell")).toBe("otr");
    expect(resolveBrandId("Shell Coles Express")).toBe("coles");
    expect(resolveBrandId("Shell")).toBe("shell");
    expect(brandLabel("OTR", "OTR Shell Glenelg")).toBe("OTR");
    expect(brandLogoSrc("Shell", "OTR Norwood")).toBe("/brands/otr.svg");
  });

  it("preserves unknown provider brand strings instead of collapsing them to Independent", () => {
    expect(resolveBrandId("Lowes Petroleum")).toBe("independent");
    expect(brandLabel("Lowes Petroleum")).toBe("Lowes Petroleum");
    expect(brandLabel("X Convenience")).toBe("X Convenience");
    expect(brandLabel("Independent")).toBe("Independent");
    expect(brandLabel("")).toBe("Independent");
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

describe("formatStationName", () => {
  it("title-cases ALL-CAPS station names and keeps brand acronyms", () => {
    expect(formatStationName("AMPOL FOODARY HORNSBY")).toBe("Ampol Foodary Hornsby");
    expect(formatStationName("BP CONNECT HORNSBY")).toBe("BP Connect Hornsby");
    expect(formatStationName("OTR SHELL GLENELG")).toBe("OTR Shell Glenelg");
    expect(formatStationName("EG AMPOL BONDI")).toBe("EG Ampol Bondi");
    expect(formatStationName("7-ELEVEN HORNSBY")).toBe("7-Eleven Hornsby");
    expect(formatStationName("METRO PETROL M1 NSW")).toBe("Metro Petrol M1 NSW");
  });

  it("leaves mixed-case names unchanged", () => {
    expect(formatStationName("Bondi Beach 7-Eleven")).toBe("Bondi Beach 7-Eleven");
  });

  it("title-cases shouty words inside mixed-case station names", () => {
    expect(formatStationName("United Terrey HILLS")).toBe("United Terrey Hills");
    expect(formatStationName("7-Eleven RIVERSTONE")).toBe("7-Eleven Riverstone");
    expect(formatStationName("BP Connect HORNSBY NSW")).toBe("BP Connect Hornsby NSW");
    expect(formatStationName("Metro PETROL M1")).toBe("Metro Petrol M1");
    expect(formatStationName("Ampol Foodary 24/7 CBD")).toBe("Ampol Foodary 24/7 CBD");
  });
});

describe("formatStationAddress", () => {
  it("title-cases ALL-CAPS street addresses and keeps state codes", () => {
    expect(formatStationAddress("275 PACIFIC HWY Hornsby NSW 2077")).toBe(
      "275 Pacific Hwy Hornsby NSW 2077",
    );
    expect(formatStationAddress("169-171 PENNANT HILLS RD, THORNLEIGH NSW 2120")).toBe(
      "169-171 Pennant Hills Rd, Thornleigh NSW 2120",
    );
    expect(formatStationAddress("CNR PACIFIC HWY BRIDGE RD HORNSBY NSW 2077")).toBe(
      "Cnr Pacific Hwy Bridge Rd Hornsby NSW 2077",
    );
    expect(formatStationAddress("12 M1 MOTORWAY NSW 2086")).toBe("12 M1 Motorway NSW 2086");
    expect(formatStationAddress("8 A1 HWY NSW 2250")).toBe("8 A1 Hwy NSW 2250");
  });
});
