import { describe, expect, it } from "vitest";
import {
  informedSourcesPriceToCents,
  namespacedStationCode,
  normalizeFuelType,
  normalizeWaProductId,
} from "../lib/fuelApi/normalize";

describe("canonical fuel type normalisation", () => {
  it("keeps NSW and TAS FuelCheck codes", () => {
    for (const code of ["E10", "U91", "P95", "P98", "DL", "PDL", "LPG", "E85", "B20"]) {
      expect(normalizeFuelType(code, "nsw")).toBe(code);
      expect(normalizeFuelType(code, "tas")).toBe(code);
    }
  });

  it("maps Victorian Servo Saver codes", () => {
    expect(normalizeFuelType("DSL", "vic")).toBe("DL");
    expect(normalizeFuelType("PDSL", "vic")).toBe("PDL");
    expect(normalizeFuelType("U91", "vic")).toBe("U91");
    expect(normalizeFuelType("P95", "vic")).toBe("P95");
    expect(normalizeFuelType("E10", "vic")).toBe("E10");
    expect(normalizeFuelType("LPG", "vic")).toBe("LPG");
  });

  it("maps WA FuelWatch names and product ids", () => {
    expect(normalizeFuelType("ULP", "wa")).toBe("U91");
    expect(normalizeFuelType("PULP", "wa")).toBe("P95");
    expect(normalizeFuelType("98 RON", "wa")).toBe("P98");
    expect(normalizeFuelType("Diesel", "wa")).toBe("DL");
    expect(normalizeFuelType("Brand diesel", "wa")).toBe("PDL");
    expect(normalizeWaProductId(1)).toBe("U91");
    expect(normalizeWaProductId(2)).toBe("P95");
    expect(normalizeWaProductId(4)).toBe("DL");
    expect(normalizeWaProductId(6)).toBe("P98");
    expect(normalizeWaProductId(11)).toBe("PDL");
  });

  it("maps Informed Sources FuelIds and converts tenths of a cent", () => {
    expect(normalizeFuelType(2, "qld")).toBe("U91");
    expect(normalizeFuelType(12, "qld")).toBe("E10");
    expect(normalizeFuelType(5, "sa")).toBe("P95");
    expect(normalizeFuelType(8, "sa")).toBe("P98");
    expect(normalizeFuelType(3, "nt")).toBe("DL");
    expect(normalizeFuelType(14, "qld")).toBe("PDL");
    expect(normalizeFuelType(4, "qld")).toBe("LPG");
    expect(informedSourcesPriceToCents(1699)).toBe(169.9);
    expect(informedSourcesPriceToCents(9999)).toBeNull();
  });

  it("namespaces non-NSW station codes", () => {
    expect(namespacedStationCode("NSW", "1234")).toBe("1234");
    expect(namespacedStationCode("ACT", "88")).toBe("88");
    expect(namespacedStationCode("TAS", "1234")).toBe("TAS:1234");
    expect(namespacedStationCode("WA", "5678")).toBe("WA:5678");
    expect(namespacedStationCode("VIC", "abc")).toBe("VIC:abc");
  });
});
