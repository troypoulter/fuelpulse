/* eslint-disable no-undef */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const SNAPSHOT_ORIGIN = (process.env.FUEL_SNAPSHOT_ORIGIN ?? "").replace(/\/$/, "");
const OUT_DIR = process.env.HORNSBY_SHOT_DIR ?? "/opt/cursor/artifacts";
const HORNSBY =
  "/search?lat=-33.7047&long=151.0993&fuelType=E10&radius=8&sortBy=price&location=Hornsby%20NSW%202077";
const CENTER = { lng: 151.0993, lat: -33.7047 };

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
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 60_000 });
  await page.locator(".maplibregl-canvas").waitFor({ timeout: 60_000 });
  await page.waitForFunction(
    () => Boolean(document.querySelector("[data-testid=station-map]")?.__fuelMap),
    undefined,
    { timeout: 60_000 },
  );
  await page.waitForFunction(
    () => document.querySelectorAll(".fuel-price-pill[data-station-id]").length > 0,
    undefined,
    { timeout: 60_000 },
  );
}

async function jumpAndWait(page, zoom) {
  await page.evaluate(
    async ({ zoom: nextZoom, center }) => {
      const map = document.querySelector("[data-testid=station-map]").__fuelMap;
      map.jumpTo({ center, zoom: nextZoom, duration: 0 });
      await new Promise((resolve) => {
        if (!map.isMoving() && !map.isZooming()) {
          resolve();
          return;
        }
        map.once("idle", resolve);
      });
    },
    { zoom, center: CENTER },
  );
  await page.waitForFunction(
    () => {
      const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
      return Boolean(
        map && map.isStyleLoaded() && !map.isMoving() && !map.isZooming() && map.areTilesLoaded(),
      );
    },
    undefined,
    { timeout: 60_000 },
  );
  await page.waitForTimeout(400);
}

async function run() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  await installSnapshotProxy(page);
  await page.goto(`${BASE_URL}${HORNSBY}`, { waitUntil: "domcontentloaded" });
  await waitReady(page);
  for (const zoom of [12, 13, 14]) {
    await jumpAndWait(page, zoom);
    const tiles = await page.evaluate(() => {
      const map = document.querySelector("[data-testid=station-map]").__fuelMap;
      return {
        zoom: map.getZoom(),
        tiles: map.areTilesLoaded(),
        pills: document.querySelectorAll(".fuel-price-pill[data-station-id]").length,
      };
    });
    if (!tiles.tiles || tiles.pills < 1) {
      throw new Error(`Hornsby z${zoom} not ready: ${JSON.stringify(tiles)}`);
    }
    await page.screenshot({
      path: `${OUT_DIR}/map-hornsby-z${zoom}-390x844.png`,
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
