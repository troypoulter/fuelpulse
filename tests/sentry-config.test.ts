import { afterEach, describe, expect, it } from "vitest";
import { getSentryEnvironment } from "../lib/sentry/config";

const ORIGINAL_ENV = {
  VERCEL_ENV: process.env.VERCEL_ENV,
  VITE_VERCEL_ENV: process.env.VITE_VERCEL_ENV,
  NODE_ENV: process.env.NODE_ENV,
};

afterEach(() => {
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe("getSentryEnvironment", () => {
  it("prefers VERCEL_ENV so preview deploys are not tagged production", () => {
    process.env.VERCEL_ENV = "preview";
    process.env.NODE_ENV = "production";
    expect(getSentryEnvironment()).toBe("preview");
  });

  it("reads VITE_VERCEL_ENV for client bundles", () => {
    delete process.env.VERCEL_ENV;
    expect(
      getSentryEnvironment({
        VITE_VERCEL_ENV: "preview",
        MODE: "production",
      }),
    ).toBe("preview");
  });

  it("falls back to NODE_ENV and then development", () => {
    delete process.env.VERCEL_ENV;
    delete process.env.VITE_VERCEL_ENV;
    process.env.NODE_ENV = "test";
    expect(getSentryEnvironment()).toBe("test");

    delete process.env.NODE_ENV;
    expect(getSentryEnvironment()).toBe("development");
  });
});
