/* eslint-disable no-undef */
/**
 * Scripted zoom levels 10→12→14→12→10; flags empty pill gaps and blank tiles.
 * Usage: PLAYWRIGHT_BASE_URL=http://127.0.0.1:3456 node scripts/map-zoom-continuity.mjs [label]
 */
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3456").replace(
  /\/$/,
  "",
);
const LABEL =
  process.argv
    .slice(2)
    .find((arg) => !arg.startsWith("-") && !arg.includes("/")) ?? "run";
const ZOOM_LEVELS = [10, 12, 14, 12, 10];
const PILL_ZOOM = 12;
const ARTIFACT_DIR = process.env.FUEL_FLICKER_DIR ?? "/opt/cursor/artifacts";

async function sampleFrame(page) {
  return page.evaluate(
    async ({ pillZoom }) => {
      const canvas = document.querySelector(".maplibregl-canvas");
      const pillCount = document.querySelectorAll(".maplibregl-marker").length;
      let clusterCount = 0;
      const host = document.querySelector("[data-testid=station-map]");
      const map = host && "__fuelMap" in host ? host.__fuelMap : null;
      if (map && typeof map.queryRenderedFeatures === "function") {
        try {
          clusterCount = map
            .queryRenderedFeatures({ layers: ["clusters"] })
            .filter((f) => f.properties?.cluster).length;
        } catch {
          clusterCount = 0;
        }
      }
      const zoom = map && "getZoom" in map ? map.getZoom() : 0;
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
      const pillGap = zoom >= pillZoom && pillCount === 0;
      const clusterGap = zoom < pillZoom && clusterCount === 0;
      const tileBlank = whiteRatio > 0.55 || mean > 246;
      return {
        zoom,
        pillCount,
        clusterCount,
        whiteRatio,
        mean,
        bad: pillGap || clusterGap || tileBlank,
        pillGap,
        clusterGap,
        tileBlank,
      };
    },
    { pillZoom: PILL_ZOOM },
  );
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
    badFrames: 0,
    sampledFrames: 0,
    levels: [],
  };

  await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
  await page.locator(".maplibregl-canvas").waitFor({ state: "visible", timeout: 180_000 });
  await page.waitForTimeout(800);

  for (const targetZoom of ZOOM_LEVELS) {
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
    await page.waitForTimeout(120);

    for (let frameIndex = 0; frameIndex < 8; frameIndex += 1) {
      const frame = await sampleFrame(page);
      level.frames.push(frame);
      result.sampledFrames += 1;
      if (frame.bad) result.badFrames += 1;
      await page.waitForTimeout(50);
    }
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