import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const host = "127.0.0.1";
const port = 4401;
const base = `http://${host}:${port}`;
const serverEntry = join(process.cwd(), ".output/server/index.mjs");

let server: ChildProcess | null = null;

async function waitForServerReady(timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${base}/`, { redirect: "manual" });
      if (res.status > 0) return;
    } catch {
      // keep polling
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Production server did not become ready");
}

function pickMeta(html: string, name: string): string | null {
  const direct = new RegExp(
    `<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']*)`,
    "i",
  ).exec(html);
  if (direct) return direct[1] ?? null;
  const reverse = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+name=["']${name}["']`,
    "i",
  ).exec(html);
  return reverse?.[1] ?? null;
}

describe("platform HTTP routing and SEO", () => {
  beforeAll(async () => {
    if (!existsSync(serverEntry)) {
      return;
    }
    server = spawn(process.execPath, [serverEntry], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        HOST: host,
        PORT: String(port),
        SKIP_ENV_VALIDATION: "true",
        DATABASE_URL: "file:./fuelpulse_example.db",
      },
      stdio: "ignore",
    });
    await waitForServerReady();
  }, 30_000);

  afterAll(() => {
    server?.kill("SIGTERM");
    server = null;
  });

  it("redirects bare /search to home", async ({ skip }) => {
    if (!existsSync(serverEntry)) {
      skip();
      return;
    }
    const res = await fetch(`${base}/search`, { redirect: "manual" });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("/");
  });

  it("returns 404 with noindex for unknown app paths", async ({ skip }) => {
    if (!existsSync(serverEntry)) {
      skip();
      return;
    }
    const res = await fetch(`${base}/does-not-exist`, { redirect: "manual" });
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain('data-testid="app-not-found"');
    expect(pickMeta(html, "robots")).toMatch(/noindex/i);
  });

  it("returns 404 for invalid and missing station slugs", async ({ skip }) => {
    if (!existsSync(serverEntry)) {
      skip();
      return;
    }
    for (const path of ["/stations/abc", "/stations/999999"]) {
      const res = await fetch(`${base}${path}`, { redirect: "manual" });
      expect(res.status).toBe(404);
      const html = await res.text();
      expect(html).toContain('data-testid="station-not-found"');
      expect(pickMeta(html, "robots")).toMatch(/noindex/i);
    }
  });

  it("canonicalises legacy station slug redirects", async ({ skip }) => {
    if (!existsSync(serverEntry)) {
      skip();
      return;
    }
    const res = await fetch(`${base}/stations/0001`, { redirect: "manual" });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("/stations/1");
  });

  it("serves search HTML with normalized canonical", async ({ skip }) => {
    if (!existsSync(serverEntry)) {
      skip();
      return;
    }
    const res = await fetch(
      `${base}/search?long=151.27&lat=-33.89&fuelType=E10&location=Bondi`,
      { redirect: "manual" },
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Cheapest E10 fuel near Bondi");
    expect(html).toMatch(/rel="canonical" href="https:\/\/fuelpulse\.troypoulter\.com\/search\?/);
  });
});