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

async function openSheet(page) {
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 60_000 });
  await page.waitForFunction(
    () => document.querySelectorAll(".fuel-price-pill-visible").length > 0,
    undefined,
    { timeout: 90_000 },
  );
  await page.locator(".fuel-price-pill-visible").first().click();
  await page.getByTestId("station-sheet").waitFor();
  await page.waitForTimeout(450);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  for (const mode of ["light", "dark"]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: "block",
      colorScheme: mode,
    });
    const page = await context.newPage();
    await installSnapshotProxy(page);
    await page.goto(`${BASE_URL}${HORNSBY}`, { waitUntil: "domcontentloaded" });
    await openSheet(page);
    await page.screenshot({
      path: `${OUT_DIR}/hornsby-sheet-local-chip-${mode}.png`,
    });
    await page.evaluate(() => {
      const node = document.querySelector("[data-testid=station-local-comparison]");
      if (node) node.remove();
    });
    await page.waitForTimeout(150);
    await page.screenshot({
      path: `${OUT_DIR}/hornsby-sheet-no-local-chip-${mode}.png`,
    });
    await context.close();
  }
  await browser.close();
  console.log("saved local UI shots to", OUT_DIR);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});