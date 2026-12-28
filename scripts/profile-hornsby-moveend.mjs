/* eslint-disable no-undef */
/**
 * One Hornsby moveend profile: main-thread breakdown vs stability script moveendMs.
 * Does not wait on tiles/network inside the moveend timer (same as measure-hornsby-zoom-stability).
 *
 * Usage:
 *   PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 \
 *   FUEL_SNAPSHOT_ORIGIN=https://fuelpulse.vercel.app \
 *   node scripts/profile-hornsby-moveend.mjs [cpuThrottle:1|4]
 */
import { chromium } from "@playwright/test";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const SNAPSHOT_ORIGIN = (process.env.FUEL_SNAPSHOT_ORIGIN ?? "").replace(/\/$/, "");
const HORNSBY =
  "/search?lat=-33.7047&long=151.0993&fuelType=E10&radius=8&sortBy=price&location=Hornsby%20NSW%202077";
const CENTER = { lng: 151.0993, lat: -33.7047 };
const CPU = Number(process.argv[2] ?? "1");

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

async function prepare(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE_URL}${HORNSBY}`, { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 60_000 });
  await page.locator(".maplibregl-canvas").waitFor({ timeout: 60_000 });
  await page.waitForFunction(
    () => Boolean(document.querySelector("[data-testid=station-map]")?.__fuelMap),
    undefined,
    { timeout: 60_000 },
  );
  await page.evaluate(async (center) => {
    const map = document.querySelector("[data-testid=station-map]").__fuelMap;
    map.jumpTo({ center, zoom: 12, duration: 0 });
    await new Promise((resolve) => map.once("idle", resolve));
  }, CENTER);
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".fuel-price-pill[data-station-id].fuel-price-pill-visible")
        .length > 0,
    undefined,
    { timeout: 60_000 },
  );
}

async function profileOnce(page) {
  return page.evaluate(async () => {
    const map = document.querySelector("[data-testid=station-map]").__fuelMap;
    window.__FUEL_MAP_PROFILE = true;
    window.__fuelCollisionSamples = [];
    window.__fuelLastCommitMs = {};

    let reactMs = 0;
    let longTaskMs = 0;
    let longTaskCount = 0;
    const observer =
      typeof PerformanceObserver !== "undefined"
        ? new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (entry.entryType === "longtask" && entry.duration >= 16) {
                longTaskMs += entry.duration;
                if (entry.duration >= 50) longTaskCount += 1;
              }
            }
          })
        : null;
    observer?.observe({ type: "longtask", buffered: true });

    const layoutThrashMs = 0;

    const moveendProxyMs = await new Promise((resolve) => {
      map.easeTo({ zoom: 12.5, duration: 350 });
      map.once("moveend", () => {
        const t0 = performance.now();
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve(performance.now() - t0);
          });
        });
      });
    });

    await new Promise((resolve) => map.once("idle", resolve));
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );

    const commit = { ...(window.__fuelLastCommitMs ?? {}) };
    const collisionSamples = [...(window.__fuelCollisionSamples ?? [])];
    observer?.disconnect();

    const measures = performance.getEntriesByType("measure");
    const marks = performance.getEntriesByType("mark");

    return {
      moveendProxyMs,
      commitMs: commit,
      collisionPasses: collisionSamples.length,
      collisionMs: collisionSamples.reduce((s, row) => s + row.ms, 0),
      longTaskMs,
      longTaskCount,
      reactMs,
      layoutThrashMs,
      measureCount: measures.length,
      markCount: marks.length,
      note:
        "moveendProxyMs = time from moveend to 2x rAF (main-thread scheduling; not tile/network). commitMs phases run on map idle after moveend.",
    };
  });
}

async function main() {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  if (CPU > 1) {
    const client = await context.newCDPSession(page);
    await client.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  }
  await installSnapshotProxy(page);
  await prepare(page);
  const result = await profileOnce(page);
  const out = { cpuThrottle: CPU, viewport: "390x844", scene: "Hornsby z12→12.5", ...result };
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});