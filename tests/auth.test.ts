import { describe, expect, it } from "vitest";
import { timingSafeEqualString } from "../lib/auth";

describe("timing-safe token comparison", () => {
  it("accepts matching tokens and rejects mismatches", () => {
    expect(timingSafeEqualString("secret-token", "secret-token")).toBe(true);
    expect(timingSafeEqualString("secret-token", "other-token")).toBe(false);
    expect(timingSafeEqualString("short", "much-longer-token")).toBe(false);
  });
});
