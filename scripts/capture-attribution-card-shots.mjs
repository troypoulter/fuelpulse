/* eslint-disable no-undef */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3001").replace(/\/$/, "");
const OUT = "/opt/cursor/artifacts";
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
await context.addInitScript(() => {
  localStorage.clear();
  sessionStorage.clear();
});
const page = await context.newPage();

const hornsby = `${BASE}/search?lat=-33.7047&long=151.0993&fuelType=E10&radius=8&sortBy=price&location=Hornsby%20NSW%202077&tab=list`;
await page.goto(hornsby, { waitUntil: "networkidle" });
await page.getByTestId("station-card").first().waitFor({ timeout: 60_000 });
await page
  .getByTestId("station-source-line")
  .filter({ hasText: "NSW FuelCheck" })
  .first()
  .waitFor({ timeout: 10_000 });
await page
  .getByTestId("station-card")
  .first()
  .screenshot({ path: `${OUT}/hornsby-station-card-attribution-390x844.png` });

const adelaide = `${BASE}/search?lat=-34.9285&long=138.6007&fuelType=E10&radius=15&sortBy=price&location=Adelaide%20SA%205000&tab=list`;
await page.goto(adelaide, { waitUntil: "networkidle" });
await page.getByTestId("station-card").first().waitFor({ timeout: 60_000 });
await page.getByTestId("station-report-wrong-price").waitFor({ timeout: 10_000 });
await page
  .getByTestId("station-card")
  .first()
  .screenshot({ path: `${OUT}/adelaide-sa-station-card-attribution-390x844.png` });

await browser.close();
console.log("Screenshots saved to", OUT);
