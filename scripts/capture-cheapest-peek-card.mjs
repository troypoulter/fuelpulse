/* eslint-disable no-undef */
/**
 * Expanded cheapest-nearby peek panel (phone).
 * Usage: PLAYWRIGHT_BASE_URL=... PREFIX=before node scripts/capture-cheapest-peek-card.mjs
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const SNAPSHOT_ORIGIN = (process.env.FUEL_SNAPSHOT_ORIGIN ?? "").replace(/\/$/, "");
const OUT_DIR = process.env.HORNSBY_SHOT_DIR ?? "/opt/cursor/artifacts";
const PREFIX = process.env.PREFIX ?? "card";
const HORNSBY =
  "/search?lat=-33.7047&long=151.0993&fuelType=E10&radius=8&sortBy=price&location=Hornsby%20NSW%202077";

async function installSnapshotProxy(page) {
  if (!SNAPSHOT_ORIGIN) return;
  await page.route("**/api/snapshot**", async (route) => {
    const url = new URL(route.request().url());
    const response = await fetch(`${SNAPSHOT_ORIGIN}${url.pathname}${url.search}`);
    await route.fulfill({
      status: response.status,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
      body: Buffer.from(await response.arrayBuffer()),
    });
  });
}

async function run() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  await installSnapshotProxy(page);
  await page.goto(`${BASE_URL}${HORNSBY}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 90_000 });
  await page.getByTestId("cheapest-nearby").waitFor({ timeout: 90_000 });
  await page.getByTestId("cheapest-peek-toggle").click();
  await page.getByTestId("cheapest-peek-panel").waitFor({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  await page.screenshot({
    path: `${OUT_DIR}/${PREFIX}-card.png`,
    fullPage: false,
  });
  await context.close();
  await browser.close();
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
