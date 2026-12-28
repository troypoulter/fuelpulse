/* eslint-disable no-undef */
/**
 * Hornsby phone zoom lever. Steps z11 to z15 and back, records per moveend:
 * stations in bounds, stations represented, churn, drift, recreated DOM, moveend ms.
 *
 * Usage:
 *   PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 \
 *   FUEL_SNAPSHOT_ORIGIN=https://fuelpulse.vercel.app \
 *   node scripts/measure-hornsby-zoom-stability.mjs <label>
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const SNAPSHOT_ORIGIN = (process.env.FUEL_SNAPSHOT_ORIGIN ?? "").replace(/\/$/, "");
const LABEL = process.argv[2] ?? "run";
const OUT = process.argv[3] ?? "";
const HORNSBY =
  "/search?lat=-33.7047&long=151.0993&fuelType=E10&radius=8&sortBy=price&location=Hornsby%20NSW%202077";
const CENTER = { lng: 151.0993, lat: -33.7047 };
const ZOOM_SEQUENCE = [11, 11.5, 12, 12.5, 13, 13.5, 14, 14.5, 15, 14.5, 14, 13.5, 13, 12.5, 12, 11.5, 11];

async function installSnapshotProxy(page) {
  if (!SNAPSHOT_ORIGIN) return;
  await page.route("**/api/snapshot**", async (route) => {
    const url = new URL(route.request().url());
    const target = `${SNAPSHOT_ORIGIN}${url.pathname}${url.search}`;
    const response = await fetch(target, {
      headers: { accept: "application/json" },
    });
    const body = Buffer.from(await response.arrayBuffer());
    await route.fulfill({
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") ?? "application/json",
        "cache-control": "no-store",
      },
      body,
    });
  });
}

async function waitForMap(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 60_000 });
  await page.locator(".maplibregl-canvas").waitFor({ timeout: 60_000 });
  await page.waitForFunction(
    () => Boolean(document.querySelector("[data-testid=station-map]")?.__fuelMap),
    undefined,
    { timeout: 60_000 },
  );
}

async function waitIdleTiles(page) {
  await page.waitForFunction(
    () => {
      const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
      return Boolean(map && map.isStyleLoaded() && !map.isMoving() && !map.isZooming());
    },
    undefined,
    { timeout: 60_000 },
  );
  await page
    .waitForFunction(
      () => {
        const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
        return Boolean(map && map.areTilesLoaded());
      },
      undefined,
      { timeout: 20_000 },
    )
    .catch(() => undefined);
}

async function waitForStations(page) {
  await page.waitForFunction(
    () => {
      const cheapest = document.querySelector("[data-testid=cheapest-nearby]");
      const pills = document.querySelectorAll(".fuel-price-pill[data-station-id]").length;
      return Boolean(cheapest) && pills > 0;
    },
    undefined,
    { timeout: 60_000 },
  );
  let last = -1;
  let stable = 0;
  for (let i = 0; i < 20; i += 1) {
    const count = await page.evaluate(
      () => document.querySelectorAll(".fuel-price-pill[data-station-id]").length,
    );
    if (count === last && count > 0) stable += 1;
    else stable = 0;
    last = count;
    if (stable >= 2) return;
    await page.waitForTimeout(400);
  }
}

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

async function runSweep(page) {
  return page.evaluate(
    async ({ center, zoomSequence }) => {
      const host = document.querySelector("[data-testid=station-map]");
      const map = host.__fuelMap;
      const coordsById = new Map();

      const ingestSnapshot = async () => {
        const response = await fetch("/api/snapshot?state=NSW");
        const payload = await response.json();
        for (const station of payload.stations ?? []) {
          if (station.prices?.E10 == null) continue;
          coordsById.set(Number(station.id), [station.lng, station.lat]);
        }
      };
      await ingestSnapshot();

      const stationsInBounds = () => {
        const bounds = map.getBounds();
        const ids = [];
        for (const [id, coords] of coordsById) {
          if (bounds.contains(coords)) ids.push(id);
        }
        return ids;
      };

      const markerState = (el) => {
        if (el.classList.contains("fuel-price-pill-leaving")) return "leaving";
        if (el.classList.contains("fuel-price-pill-collision-hidden")) return "hidden";
        if (!el.classList.contains("fuel-price-pill-visible")) return "invisible";
        if (el.classList.contains("fuel-price-pill-collision-dot")) return "dot";
        const style = getComputedStyle(el);
        if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) {
          return "hidden";
        }
        return "full";
      };

      const snapshot = () => {
        const inBounds = stationsInBounds();
        const inBoundsSet = new Set(inBounds);
        const pills = [...document.querySelectorAll(".fuel-price-pill[data-station-id]")];
        const byId = {};
        let full = 0;
        let dots = 0;
        let hidden = 0;
        let maxDriftPx = 0;
        const representedIds = [];
        for (const el of pills) {
          const id = Number(el.dataset.stationId);
          if (!Number.isFinite(id)) continue;
          const state = markerState(el);
          byId[id] = { state, el };
          if (state === "full") full += 1;
          else if (state === "dot") dots += 1;
          else if (state === "hidden") hidden += 1;
          if ((state === "full" || state === "dot") && inBoundsSet.has(id)) {
            representedIds.push(id);
            const coords = coordsById.get(id);
            if (!coords) continue;
            const rect = el.getBoundingClientRect();
            const mapRect = map.getContainer().getBoundingClientRect();
            const cx = rect.left + rect.width / 2 - mapRect.left;
            const cy =
              state === "dot"
                ? rect.top + rect.height / 2 - mapRect.top
                : rect.bottom - mapRect.top;
            const pt = map.project(coords);
            const drift = Math.hypot(cx - pt.x, cy - pt.y);
            if (drift > maxDriftPx) maxDriftPx = drift;
          }
        }
        return {
          zoom: map.getZoom(),
          stationsInBounds: inBounds.length,
          inBoundsIds: inBounds,
          pillsFull: full,
          pillsDot: dots,
          pillsHidden: hidden,
          represented: representedIds.length,
          representedIds: representedIds.sort((a, b) => a - b),
          byId,
          maxDriftPx,
        };
      };

      const sampleDriftDuringMove = () =>
        new Promise((resolve) => {
          let maxDriftPx = 0;
          let frames = 0;
          let sawMove = false;
          const started = performance.now();
          const tick = () => {
            frames += 1;
            const moving = map.isMoving() || map.isZooming();
            if (moving) sawMove = true;
            const snap = snapshot();
            if (snap.maxDriftPx > maxDriftPx) maxDriftPx = snap.maxDriftPx;
            if ((!sawMove || moving) && performance.now() - started < 4000) {
              requestAnimationFrame(tick);
              return;
            }
            resolve({ maxDriftPx, frames });
          };
          requestAnimationFrame(tick);
        });

      map.jumpTo({ center, zoom: zoomSequence[0], duration: 0 });
      if (map.isMoving() || map.isZooming()) {
        await new Promise((resolve) => map.once("idle", resolve));
      }
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );

      const steps = [];
      let prev = snapshot();
      const record = (moveendMs, driftDuringMove) => {
        const snap = snapshot();
        const prevStates = {};
        for (const [id, row] of Object.entries(prev.byId)) prevStates[id] = row.state;
        const churnIds = [];
        const ids = new Set([
          ...Object.keys(prev.byId),
          ...Object.keys(snap.byId),
        ]);
        for (const id of ids) {
          const before = prev.byId[id]?.state ?? "absent";
          const after = snap.byId[id]?.state ?? "absent";
          if (before !== after) churnIds.push(Number(id));
        }
        const disappeared = prev.representedIds.filter(
          (id) => !snap.representedIds.includes(id) && snap.inBoundsIds.includes(id),
        );
        const recreated = [];
        for (const id of snap.representedIds) {
          const beforeEl = prev.byId[id]?.el;
          const afterEl = snap.byId[id]?.el;
          if (beforeEl && afterEl && beforeEl !== afterEl) recreated.push(id);
        }
        const missing = snap.inBoundsIds.filter((id) => !snap.representedIds.includes(id));
        steps.push({
          zoom: Number(snap.zoom.toFixed(3)),
          stationsInBounds: snap.stationsInBounds,
          pillsFull: snap.pillsFull,
          pillsDot: snap.pillsDot,
          pillsHidden: snap.pillsHidden,
          represented: snap.represented,
          representationGap: snap.stationsInBounds - snap.represented,
          missingIds: missing.slice(0, 20),
          churnCount: churnIds.length,
          disappearedWhileInBounds: disappeared.length,
          maxDriftPx: Number(Math.max(snap.maxDriftPx, driftDuringMove).toFixed(2)),
          restDriftPx: Number(snap.maxDriftPx.toFixed(2)),
          recreatedCount: recreated.length,
          moveendMs: Number(moveendMs.toFixed(2)),
        });
        prev = snap;
      };

      record(0, 0);

      for (let i = 1; i < zoomSequence.length; i += 1) {
        const z = zoomSequence[i];
        const driftPromise = sampleDriftDuringMove();
        const moveendMs = await new Promise((resolve, reject) => {
          const timer = window.setTimeout(() => {
            reject(new Error(`moveend timeout at zoom ${z}`));
          }, 8000);
          map.easeTo({ zoom: z, center, duration: 350 });
          map.once("moveend", () => {
            const t0 = performance.now();
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                window.clearTimeout(timer);
                resolve(performance.now() - t0);
              });
            });
          });
        });
        const drift = await driftPromise;
        if (map.isMoving() || map.isZooming()) {
          await new Promise((resolve) => map.once("idle", resolve));
        }
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        record(moveendMs, drift.maxDriftPx);
        console.log("step", steps[steps.length - 1]);
      }

      const moveendSamples = steps.slice(1).map((step) => step.moveendMs);
      return {
        snapshotStationCount: coordsById.size,
        steps,
        moveendSamples,
      };
    },
    { center: CENTER, zoomSequence: ZOOM_SEQUENCE },
  );
}

async function main() {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.text().startsWith("step ")) console.error(msg.text());
  });
  await installSnapshotProxy(page);
  await page.goto(`${BASE_URL}${HORNSBY}`, { waitUntil: "domcontentloaded" });
  console.error("goto");
  await waitForMap(page);
  console.error("map ready");
  await waitIdleTiles(page);
  console.error("idle");
  await waitForStations(page);
  console.error("stations");
  await page.evaluate(async (center) => {
    const map = document.querySelector("[data-testid=station-map]").__fuelMap;
    map.jumpTo({ center, zoom: 11, duration: 0 });
    await new Promise((resolve) => {
      if (!map.isMoving()) {
        resolve();
        return;
      }
      map.once("idle", resolve);
    });
  }, CENTER);
  await waitIdleTiles(page);
  await waitForStations(page);
  console.error("pinned z11");

  const boot = await page.evaluate(() => {
    const pills = [...document.querySelectorAll(".fuel-price-pill[data-station-id]")];
    const represented = pills.filter((el) => {
      if (!el.classList.contains("fuel-price-pill-visible")) return false;
      if (el.classList.contains("fuel-price-pill-leaving")) return false;
      if (el.classList.contains("fuel-price-pill-collision-hidden")) return false;
      const style = getComputedStyle(el);
      return style.visibility !== "hidden" && style.display !== "none";
    }).length;
    return { pillCount: pills.length, represented };
  });
  if (boot.pillCount < 1) {
    throw new Error(`pillCount ${boot.pillCount}, expected > 0 before sweep`);
  }

  console.error("sweep start", boot);
  const result = await runSweep(page);
  console.error("sweep done");
  const summary = {
    label: LABEL,
    scene: "hornsby",
    viewport: "390x844",
    snapshotOrigin: SNAPSHOT_ORIGIN || BASE_URL,
    bootPillCount: boot.pillCount,
    bootRepresented: boot.represented,
    snapshotStationCount: result.snapshotStationCount,
    totalChurn: result.steps.reduce((sum, step) => sum + step.churnCount, 0),
    totalDisappearedWhileInBounds: result.steps.reduce(
      (sum, step) => sum + step.disappearedWhileInBounds,
      0,
    ),
    maxDriftPx: Math.max(...result.steps.map((step) => step.maxDriftPx), 0),
    maxRepresentationGap: Math.max(
      ...result.steps.map((step) => step.representationGap),
      0,
    ),
    totalRecreated: result.steps.reduce((sum, step) => sum + step.recreatedCount, 0),
    moveendMs: {
      median: median(result.moveendSamples),
      min: result.moveendSamples.length ? Math.min(...result.moveendSamples) : 0,
      max: result.moveendSamples.length ? Math.max(...result.moveendSamples) : 0,
      samples: result.moveendSamples.length,
    },
    steps: result.steps,
  };
  const json = JSON.stringify(summary, null, 2);
  console.log(json);
  if (OUT) fs.writeFileSync(OUT, json);
  await context.close();
  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
