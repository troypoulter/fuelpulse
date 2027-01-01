import { describe, expect, it } from "vitest";
import {
  USER_FACING_FUEL_ERROR,
  getSafeErrorMessage,
  isUnsafeErrorMessage,
  toUserFacingFuelError,
} from "../lib/errors";
import { resolvePipelineHttpStatus } from "../lib/fuelApi/pipeline-http-status";

describe("sanitized error handling", () => {
  it("never returns raw SQL or Drizzle messages to users", () => {
    const drizzleError = new Error(
      'Failed query: select "id", "stationCode" from "prices" where "stationCode" in (?, ?)',
    );

    expect(isUnsafeErrorMessage(drizzleError.message)).toBe(true);
    expect(getSafeErrorMessage(drizzleError)).toBe(USER_FACING_FUEL_ERROR);
    expect(toUserFacingFuelError(drizzleError).message).toBe(USER_FACING_FUEL_ERROR);
    expect(toUserFacingFuelError(drizzleError).message).not.toMatch(/Failed query|select /i);
  });

  it("uses the same friendly message for unexpected errors", () => {
    expect(getSafeErrorMessage(new Error("ECONNREFUSED"))).toBe(USER_FACING_FUEL_ERROR);
    expect(getSafeErrorMessage("boom")).toBe(USER_FACING_FUEL_ERROR);
  });

  it("maps pipeline failures to HTTP 502 only when ingest/reconcile failed", () => {
    expect(
      resolvePipelineHttpStatus({
        success: true,
        results: [{ skipped: false }],
        errors: [],
      }),
    ).toBe(200);

    expect(
      resolvePipelineHttpStatus({
        success: false,
        results: [{ skipped: false, error: "BLOCKED" }],
        errors: [{ step: "ingest" }],
      }),
    ).toBe(502);

    expect(
      resolvePipelineHttpStatus({
        success: false,
        results: [],
        errors: [{ step: "snapshots" }],
      }),
    ).toBe(200);
  });
});
