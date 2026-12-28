/* eslint-disable no-undef */
/**
 * Count overlapping visible price-pill pairs and moveend long-task cost.
 * Usage: PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 node scripts/measure-pill-overlap.mjs <label>
 */
import { chromium } from "@playwright/test";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const LABEL = process.argv[2] ?? "run";
const RAW_OVERLAPS = process.argv.includes("--raw");
const SCENES = [
  {
    name: "bondi",
    path: "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026",
    zooms: [12, 13],
  },
  {
    name: "sydney-cbd",
    path: "/search?lat=-33.8688&long=151.2093&fuelType=E10&radius=5&location=Sydney%20NSW%202000",
    zooms: [12, 14],
  },
];

function intersects(a, b, gap = 1) {
  return !(
    a.right <= b.left + gap ||
    a.left >= b.right - gap ||
    a.bottom <= b.top + gap ||
    a.top >= b.bottom - gap
  );
}

async function waitForMapHost(page) {
  await page.waitForFunction(
    () => {
      const host = document.querySelector("[data-testid=station-map]");
      return Boolean(host && "__fuelMap" in host && host.__fuelMap);
    },
    undefined,
    { timeout: 60_000 },
  );
}

async function measureOverlapAtZoom(page, zoom) {
  await page.evaluate(async (z) => {
    const host = document.querySelector("[data-testid=station-map]");
    const map = host?.__fuelMap;
    if (!map) return;
    const center = map.getCenter();
    map.jumpTo({ zoom: z, center, duration: 0 });
    await new Promise((resolve) => {
      if (!map.isMoving()) {
        resolve();
        return;
      }
      map.once("idle", () => resolve());
    });
    await new Promise((resolve) =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
    );
  }, zoom);
  await page
    .waitForFunction(
      () => document.querySelectorAll(".fuel-price-pill-visible").length > 0,
      undefined,
      { timeout: 20_000 },
    )
    .catch(() => undefined);
  await page.waitForTimeout(200);

  return page.evaluate((rawOverlaps) => {
    if (rawOverlaps) {
      for (const el of document.querySelectorAll(".fuel-price-pill-collision-hidden")) {
        el.classList.remove("fuel-price-pill-collision-hidden");
      }
    }
    const pills = [
      ...document.querySelectorAll(
        rawOverlaps
          ? ".fuel-price-pill.fuel-price-pill-visible:not(.fuel-price-pill-leaving)"
          : ".fuel-price-pill.fuel-price-pill-visible:not(.fuel-price-pill-leaving):not(.fuel-price-pill-collision-hidden)",
      ),
    ];
    const rects = pills
      .map((el) => el.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0);
    let pairs = 0;
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        if (
          !(
            a.right <= b.left + 1 ||
            a.left >= b.right - 1 ||
            a.bottom <= b.top + 1 ||
            a.top >= b.bottom - 1
          )
        ) {
          pairs += 1;
        }
      }
    }
    const host = document.querySelector("[data-testid=station-map]");
    const map = host?.__fuelMap;
    return {
      zoom: map?.getZoom() ?? null,
      pillCount: rects.length,
      overlapPairs: pairs,
    };
  }, RAW_OVERLAPS);
}

async function measureMoveEndLongTasks(page) {
  await page.evaluate(() => {
    if (window.__fuelOverlapObserver) return;
    window.__fuelOverlapPerf = { longTaskMs: 0, longTaskCount: 0 };
    try {
      window.__fuelOverlapObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.duration >= 50) {
            window.__fuelOverlapPerf.longTaskMs += entry.duration;
            window.__fuelOverlapPerf.longTaskCount += 1;
          }
        }
      });
      window.__fuelOverlapObserver.observe({ type: "longtask", buffered: true });
    } catch {
      /* unsupported */
    }
  });

  await page.evaluate(() => {
    window.__fuelOverlapPerf = { longTaskMs: 0, longTaskCount: 0 };
    const host = document.querySelector("[data-testid=station-map]");
    const map = host?.__fuelMap;
    if (!map) return Promise.resolve(false);
    return new Promise((resolve) => {
      map.once("idle", () => resolve(true));
      map.panBy([120, 60], { duration: 0 });
    });
  });
  await page.waitForTimeout(400);
  return page.evaluate(() => window.__fuelOverlapPerf ?? { longTaskMs: 0, longTaskCount: 0 });
}

async function run() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.addInitScript(() => {
    window.__fuelOverlapPerf = { longTaskMs: 0, longTaskCount: 0 };
    try {
      window.__fuelOverlapObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.duration >= 50) {
            window.__fuelOverlapPerf.longTaskMs += entry.duration;
            window.__fuelOverlapPerf.longTaskCount += 1;
          }
        }
      });
      window.__fuelOverlapObserver.observe({ type: "longtask", buffered: true });
    } catch {
      /* unsupported */
    }
  });
  const rows = [];
  let longTasks = null;

  for (const scene of SCENES) {
    await page.goto(`${BASE_URL}${scene.path}`);
    await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 60_000 });
    await page.locator(".maplibregl-canvas").waitFor({ timeout: 60_000 });
    await page.getByTestId("cheapest-nearby").waitFor({ timeout: 60_000 });
    await waitForMapHost(page);
    for (const zoom of scene.zooms) {
      const sample = await measureOverlapAtZoom(page, zoom);
      rows.push({ scene: scene.name, label: LABEL, ...sample });
    }
    if (scene.name === "bondi" && longTasks == null) {
      longTasks = await measureMoveEndLongTasks(page);
    }
  }

  await browser.close();
  console.log(JSON.stringify({ label: LABEL, rows, moveEndLongTasks: longTasks }, null, 2));
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});