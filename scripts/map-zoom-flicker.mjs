/* eslint-disable no-undef */
/**
 * Detect white flashes during map zoom (no network throttle — rendering bugs).
 * Usage: PLAYWRIGHT_BASE_URL=http://127.0.0.1:3456 node scripts/map-zoom-flicker.mjs [label]
 */
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3456").replace(
  /\/$/,
  "",
);
const LABEL = process.argv[2] ?? "run";
const ARTIFACT_DIR = process.env.FUEL_FLICKER_DIR ?? "/opt/cursor/artifacts";

const ZOOM_STEPS = [
  { deltaY: -280, label: "zoom-in" },
  { deltaY: 220, label: "zoom-out" },
  { deltaY: -420, label: "zoom-in-deep" },
  { deltaY: 360, label: "zoom-out-wide" },
];

async function sampleCanvasWhiteness(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector(".maplibregl-canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return { whiteRatio: 1, mean: 255, samples: 0 };
    const gl =
      canvas.getContext("webgl2") ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl");
    if (!gl) return { whiteRatio: 1, mean: 255, samples: 0 };
    const w = canvas.width;
    const h = canvas.height;
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  const stepX = Math.max(4, Math.floor(w / 48));
  const stepY = Math.max(4, Math.floor(h / 48));
    let white = 0;
    let total = 0;
    let sum = 0;
    for (let y = 0; y < h; y += stepY) {
      for (let x = 0; x < w; x += stepX) {
        const i = (y * w + x) * 4;
        const r = pixels[i] ?? 0;
        const g = pixels[i + 1] ?? 0;
        const b = pixels[i + 2] ?? 0;
        const brightness = (r + g + b) / 3;
        sum += brightness;
        total += 1;
        if (r > 245 && g > 245 && b > 245) white += 1;
      }
    }
    return {
      whiteRatio: total ? white / total : 1,
      mean: total ? sum / total : 255,
      samples: total,
    };
  });
}

async function measure() {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: "en-AU",
  });
  const page = await context.newPage();

  const metrics = {
    label: LABEL,
    baseURL: BASE_URL,
    mapInstanceStable: true,
    remountCount: 0,
    whiteFlashFrames: 0,
    sampledFrames: 0,
    maxWhiteRatio: 0,
    steps: [],
  };

  await page.addInitScript(() => {
    window.__FUEL_TEST_PRESERVE_DRAW = true;
  });

  await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
  await page.locator(".maplibregl-canvas").waitFor({ state: "visible", timeout: 60_000 });
  await page.waitForFunction(() => {
    const host = document.querySelector("[data-testid=station-map]");
    const map = host && "__fuelMap" in host ? host.__fuelMap : null;
    return Boolean(map && typeof map === "object" && map.__fuelFlickerId != null);
  });

  const bootMapId = await page.evaluate(() => {
    const host = document.querySelector("[data-testid=station-map]");
    const map = host && "__fuelMap" in host ? host.__fuelMap : null;
    if (map && typeof map === "object" && "getZoom" in map) {
      return map.__fuelFlickerId ?? null;
    }
    return null;
  });

  const canvas = page.locator(".maplibregl-canvas");
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Map canvas not found");
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  for (const step of ZOOM_STEPS) {
    const frames = [];
    let remounts = 0;
    await page.mouse.move(center.x, center.y);
    const sampleMs = 40;
    const durationMs = 650;
    const started = Date.now();
    const sampleLoop = (async () => {
      while (Date.now() - started < durationMs) {
        const sample = await sampleCanvasWhiteness(page);
        frames.push(sample);
        const remount = await page.evaluate((expectedId) => {
          const host = document.querySelector("[data-testid=station-map]");
          const map = host && "__fuelMap" in host ? host.__fuelMap : null;
          if (!map || typeof map !== "object") return 1;
          const currentId = map.__fuelFlickerId;
          if (expectedId == null) return currentId == null ? 0 : 1;
          return currentId === expectedId ? 0 : 1;
        }, bootMapId);
        remounts += remount;
        await page.waitForTimeout(sampleMs);
      }
    })();
    await page.mouse.wheel(0, step.deltaY);
    await sampleLoop;

    const whiteFrames = frames.filter(
      (row) => row.whiteRatio > 0.62 || row.mean > 248,
    ).length;
    const maxWhite = Math.max(...frames.map((row) => row.whiteRatio), 0);
    metrics.whiteFlashFrames += whiteFrames;
    metrics.sampledFrames += frames.length;
    metrics.maxWhiteRatio = Math.max(metrics.maxWhiteRatio, maxWhite);
    if (remounts > 0) {
      metrics.remountCount += remounts;
      metrics.mapInstanceStable = false;
    }
    metrics.steps.push({
      step: step.label,
      whiteFrames,
      sampledFrames: frames.length,
      maxWhiteRatio: Number(maxWhite.toFixed(3)),
      remountSignals: remounts,
    });
  }

  const finalId = await page.evaluate(() => {
    const host = document.querySelector("[data-testid=station-map]");
    const map = host && "__fuelMap" in host ? host.__fuelMap : null;
    return map && typeof map === "object" ? map.__fuelFlickerId : null;
  });
  metrics.mapInstanceStable =
    metrics.mapInstanceStable && finalId === bootMapId && metrics.remountCount === 0;

  const shotPath = path.join(ARTIFACT_DIR, `map-zoom-flicker-${LABEL}.png`);
  await page.screenshot({ path: shotPath, fullPage: false });

  await browser.close();
  writeFileSync(
    path.join(ARTIFACT_DIR, `map-zoom-flicker-${LABEL}.json`),
    JSON.stringify(metrics, null, 2),
  );
  return metrics;
}

const result = await measure();
console.log(JSON.stringify(result, null, 2));