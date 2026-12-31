/* eslint-disable no-undef */
/**
 * Phone screenshots at fixed zooms around Hornsby (or any BASE_URL).
 * Usage: PLAYWRIGHT_BASE_URL=https://fuelpulse.troypoulter.com PREFIX=before node scripts/capture-map-zoom-compare.mjs
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const SNAPSHOT_ORIGIN = (process.env.FUEL_SNAPSHOT_ORIGIN ?? "").replace(/\/$/, "");
const OUT_DIR = process.env.HORNSBY_SHOT_DIR ?? "/opt/cursor/artifacts";
const PREFIX = process.env.PREFIX ?? "shot";
const HORNSBY =
  "/search?lat=-33.7047&long=151.0993&fuelType=E10&radius=8&sortBy=price&location=Hornsby%20NSW%202077";
const CENTER = { lng: 151.0993, lat: -33.7047 };
const ZOOMS = [4, 6, 9, 12];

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

async function waitReady(page) {
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 90_000 });
  await page.locator(".maplibregl-canvas").waitFor({ timeout: 90_000 });
  await page.waitForFunction(
    () => Boolean(document.querySelector("[data-testid=station-map]")?.__fuelMap),
    undefined,
    { timeout: 90_000 },
  );
  await page.getByTestId("cheapest-nearby").waitFor({ timeout: 90_000 });
  await page.waitForTimeout(1200);
}

async function jumpAndWait(page, zoom) {
  await page.evaluate(
    async ({ zoom: nextZoom, center }) => {
      const map = document.querySelector("[data-testid=station-map]").__fuelMap;
      map.stop();
      map.jumpTo({ center, zoom: nextZoom, duration: 0 });
      await Promise.race([
        new Promise((resolve) => map.once("idle", resolve)),
        new Promise((resolve) => setTimeout(resolve, 10_000)),
      ]);
    },
    { zoom, center: CENTER },
  );
  const settled = await page.evaluate(() => {
    const map = document.querySelector("[data-testid=station-map]").__fuelMap;
    return map.getZoom();
  });
  if (Math.abs(settled - zoom) > 0.05) {
    throw new Error(`Expected zoom ${zoom}, got ${settled}`);
  }
  await page.waitForTimeout(800);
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
  await waitReady(page);
  for (const zoom of ZOOMS) {
    await jumpAndWait(page, zoom);
    await page.screenshot({
      path: `${OUT_DIR}/${PREFIX}-z${zoom}.png`,
      fullPage: false,
    });
  }
  await context.close();
  await browser.close();
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
