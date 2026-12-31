/**
 * Hornsby E10 map coherence repro: counts, unmatched dots, mixed labels, search chrome.
 * Usage:
 *   PLAYWRIGHT_BASE_URL=https://fuelpulse.troypoulter.com LABEL=before node /tmp/measure-hornsby-e10-coherence.mjs
 */
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const LABEL = process.env.LABEL ?? "before";
const OUT_DIR = process.env.OUT_DIR ?? "/opt/cursor/artifacts";
const HORNSBY =
  "/search?lat=-33.7047&long=151.0993&fuelType=E10&radius=8&sortBy=price&location=Hornsby%20NSW%202077";
const CENTER = { lng: 151.0993, lat: -33.7047 };
const ZOOMS = [9, 11, 13];
const SNAPSHOT_ORIGIN = (process.env.FUEL_SNAPSHOT_ORIGIN ?? "").replace(/\/$/, "");

mkdirSync(OUT_DIR, { recursive: true });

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

async function waitForMap(page) {
  await page.goto(`${BASE_URL}${HORNSBY}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 90_000 });
  await page.locator(".maplibregl-canvas").waitFor({ timeout: 90_000 });
  await page.waitForFunction(
    () => Boolean(document.querySelector("[data-testid=station-map]")?.__fuelMap),
    undefined,
    { timeout: 90_000 },
  );
  await page.getByTestId("cheapest-nearby").waitFor({ timeout: 90_000 });
  await page.waitForFunction(
    () => {
      const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
      if (!map) return false;
      const source = map.getSource("stations");
      const data = source?.serialize?.().data;
      return (data?.features?.length ?? 0) > 0;
    },
    undefined,
    { timeout: 90_000 },
  );
}

async function jumpZoom(page, zoom) {
  await page.evaluate(
    async ({ zoom: z, center }) => {
      const map = document.querySelector("[data-testid=station-map]").__fuelMap;
      map.stop();
      map.jumpTo({ center, zoom: z, duration: 0 });
      await Promise.race([
        new Promise((resolve) => map.once("idle", resolve)),
        new Promise((resolve) => setTimeout(resolve, 8000)),
      ]);
      await new Promise((resolve) => setTimeout(resolve, 400));
    },
    { zoom, center: CENTER },
  );
}

async function measure(page) {
  return page.evaluate(() => {
    const map = document.querySelector("[data-testid=station-map]").__fuelMap;
    const zoom = map.getZoom();
    const bounds = map.getBounds();
    const source = map.getSource("stations");
    const features = source?.serialize?.().data?.features ?? [];
    const inBounds = features.filter((feature) => {
      const [lng, lat] = feature.geometry.coordinates;
      return bounds.contains([lng, lat]);
    });
    const uniqueIds = new Set(inBounds.map((feature) => feature.properties?.id ?? feature.id));
    const noPrice = inBounds.filter((feature) => !Number.isFinite(feature.properties?.price));
    const stale = inBounds.filter((feature) =>
      ["stale", "expired"].includes(feature.properties?.freshness),
    );
    const mid = inBounds.filter((feature) => feature.properties?.tone === "mid");
    const closed = inBounds.filter((feature) => feature.properties?.closed === 1);

    let renderedDots = [];
    let renderedLabels = [];
    try {
      renderedDots = map.queryRenderedFeatures({ layers: ["unclustered"] });
    } catch {
      renderedDots = [];
    }
    try {
      renderedLabels = map.queryRenderedFeatures({ layers: ["station-labels"] });
    } catch {
      renderedLabels = [];
    }
    const renderedDotIds = new Set(
      renderedDots.map((feature) => feature.properties?.id ?? feature.id),
    );
    const renderedLabelIds = new Set(
      renderedLabels.map((feature) => feature.properties?.id ?? feature.id),
    );

    const pills = [...document.querySelectorAll(".fuel-price-pill[data-station-id]")].map((el) => ({
      id: Number(el.dataset.stationId),
      collisionDot: el.classList.contains("fuel-price-pill-collision-dot"),
      leaving: el.classList.contains("fuel-price-pill-leaving"),
      visible: el.classList.contains("fuel-price-pill-visible"),
    }));
    const livePills = pills.filter((pill) => !pill.leaving);
    const fullPills = livePills.filter((pill) => !pill.collisionDot);
    const collisionDots = livePills.filter((pill) => pill.collisionDot);
    const pillIds = new Set(livePills.map((pill) => pill.id));

    const unmatchedInView = inBounds
      .map((feature) => feature.properties?.id ?? feature.id)
      .filter((id) => !renderedDotIds.has(id) && !pillIds.has(id));

    const dotsWithoutLabel = [...renderedDotIds].filter((id) => !renderedLabelIds.has(id));
    const labelsWithoutDot = [...renderedLabelIds].filter((id) => !renderedDotIds.has(id));

    const search = document.querySelector('input[placeholder="Suburb or postcode"]');
    const searchWrap = search?.closest(".rounded-full");
    const searchStyle = search ? getComputedStyle(search) : null;
    const wrapStyle = searchWrap ? getComputedStyle(searchWrap) : null;

    return {
      zoom,
      sourceCount: features.length,
      inViewSource: inBounds.length,
      uniqueInView: uniqueIds.size,
      noPriceInView: noPrice.length,
      staleInView: stale.length,
      midToneInView: mid.length,
      closedInView: closed.length,
      renderedDots: renderedDots.length,
      uniqueRenderedDots: renderedDotIds.size,
      renderedLabels: renderedLabels.length,
      uniqueRenderedLabels: renderedLabelIds.size,
      dotsWithoutLabel: dotsWithoutLabel.length,
      labelsWithoutDot: labelsWithoutDot.length,
      livePills: livePills.length,
      fullPills: fullPills.length,
      collisionDots: collisionDots.length,
      unmatchedInView: unmatchedInView.length,
      unmatchedSample: unmatchedInView.slice(0, 12),
      search: search
        ? {
            value: search.value,
            borderWidth: searchStyle.borderTopWidth,
            borderStyle: searchStyle.borderTopStyle,
            borderColor: searchStyle.borderTopColor,
            outline: searchStyle.outline,
            boxShadow: searchStyle.boxShadow,
            wrapBorderWidth: wrapStyle?.borderTopWidth,
            wrapBorderColor: wrapStyle?.borderTopColor,
            wrapClass: searchWrap?.className ?? null,
            inputClass: search.className,
          }
        : null,
    };
  });
}

async function panPerf(page) {
  return page.evaluate(async () => {
    const map = document.querySelector("[data-testid=station-map]").__fuelMap;
    const frames = [];
    const start = performance.now();
    await new Promise((resolve) => {
      const tick = (now) => {
        frames.push(now);
        if (now - start < 550) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
      map.panBy([-100, 55], { duration: 420 });
    });
    const deltas = [];
    for (let i = 1; i < frames.length; i++) deltas.push(frames[i] - frames[i - 1]);
    const sorted = [...deltas].sort((a, b) => a - b);
    const p95 = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 0;
    const avg = deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : 0;
    return {
      frameCount: frames.length,
      avgFrameMs: Math.round(avg * 10) / 10,
      p95FrameMs: Math.round(p95 * 10) / 10,
      jankFrames: deltas.filter((d) => d > 32).length,
    };
  });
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
  await waitForMap(page);

  const zooms = [];
  for (const zoom of ZOOMS) {
    await jumpZoom(page, zoom);
    const stats = await measure(page);
    const pan = await panPerf(page);
    await jumpZoom(page, zoom);
    const shot = join(OUT_DIR, `${LABEL}-z${zoom}.png`);
    await page.screenshot({ path: shot, fullPage: false });
    zooms.push({ ...stats, pan, screenshot: shot });
  }

  const searchBox = page.locator('input[placeholder="Suburb or postcode"]');
  const wrap = searchBox.locator("xpath=ancestor::div[contains(@class,'rounded-full')][1]");
  const searchShot = join(OUT_DIR, `${LABEL}-search.png`);
  await wrap.screenshot({ path: searchShot });
  await searchBox.focus();
  const searchFocusShot = join(OUT_DIR, `${LABEL}-search-focus.png`);
  await wrap.screenshot({ path: searchFocusShot });

  const fuel = await page.getByTestId("filter-pill-fuel").innerText();
  await browser.close();

  const report = {
    label: LABEL,
    baseURL: BASE_URL,
    fuel,
    zooms,
    searchShot,
    searchFocusShot,
  };
  const reportPath = join(OUT_DIR, `${LABEL}-coherence.json`);
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
