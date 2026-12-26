import { describe, expect, it } from "vitest";
import { formatTomorrowPriceCallout } from "../lib/tomorrow";

describe("WA tomorrow price callouts", () => {
  it("formats a drop in green-ready copy", () => {
    expect(formatTomorrowPriceCallout(192.9, 184.9)).toEqual({
      tone: "drop",
      delta: -8,
      label: "Tomorrow 184.9c (-8.0c)",
      detail: "",
    });
  });

  it("formats a jump and optional 6am copy", () => {
    expect(
      formatTomorrowPriceCallout(192.9, 204.9, { includeEffectiveCopy: true }),
    ).toEqual({
      tone: "jump",
      delta: 12,
      label: "Tomorrow 204.9c (+12.0c)",
      detail: "From 6am tomorrow",
    });
  });

  it("can omit an unchanged tomorrow price", () => {
    expect(formatTomorrowPriceCallout(180, 180, { omitUnchanged: true })).toBeNull();
    expect(formatTomorrowPriceCallout(180, 180)?.label).toBe("Tomorrow same");
  });
});
