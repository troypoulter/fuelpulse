import { describe, expect, it } from "vitest";
import {
  parseIngestProvider,
  PROVIDER_STATES,
} from "../lib/fuelApi/providers";
import { formatPrice, formatSavings } from "../lib/format";

describe("ingest providers", () => {
  it("parses supported provider names", () => {
    expect(parseIngestProvider("nsw_tas")).toBe("nsw_tas");
    expect(parseIngestProvider("WA")).toBe("wa");
    expect(parseIngestProvider("qld_sa_nt")).toBe("qld_sa_nt");
    expect(parseIngestProvider("nope")).toBeNull();
  });

  it("maps providers onto the states they refresh", () => {
    expect(PROVIDER_STATES.nsw_tas).toEqual(["NSW", "ACT", "TAS"]);
    expect(PROVIDER_STATES.wa).toEqual(["WA"]);
    expect(PROVIDER_STATES.qld_sa_nt).toEqual(["QLD", "SA", "NT"]);
  });
});

describe("price formatting", () => {
  it("renders compact mono-friendly price and savings labels", () => {
    expect(formatPrice(176.8)).toBe("176.8c");
    expect(formatSavings(6.4)).toBe("-$6.40");
  });
});
