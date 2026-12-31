/* eslint-disable no-undef */
/**
 * Frame smoothness + time-to-first-render at fixed zooms (Hornsby search, phone viewport).
 * Usage: PLAYWRIGHT_BASE_URL=... LABEL=before node scripts/measure-hornsby-zoom-perf.mjs
 */
import { chromium } from "@playwright/test";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const LABEL = process.env.LABEL ?? "run";
const HORNSBY =
  "/search?lat=-33.7047&long=151.0993&fuelType=E10&radius=8&sortBy=price&location=Hornsby%20NSW%202077";
const CENTER = { lng: 151.0993, lat: -33.7047 };
const ZOOMS = [4, 6, 9, 12];
const PAN = { dx: -100, dy: 55 };
const SNAPSHOT_ORIGIN = (process.env.FUEL_SNAPSHOT_ORIGIN ?? "").replace(/\/$/, "");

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

async function measureZoom(page, zoom) {
  const t0 = Date.now();
  await page.evaluate(
    async ({ zoom: z, center }) => {
      const map = document.querySelector("[data-testid=station-map]").__fuelMap;
      map.stop();
      map.jumpTo({ center, zoom: z, duration: 0 });
      await Promise.race([
        new Promise((resolve) => map.once("idle", resolve)),
        new Promise((resolve) => setTimeout(resolve, 8000)),
      ]);
    },
    { zoom, center: CENTER },
  );
  const jumpIdleMs = Date.now() - t0;

  const layerStats = await page.evaluate(({ expectedZoom }) => {
    const map = document.querySelector("[data-testid=station-map]").__fuelMap;
    const actualZoom = map.getZoom();
    const clusterBadges = document.querySelectorAll(".fuel-cluster-badge").length;
    let renderedDots = 0;
    if (actualZoom < 11) {
      try {
        renderedDots = map.queryRenderedFeatures(
          [
            [60, 220],
            [200, 400],
            [320, 600],
          ],
          { layers: ["unclustered"] },
        ).length;
      } catch {
        renderedDots = 0;
      }
    }
    const pills = document.querySelectorAll(".fuel-price-pill[data-station-id]").length;
    const source = map.getSource("stations");
    let sourceCount = 0;
    try {
      sourceCount = source?.serialize?.().data?.features?.length ?? 0;
    } catch {
      sourceCount = 0;
    }
    return {
      renderedDots,
      clusterBadges,
      pills,
      sourceCount,
      zoom: actualZoom,
      zoomOk: Math.abs(actualZoom - expectedZoom) < 0.05,
    };
  }, { expectedZoom: zoom });

  const panT0 = Date.now();
  const canvas = page.locator(".maplibregl-canvas");
  const box = await canvas.boundingBox();
  if (!box) throw new Error("no canvas");
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + PAN.dx, cy + PAN.dy, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(400);

  const panPerf = await page.evaluate(async () => {
    const frames = [];
    const start = performance.now();
    await new Promise((resolve) => {
      const tick = (now) => {
        frames.push(now);
        if (now - start < 500) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    const deltas = [];
    for (let i = 1; i < frames.length; i++) deltas.push(frames[i] - frames[i - 1]);
    const sorted = [...deltas].sort((a, b) => a - b);
    const p95 = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 0;
    const avg = deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : 0;
    const jankFrames = deltas.filter((d) => d > 32).length;
    return {
      frameCount: frames.length,
      avgFrameMs: Math.round(avg * 10) / 10,
      p95FrameMs: Math.round(p95 * 10) / 10,
      jankFrames,
    };
  });

  return {
    zoom,
    jumpIdleMs,
    panWallMs: Date.now() - panT0,
    ...layerStats,
    ...panPerf,
  };
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: "en-AU",
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  await installSnapshotProxy(page);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

  const navT0 = Date.now();
  await page.goto(`${BASE_URL}${HORNSBY}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 90_000 });
  await page.locator(".maplibregl-canvas").waitFor({ timeout: 90_000 });
  await page.waitForFunction(
    () => Boolean(document.querySelector("[data-testid=station-map]")?.__fuelMap),
    undefined,
    { timeout: 90_000 },
  );
  await page.getByTestId("cheapest-nearby").waitFor({ timeout: 90_000 });
  const firstRenderMs = Date.now() - navT0;

  await page.evaluate(
    async ({ center }) => {
      const map = document.querySelector("[data-testid=station-map]").__fuelMap;
      map.stop();
      map.jumpTo({ center, zoom: 4, duration: 0 });
      await Promise.race([
        new Promise((resolve) => map.once("idle", resolve)),
        new Promise((resolve) => setTimeout(resolve, 8000)),
      ]);
    },
    { center: CENTER },
  );

  const zooms = [];
  for (const z of ZOOMS) {
    zooms.push(await measureZoom(page, z));
  }

  const longTasks = await page.evaluate(() => {
    const entries = performance.getEntriesByType("longtask");
    return {
      count: entries.length,
      ms: Math.round(entries.reduce((a, e) => a + e.duration, 0)),
    };
  });

  await browser.close();
  console.log(
    JSON.stringify(
      {
        label: LABEL,
        baseURL: BASE_URL,
        firstRenderMs,
        longTasks,
        zooms,
      },
      null,
      2,
    ),
  );
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});