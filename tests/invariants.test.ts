import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const fixtureRoot = join(process.cwd(), ".tmp-invariant-fixtures");
const checker = join(process.cwd(), "scripts/check-fuelpulse-invariants.mjs");

function runChecker(cwd: string) {
  try {
    execFileSync(process.execPath, [checker], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, stderr: "" };
  } catch (error) {
    const err = error as { stderr?: string; stdout?: string };
    return { ok: false, stderr: `${err.stderr ?? ""}${err.stdout ?? ""}` };
  }
}

describe("fuelpulse invariant checker", () => {
  beforeEach(() => {
    rmSync(fixtureRoot, { recursive: true, force: true });
    mkdirSync(join(fixtureRoot, "src"), { recursive: true });
    mkdirSync(join(fixtureRoot, "tests/e2e"), { recursive: true });
  });

  afterEach(() => {
    rmSync(fixtureRoot, { recursive: true, force: true });
  });

  it("flags h-screen in src", () => {
    writeFileSync(join(fixtureRoot, "src", "bad.tsx"), 'export const c = "h-screen";');
    const result = runChecker(fixtureRoot);
    expect(result.ok).toBe(false);
    expect(result.stderr).toContain("no-fixed-viewport-height");
  });

  it("allows dvh in src", () => {
    writeFileSync(join(fixtureRoot, "src", "ok.tsx"), 'export const c = "min-h-dvh";');
    const result = runChecker(fixtureRoot);
    expect(result.ok).toBe(true);
  });

  it("flags waitForTimeout in e2e", () => {
    writeFileSync(join(fixtureRoot, "tests/e2e", "bad.spec.ts"), "await page.waitForTimeout(500);");
    const result = runChecker(fixtureRoot);
    expect(result.ok).toBe(false);
    expect(result.stderr).toContain("no-wait-for-timeout");
  });
});
