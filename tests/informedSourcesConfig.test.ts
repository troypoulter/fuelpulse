import { describe, expect, it } from "vitest";
import { QLD_FPDAPI_REGION, SA_FPDAPI_REGION } from "../lib/fuelApi/adapters/informedSources";

describe("informedSources FPDAPI region config", () => {
  it("points SA at SAFPIS with geoRegionId 4", () => {
    expect(SA_FPDAPI_REGION.host).toBe("https://fppdirectapi-prod.safuelpricinginformation.com.au");
    expect(SA_FPDAPI_REGION.geoRegionId).toBe(4);
    expect(SA_FPDAPI_REGION.state).toBe("SA");
  });

  it("keeps Queensland on the Fuel Prices QLD host", () => {
    expect(QLD_FPDAPI_REGION.host).toBe("https://fppdirectapi-prod.fuelpricesqld.com.au");
    expect(QLD_FPDAPI_REGION.geoRegionId).toBe(1);
  });
});
