/* eslint-disable no-undef -- runs inside Playwright page.evaluate and Node driver */
/**
 * Map pan/zoom performance harness — mobile viewport, CPU + network throttle.
 * Usage: PLAYWRIGHT_BASE_URL=http://127.0.0.1:3456 node scripts/map-viewport-perf.mjs [label]
 */
import { chromium } from "@playwright/test";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3456").replace(
  /\/$/,
  "",
);
const REPEAT_VISIT = process.argv.includes("--repeat");
const LABEL =
  process.argv
    .slice(2)
    .find((arg) => !arg.startsWith("-") && !arg.includes("/")) ?? "run";

const PAN_STEPS = [
  { dx: 120, dy: 0, label: "pan-east" },
  { dx: -90, dy: 60, label: "pan-nw" },
  { dx: 40, dy: -80, label: "pan-se" },
  { dx: -160, dy: -40, label: "pan-w" },
];
const ZOOM_STEPS = [
  { deltaY: -240, label: "zoom-in" },
  { deltaY: 180, label: "zoom-out" },
  { deltaY: -360, label: "zoom-in-deep" },
];

async function measure() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: "en-AU",
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const THROTTLE_BOOT = process.argv.includes("--throttle-boot");
  const applyThrottle = async () => {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      downloadThroughput: Math.floor((1.6 * 1024 * 1024) / 8),
      uploadThroughput: Math.floor((750 * 1024) / 8),
      latency: 150,
    });
  };
  if (THROTTLE_BOOT) await applyThrottle();

  const metrics = {
    label: LABEL,
    baseURL: BASE_URL,
    historyReplace: 0,
    historyPush: 0,
    documentNavigations: 0,
    loaderDataFetches: 0,
    snapshotRequests: 0,
    snapshotBytes: 0,
    otherApiRequests: 0,
    longTaskMs: 0,
    longTaskCount: 0,
    steps: [],
  };

  await page.addInitScript(() => {
    window.__fuelPerf = {
      historyReplace: 0,
      historyPush: 0,
      longTaskMs: 0,
      longTaskCount: 0,
    };
    for (const method of ["replaceState", "pushState"]) {
      const original = history[method].bind(history);
      history[method] = (...args) => {
        if (method === "replaceState") window.__fuelPerf.historyReplace += 1;
        else window.__fuelPerf.historyPush += 1;
        return original(...args);
      };
    }
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.duration >= 50) {
            window.__fuelPerf.longTaskCount += 1;
            window.__fuelPerf.longTaskMs += entry.duration;
          }
        }
      });
      observer.observe({ entryTypes: ["longtask"] });
    } catch {
      /* longtask unsupported */
    }
  });

  page.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith(BASE_URL)) return;
    const path = new URL(url).pathname;
    if (path === "/") {
      if (request.resourceType() === "document") metrics.documentNavigations += 1;
      return;
    }
    if (path.startsWith("/api/snapshot")) {
      metrics.snapshotRequests += 1;
    } else if (path.startsWith("/api/")) {
      metrics.otherApiRequests += 1;
    }
  });

  page.on("response", async (response) => {
    const url = response.url();
    if (!url.startsWith(BASE_URL)) return;
    const path = new URL(url).pathname;
    if (path.startsWith("/api/snapshot")) {
      try {
        const body = await response.body();
        metrics.snapshotBytes += body.byteLength;
      } catch {
        /* aborted */
      }
    }
    if (path === "/" && response.request().resourceType() === "document") {
      metrics.loaderDataFetches += 1;
    }
  });

  const waitForMarkerCount = async (min = 3, timeoutMs = 25_000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const count = await page.locator(".maplibregl-marker").count();
      if (count >= min) return { count, ms: Date.now() - start };
      await page.waitForTimeout(80);
    }
    const count = await page.locator(".maplibregl-marker").count();
    return { count, ms: Date.now() - start };
  };

  await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
  await page.locator(".maplibregl-canvas").waitFor({ state: "visible", timeout: 120_000 });
  if (!THROTTLE_BOOT) await applyThrottle();
  const bootMarkers = await waitForMarkerCount(5, 45_000);
  metrics.steps.push({
    step: "boot",
    markers: bootMarkers.count,
    msToMarkers: bootMarkers.ms,
    throttled: THROTTLE_BOOT,
  });

  if (REPEAT_VISIT) {
    const t0 = Date.now();
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(".maplibregl-canvas").waitFor({ state: "visible", timeout: 60_000 });
    const repeatBoot = await waitForMarkerCount(5, 45_000);
    metrics.repeatVisit = {
      markers: repeatBoot.count,
      msToMarkers: repeatBoot.ms,
      wallMs: Date.now() - t0,
    };
  }

  const canvas = page.locator(".maplibregl-canvas");
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Map canvas not found");

  const center = () => ({
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  });

  for (const step of PAN_STEPS) {
    const snapBefore = metrics.snapshotRequests;
    const repBefore = (await page.evaluate(() => window.__fuelPerf.historyReplace)) ?? 0;
    const t0 = Date.now();
    const from = center();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - step.dx, from.y - step.dy, { steps: 14 });
    await page.mouse.up();
    await page.waitForTimeout(450);
    const markers = await waitForMarkerCount(1, 20_000);
    const repAfter = (await page.evaluate(() => window.__fuelPerf.historyReplace)) ?? 0;
    metrics.steps.push({
      step: step.label,
      msToMarkers: markers.ms,
      markers: markers.count,
      wallMs: Date.now() - t0,
      snapshotDelta: metrics.snapshotRequests - snapBefore,
      historyReplaceDelta: repAfter - repBefore,
    });
  }

  for (const step of ZOOM_STEPS) {
    const snapBefore = metrics.snapshotRequests;
    const repBefore = (await page.evaluate(() => window.__fuelPerf.historyReplace)) ?? 0;
    const t0 = Date.now();
    const from = center();
    await page.mouse.move(from.x, from.y);
    await page.mouse.wheel(0, step.deltaY);
    await page.waitForTimeout(450);
    const markers = await waitForMarkerCount(1, 20_000);
    const repAfter = (await page.evaluate(() => window.__fuelPerf.historyReplace)) ?? 0;
    metrics.steps.push({
      step: step.label,
      msToMarkers: markers.ms,
      markers: markers.count,
      wallMs: Date.now() - t0,
      snapshotDelta: metrics.snapshotRequests - snapBefore,
      historyReplaceDelta: repAfter - repBefore,
    });
  }

  const perf = await page.evaluate(() => window.__fuelPerf);
  metrics.historyReplace = perf?.historyReplace ?? 0;
  metrics.historyPush = perf?.historyPush ?? 0;
  metrics.longTaskMs = Math.round(perf?.longTaskMs ?? 0);
  metrics.longTaskCount = perf?.longTaskCount ?? 0;

  await browser.close();
  return metrics;
}

const result = await measure();
console.log(JSON.stringify(result, null, 2));