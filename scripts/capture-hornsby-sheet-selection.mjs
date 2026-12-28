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

const DEMO_HIGHLIGHT_CSS = `
  .fuel-screenshot-demo-highlight .fuel-price-pill-selected {
    outline: 2px solid #0a0a0a;
    outline-offset: 2px;
    transform: scale(1.06);
  }
  .dark .fuel-screenshot-demo-highlight .fuel-price-pill-selected {
    outline-color: #fafafa;
  }
`;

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

async function openFirstStation(page) {
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 60_000 });
  await page.waitForFunction(
    () => document.querySelectorAll(".fuel-price-pill-visible").length > 0,
    undefined,
    { timeout: 90_000 },
  );
  await page.locator(".fuel-price-pill-visible").first().click();
  await page.getByTestId("station-sheet").waitFor({ state: "visible" });
  await page.waitForTimeout(600);
}

async function shot(page, path, demoHighlight) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle("fuel-screenshot-demo-highlight", on);
  }, demoHighlight);
  await page.waitForTimeout(250);
  await page.screenshot({ path, fullPage: false });
}

async function captureMode(browser, mode, colorScheme) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
    colorScheme: mode,
  });
  const page = await context.newPage();
  await page.addStyleTag({ content: DEMO_HIGHLIGHT_CSS });
  await installSnapshotProxy(page);
  await page.goto(`${BASE_URL}${HORNSBY}`, { waitUntil: "domcontentloaded" });
  await openFirstStation(page);
  const suffix = `${colorScheme}.png`;
  await shot(
    page,
    `${OUT_DIR}/hornsby-sheet-selection-without-highlight-${suffix}`,
    false,
  );
  await shot(
    page,
    `${OUT_DIR}/hornsby-sheet-selection-with-highlight-${suffix}`,
    true,
  );
  await context.close();
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  await captureMode(browser, "light", "light");
  await captureMode(browser, "dark", "dark");
  await browser.close();
  console.log("saved to", OUT_DIR);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});