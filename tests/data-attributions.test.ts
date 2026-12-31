import { describe, expect, it } from "vitest";
import { parseIngestProvider } from "../lib/fuelApi/providers";
import {
  SA_COPYRIGHT_NOTICE,
  SA_REPORT_WRONG_PRICE_URL,
  VIC_SERVO_SAVER_NOTICE,
  stationAttributionDisplay,
} from "../lib/data-attributions";

describe("parseIngestProvider", () => {
  it("accepts qld_sa_nt as a legacy alias for qld", () => {
    expect(parseIngestProvider("qld_sa_nt")).toBe("qld");
    expect(parseIngestProvider("qld")).toBe("qld");
    expect(parseIngestProvider("sa")).toBe("sa");
  });
});

describe("stationAttributionDisplay", () => {
  it("shows mandatory SA notice and report link", () => {
    const sa = stationAttributionDisplay({
      source: "informed_sources",
      state: "SA",
    });
    expect(sa.cardText).toBe(SA_COPYRIGHT_NOTICE);
    expect(sa.reportWrongPriceUrl).toBe(SA_REPORT_WRONG_PRICE_URL);
  });

  it("shows Queensland FPDAPI disclaimer on QLD stations", () => {
    const qld = stationAttributionDisplay({
      source: "informed_sources",
      state: "QLD",
      year: 2026,
    });
    expect(qld.cardText).toContain("State of Queensland (Department of Energy and Climate) 2026");
    expect(qld.reportWrongPriceUrl).toBeUndefined();
  });

  it("uses short credits for NSW, WA and the required Victoria notice", () => {
    expect(stationAttributionDisplay({ source: "nsw_fuelcheck", state: "NSW" }).cardText).toBe(
      "Data: NSW FuelCheck",
    );
    expect(stationAttributionDisplay({ source: "nsw_fuelcheck", state: "TAS" }).cardText).toBe(
      "Data: NSW FuelCheck (Tasmania)",
    );
    expect(stationAttributionDisplay({ source: "wa_fuelwatch", state: "WA" }).cardText).toBe(
      "Data: WA FuelWatch",
    );
    expect(stationAttributionDisplay({ source: "vic_servo_saver", state: "VIC" }).cardText).toBe(
      VIC_SERVO_SAVER_NOTICE,
    );
  });
});
