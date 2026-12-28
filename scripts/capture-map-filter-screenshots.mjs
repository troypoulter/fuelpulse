/* eslint-disable no-undef */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const OUT_DIR = "/opt/cursor/artifacts";
const BONDI =
  "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&sortBy=price&location=Bondi%20NSW%202026";

async function waitForMap(page) {
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 60_000 });
  await page.locator(".maplibregl-canvas").waitFor({ timeout: 60_000 });
  await page.waitForFunction(
    () => {
      const host = document.querySelector("[data-testid=station-map]");
      return Boolean(host && "__fuelMap" in host && host.__fuelMap);
    },
    undefined,
    { timeout: 60_000 },
  );
}

async function setTheme(page, theme) {
  await page.evaluate((next) => {
    const key = "fuelpulse:prefs";
    const parsed = JSON.parse(localStorage.getItem(key) || "{}");
    parsed.theme = next;
    localStorage.setItem(key, JSON.stringify(parsed));
    document.documentElement.classList.toggle("dark", next === "dark");
  }, theme);
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMap(page);
}

async function jumpToZoom(page, zoom) {
  await page.evaluate(async (z) => {
    const map = document.querySelector("[data-testid=station-map]").__fuelMap;
    const center = map.getCenter();
    map.jumpTo({ zoom: z, center, duration: 0 });
    await new Promise((resolve) => map.once("idle", resolve));
    map.panBy([0.5, 0.5], { duration: 0 });
    await new Promise((resolve) => map.once("idle", resolve));
  }, zoom);
  await page.waitForFunction(
    () =>
      document.querySelectorAll(
        ".fuel-price-pill.fuel-price-pill-visible:not(.fuel-price-pill-leaving)",
      ).length > 0,
    undefined,
    { timeout: 45_000 },
  );
  await page.waitForTimeout(400);
}

async function run() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${BASE_URL}${BONDI}`);
  await waitForMap(page);
  await jumpToZoom(page, 12);
  await setTheme(page, "light");
  await page.getByTestId("map-filter-row").screenshot({
    path: `${OUT_DIR}/map-filter-row-light-390x844.png`,
  });
  await setTheme(page, "dark");
  const isDark = await page.evaluate(() =>
    document.documentElement.classList.contains("dark"),
  );
  if (!isDark) throw new Error("dark theme did not apply");
  await page.getByTestId("map-filter-row").screenshot({
    path: `${OUT_DIR}/map-filter-row-dark-390x844.png`,
  });
  await page.screenshot({
    path: `${OUT_DIR}/map-pills-bondi-z12-dark-390x844.png`,
    fullPage: false,
  });
  await browser.close();
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});