/* eslint-disable no-undef */
/**
 * Zoom continuity harness: samples markers during eased zooms (not only after idle)
 * and at settled zoom steps. Flags empty marker gaps in the cluster/pill band.
 *
 * Usage: PLAYWRIGHT_BASE_URL=http://127.0.0.1:3456 node scripts/map-zoom-continuity.mjs [label]
 */
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3456").replace(/\/$/, "");
const LABEL =
  process.argv.slice(2).find((arg) => !arg.startsWith("-") && !arg.includes("/")) ?? "run";
const MAP_PILL_ZOOM = 11;
const SETTLED_ZOOM_LEVELS = [10, 12, 14, 12, 10];
const GESTURE_ZOOM_PATH = [
  { from: 10, to: 14, durationMs: 2400 },
  { from: 14, to: 10, durationMs: 2400 },
];
const SAMPLE_MS = 100;
const ARTIFACT_DIR = process.env.FUEL_FLICKER_DIR ?? "/opt/cursor/artifacts";

const BONDI_SEARCH =
  "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026";

async function sampleFrame(page) {
  return page.evaluate(
    ({ pillZoom }) => {
      const canvas = document.querySelector(".maplibregl-canvas");
      const pills = document.querySelectorAll(
        ".fuel-price-pill.fuel-price-pill-visible, .fuel-price-pill:not(.fuel-price-pill-leaving)",
      ).length;
      const clusterBadges = document.querySelectorAll(".fuel-cluster-badge").length;
      const host = document.querySelector("[data-testid=station-map]");
      const map = host && "__fuelMap" in host ? host.__fuelMap : null;
      let renderedVector = 0;
      let dataLen = 0;
      if (map && typeof map.queryRenderedFeatures === "function") {
        try {
          for (let y = 80; y < 700; y += 22) {
            for (let x = 40; x < 360; x += 22) {
              renderedVector += map.queryRenderedFeatures([x, y], {
                layers: ["clusters", "unclustered"],
              }).length;
            }
          }
        } catch {
          renderedVector = 0;
        }
        try {
          const src = map.getSource("stations");
          dataLen = src?.serialize?.().data?.features?.length ?? 0;
        } catch {
          dataLen = 0;
        }
      }
      const zoom = map && "getZoom" in map ? map.getZoom() : 0;
      const visibleMarkers = pills + clusterBadges + renderedVector;
      const markerGap = dataLen > 0 && visibleMarkers === 0;

      let whiteRatio = 1;
      let mean = 255;
      if (canvas instanceof HTMLCanvasElement) {
        const gl =
          canvas.getContext("webgl2") ||
          canvas.getContext("webgl") ||
          canvas.getContext("experimental-webgl");
        if (gl) {
          const w = canvas.width;
          const h = canvas.height;
          const pixels = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          const stepX = Math.max(4, Math.floor(w / 40));
          const stepY = Math.max(4, Math.floor(h / 40));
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
          whiteRatio = total ? white / total : 1;
          mean = total ? sum / total : 255;
        }
      }
      const inBand = zoom >= pillZoom - 0.5 && zoom <= pillZoom + 1.5;
      const tileBlank = whiteRatio > 0.55 || mean > 246;
      return {
        zoom,
        pills,
        clusterBadges,
        renderedVector,
        visibleMarkers,
        dataLen,
        inBand,
        markerGap,
        whiteRatio,
        mean,
        bad: markerGap || tileBlank,
        tileBlank,
      };
    },
    { pillZoom: MAP_PILL_ZOOM },
  );
}

async function sampleDuringEase(page, { fromZoom, toZoom, durationMs, label }) {
  const segment = { label, fromZoom, toZoom, durationMs, frames: [] };
  const sampling = (async () => {
    const deadline = Date.now() + durationMs + 800;
    while (Date.now() < deadline) {
      segment.frames.push(await sampleFrame(page));
      await page.waitForTimeout(SAMPLE_MS);
    }
  })();

  await page.evaluate(
    ({ fromZoom, toZoom, durationMs }) =>
      new Promise((resolve) => {
        const host = document.querySelector("[data-testid=station-map]");
        const map = host && "__fuelMap" in host ? host.__fuelMap : null;
        if (!map || !("easeTo" in map)) {
          resolve();
          return;
        }
        const finish = () => resolve();
        map.jumpTo({ zoom: fromZoom });
        map.once("moveend", finish);
        map.easeTo({ zoom: toZoom, duration: durationMs });
        window.setTimeout(finish, durationMs + 10_000);
      }),
    { fromZoom, toZoom, durationMs },
  );

  await sampling;
  return segment;
}

async function sampleSettledZoom(page, targetZoom) {
  const level = { targetZoom, frames: [] };
  await page.evaluate(
    (zoom) =>
      new Promise((resolve) => {
        const host = document.querySelector("[data-testid=station-map]");
        const map = host && "__fuelMap" in host ? host.__fuelMap : null;
        if (!map || !("easeTo" in map)) {
          resolve();
          return;
        }
        const done = () => resolve();
        map.once("idle", done);
        map.easeTo({ zoom, duration: 700 });
        window.setTimeout(done, 12_000);
      }),
    targetZoom,
  );
  for (let frameIndex = 0; frameIndex < 8; frameIndex += 1) {
    level.frames.push(await sampleFrame(page));
    await page.waitForTimeout(50);
  }
  return level;
}

function tally(result, frames) {
  for (const frame of frames) {
    result.sampledFrames += 1;
    if (frame.bad) result.badFrames += 1;
    if (frame.markerGap) result.markerGapFrames += 1;
    if (frame.inBand && frame.markerGap) result.bandMarkerGapFrames += 1;
  }
}

async function measure() {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: "en-AU",
    serviceWorkers: "block",
  });
  const page = await context.newPage();

  await page.addInitScript(() => {
    window.__FUEL_TEST_PRESERVE_DRAW = true;
  });

  const result = {
    label: LABEL,
    baseURL: BASE_URL,
    mapPillZoom: MAP_PILL_ZOOM,
    badFrames: 0,
    markerGapFrames: 0,
    bandMarkerGapFrames: 0,
    sampledFrames: 0,
    gestures: [],
    levels: [],
  };

  await page.goto(`${BASE_URL}${BONDI_SEARCH}`, { waitUntil: "domcontentloaded" });
  await page.locator(".maplibregl-canvas").waitFor({ state: "visible", timeout: 180_000 });
  await page.waitForFunction(
    () => {
      const host = document.querySelector("[data-testid=station-map]");
      const map = host && "__fuelMap" in host ? host.__fuelMap : null;
      if (!map) return false;
      try {
        const n = map.getSource("stations")?.serialize?.().data?.features?.length ?? 0;
        return n > 0;
      } catch {
        return false;
      }
    },
    { timeout: 45_000 },
  );

  for (const gesture of GESTURE_ZOOM_PATH) {
    const segment = await sampleDuringEase(page, {
      fromZoom: gesture.from,
      toZoom: gesture.to,
      durationMs: gesture.durationMs,
      label: `${gesture.from}->${gesture.to}`,
    });
    tally(result, segment.frames);
    result.gestures.push(segment);
  }

  for (const targetZoom of SETTLED_ZOOM_LEVELS) {
    const level = await sampleSettledZoom(page, targetZoom);
    tally(result, level.frames);
    result.levels.push(level);
  }

  await browser.close();
  writeFileSync(
    path.join(ARTIFACT_DIR, `map-zoom-continuity-${LABEL}.json`),
    JSON.stringify(result, null, 2),
  );
  return result;
}

const out = await measure();
console.log(JSON.stringify(out, null, 2));
if (out.bandMarkerGapFrames > 0 || out.markerGapFrames > 0) {
  process.exitCode = 1;
}
