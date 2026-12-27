import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const host = "127.0.0.1";
const port = 4399;
const serverEntry = join(process.cwd(), ".output/server/index.mjs");

let server: ChildProcess | null = null;

async function waitForServerReady(timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://${host}:${port}/`, { redirect: "manual" });
      if (res.status > 0) return;
    } catch {
      // keep polling
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Production server did not become ready");
}

describe("home route HTTP", () => {
  beforeAll(async () => {
    if (!existsSync(serverEntry)) {
      return;
    }
    server = spawn(
      process.execPath,
      [serverEntry],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          HOST: host,
          PORT: String(port),
          SKIP_ENV_VALIDATION: "true",
          DATABASE_URL: "file:./fuelpulse_example.db",
        },
        stdio: "ignore",
      },
    );
    await waitForServerReady();
  }, 30_000);

  afterAll(() => {
    server?.kill("SIGTERM");
    server = null;
  });

  it("GET / returns 200 without a search redirect", async ({ skip }) => {
    if (!existsSync(serverEntry)) {
      skip();
      return;
    }
    const res = await fetch(`http://${host}:${port}/`, { redirect: "manual" });
    expect(res.status).toBe(200);
  });

  it("GET / with trends params returns 200 without stuffing defaults", async ({
    skip,
  }) => {
    if (!existsSync(serverEntry)) {
      skip();
      return;
    }
    const url = `http://${host}:${port}/?tab=trends&area=greater-sydney&fuel=U91&range=90d`;
    const res = await fetch(url, { redirect: "manual" });
    expect(res.status).toBe(200);
  });
});