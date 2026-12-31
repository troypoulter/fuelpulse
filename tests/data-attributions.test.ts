import { describe, expect, it } from "vitest";
import { parseIngestProvider } from "../lib/fuelApi/providers";
import { AU_STATES } from "../lib/states";
import {
  SA_COPYRIGHT_NOTICE,
  SA_REPORT_WRONG_PRICE_URL,
  VIC_SERVO_SAVER_NOTICE,
  attributionKeyForState,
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
  it("maps every active coverage state to a public data credit", () => {
    expect(attributionKeyForState("NSW")).toBe("nsw_fuelcheck");
    expect(attributionKeyForState("ACT")).toBe("nsw_fuelcheck_act");
    expect(attributionKeyForState("TAS")).toBe("nsw_fuelcheck_tas");
    expect(attributionKeyForState("WA")).toBe("wa_fuelwatch");
    expect(attributionKeyForState("QLD")).toBe("qld_fpdapi");
    expect(attributionKeyForState("SA")).toBe("sa_safpis");
    expect(attributionKeyForState("VIC")).toBe("vic_servo_saver");
  });

  it("ignores internal snapshot source ids and uses state only", () => {
    expect(stationAttributionDisplay({ state: "NSW" })?.cardText).toBe("Data: NSW FuelCheck");
    expect(stationAttributionDisplay({ state: "ACT" })?.cardText).toBe("Data: NSW FuelCheck (ACT)");
    expect(stationAttributionDisplay({ state: "TAS" })?.cardText).toBe(
      "Data: NSW FuelCheck (Tasmania)",
    );
    expect(stationAttributionDisplay({ state: "WA" })?.cardText).toBe("Data: WA FuelWatch");
    expect(stationAttributionDisplay({ state: "QLD", year: 2026 })?.cardText).toContain(
      "State of Queensland (Department of Energy and Climate) 2026",
    );
    expect(stationAttributionDisplay({ state: "SA" })?.cardText).toBe(SA_COPYRIGHT_NOTICE);
    expect(stationAttributionDisplay({ state: "SA" })?.reportWrongPriceUrl).toBe(
      SA_REPORT_WRONG_PRICE_URL,
    );
    expect(stationAttributionDisplay({ state: "VIC" })?.cardText).toBe(VIC_SERVO_SAVER_NOTICE);
  });

  it("returns null for unsupported states", () => {
    expect(stationAttributionDisplay({ state: "NT" })).toBeNull();
    expect(stationAttributionDisplay({ state: "" })).toBeNull();
    for (const state of AU_STATES) {
      if (state === "NT") continue;
      expect(stationAttributionDisplay({ state })).not.toBeNull();
    }
  });
});
