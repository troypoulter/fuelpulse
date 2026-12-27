/* eslint-disable no-undef */
/**
 * One-off harness: map camera samples for 1.5s after closing the station sheet.
 * Usage: PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 node scripts/measure-sheet-close-jitter.mjs <label>
 */
import { chromium } from "@playwright/test";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const LABEL = process.argv[2] ?? "run";
const BONDI =
  "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026";
const CAPTURE_MS = 1500;
const SAMPLE_INTERVAL_MS = 16;

function countReversals(values, minDelta = 0.75) {
  let reversals = 0;
  let lastSign = 0;
  for (let i = 1; i < values.length; i += 1) {
    const delta = values[i] - values[i - 1];
    if (Math.abs(delta) < minDelta) continue;
    const sign = Math.sign(delta);
    if (lastSign !== 0 && sign !== lastSign) reversals += 1;
    lastSign = sign;
  }
  return reversals;
}

function analyze(samples) {
  if (samples.length < 2) {
    return {
      frames: samples.length,
      reversalsX: 0,
      reversalsY: 0,
      reversalsPadding: 0,
      maxPixelJump: 0,
      totalReversals: 0,
    };
  }
  const xs = samples.map((s) => s.px[0]);
  const ys = samples.map((s) => s.px[1]);
  const pad = samples.map((s) => s.paddingBottom);
  const focalLng = samples.map((s) => s.focalLng);
  const focalLat = samples.map((s) => s.focalLat);
  const x0 = xs[0];
  const y0 = ys[0];
  let maxPixelJump = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const dx = xs[i] - x0;
    const dy = ys[i] - y0;
    maxPixelJump = Math.max(maxPixelJump, Math.hypot(dx, dy));
  }
  const reversalsX = countReversals(xs);
  const reversalsY = countReversals(ys);
  const reversalsPadding = countReversals(pad);
  const reversalsFocalLng = countReversals(focalLng, 1e-7);
  const reversalsFocalLat = countReversals(focalLat, 1e-7);
  const paddingSwing = Math.max(...pad) - Math.min(...pad);
  return {
    frames: samples.length,
    reversalsX,
    reversalsY,
    reversalsPadding,
    reversalsFocalLng,
    reversalsFocalLat,
    paddingSwing: Math.round(paddingSwing * 10) / 10,
    maxPixelJump: Math.round(maxPixelJump * 10) / 10,
    totalReversals:
      reversalsX +
      reversalsY +
      reversalsPadding +
      reversalsFocalLng +
      reversalsFocalLat,
  };
}

async function sampleMap(page) {
  return page.evaluate(() => {
    const host = document.querySelector("[data-testid=station-map]");
    const map = host && "__fuelMap" in host ? host.__fuelMap : null;
    if (!map) return null;
    const center = map.getCenter();
    const projected = map.project(center);
    const padding = map.getPadding();
    const container = map.getContainer();
    const cx = container.clientWidth / 2;
    const cy = container.clientHeight * 0.35;
    const focal = map.unproject([cx, cy]);
    return {
      px: [projected.x, projected.y],
      focalLng: focal.lng,
      focalLat: focal.lat,
      lng: center.lng,
      lat: center.lat,
      zoom: map.getZoom(),
      paddingBottom: padding.bottom ?? 0,
    };
  });
}

async function run() {
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });

  await page.goto(`${BASE_URL}${BONDI}`);
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 60_000 });
  await page.locator(".maplibregl-canvas").waitFor({ timeout: 60_000 });
  await page.getByTestId("cheapest-nearby").waitFor({ timeout: 60_000 });
  await page.getByTestId("cheapest-nearby").click();
  await page.getByTestId("station-sheet").waitFor();
  await page.waitForTimeout(500);

  const samples = [];
  await page.getByLabel("Close").click();
  const frames = Math.ceil(CAPTURE_MS / SAMPLE_INTERVAL_MS);
  for (let i = 0; i < frames; i += 1) {
    const t = i * SAMPLE_INTERVAL_MS;
    const sample = await sampleMap(page);
    if (sample) samples.push({ t, ...sample });
    await page.waitForTimeout(SAMPLE_INTERVAL_MS);
  }

  await browser.close();
  const stats = analyze(samples);
  const out = { label: LABEL, ...stats };
  console.log(JSON.stringify(out, null, 2));
  return out;
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});