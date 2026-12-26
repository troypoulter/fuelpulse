import { describe, expect, it } from "vitest";
import { buildReconcileWorkflowParams } from "../lib/fuelApi/reconcile-api";
import { assertValidReconcileWorkflowParams } from "../src/workflows/reconcile-stations";

describe("reconcile workflow API helpers", () => {
  it("builds serializable workflow params from request fields", () => {
    expect(
      buildReconcileWorkflowParams({
        provider: "nsw_tas",
        step: "reconcile",
        state: null,
        skipSnapshots: true,
      }),
    ).toEqual({
      provider: "nsw_tas",
      step: "reconcile",
      state: null,
      skipSnapshots: true,
    });
  });

  it("rejects invalid workflow params", () => {
    expect(() =>
      assertValidReconcileWorkflowParams({
        provider: "nsw_tas",
        step: "reconcile",
        state: null,
        skipSnapshots: false,
      }),
    ).not.toThrow();

    expect(() =>
      assertValidReconcileWorkflowParams({
        provider: "not-a-provider" as "wa",
        step: "reconcile",
        state: null,
        skipSnapshots: false,
      }),
    ).toThrow(/Invalid reconcile provider/);

    expect(() =>
      assertValidReconcileWorkflowParams({
        provider: "wa",
        step: "not-a-step" as "reconcile",
        state: null,
        skipSnapshots: false,
      }),
    ).toThrow(/Invalid reconcile step/);
  });
});