/* eslint-disable no-undef */
/**
 * Count overlapping visible price-pill pairs and moveend long-task cost.
 * Usage:
 *   node scripts/measure-pill-overlap.mjs <label>           # with collision pass
 *   node scripts/measure-pill-overlap.mjs <label> --raw      # collision disabled (before)
 */
import { chromium } from "@playwright/test";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const LABEL = process.argv[2] ?? "run";
const RAW_OVERLAPS = process.argv.includes("--raw");
const GAP_PX = 4;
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

async function waitForDomPillsAtZoom(page, zoom) {
  await page.evaluate(async (z) => {
    const host = document.querySelector("[data-testid=station-map]");
    const map = host?.__fuelMap;
    if (!map) return;
    const center = map.getCenter();
    map.jumpTo({ zoom: z, center, duration: 0 });
    map.setZoom(z);
    await new Promise((resolve) => {
      if (!map.isMoving()) resolve();
      else map.once("idle", () => resolve());
    });
    map.panBy([0.5, 0.5], { duration: 0 });
    await new Promise((resolve) => {
      if (!map.isMoving()) resolve();
      else map.once("idle", () => resolve());
    });
  }, zoom);

  await page.waitForFunction(
    (z) => {
      const host = document.querySelector("[data-testid=station-map]");
      const map = host?.__fuelMap;
      if (!map || Math.abs(map.getZoom() - z) > 0.02) return false;
      const pills = document.querySelectorAll(
        ".fuel-price-pill.fuel-price-pill-visible:not(.fuel-price-pill-leaving)",
      );
      return pills.length > 0;
    },
    zoom,
    { timeout: 45_000 },
  );

  await page.waitForTimeout(350);
}

async function measureOverlapAtZoom(page, zoom, options) {
  await waitForDomPillsAtZoom(page, zoom);
  if (!options?.raw) {
    for (let pass = 0; pass < 10; pass += 1) {
      await page.evaluate(() => {
        const host = document.querySelector("[data-testid=station-map]");
        host?.__fuelRerunPillCollisions?.();
      });
      await page.waitForTimeout(100);
    }
    await page.waitForTimeout(200);
  }

  return page.evaluate(
    ({ rawOverlaps, gap }) => {
      if (rawOverlaps) {
        for (const el of document.querySelectorAll(".fuel-price-pill-collision-hidden")) {
          el.classList.remove("fuel-price-pill-collision-hidden");
        }
      }
      const selector = rawOverlaps
        ? ".fuel-price-pill.fuel-price-pill-visible:not(.fuel-price-pill-leaving)"
        : ".fuel-price-pill.fuel-price-pill-visible:not(.fuel-price-pill-leaving):not(.fuel-price-pill-collision-hidden)";
      const pills = [...document.querySelectorAll(selector)];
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
              a.right <= b.left + gap ||
              a.left >= b.right - gap ||
              a.bottom <= b.top + gap ||
              a.top >= b.bottom - gap
            )
          ) {
            pairs += 1;
          }
        }
      }
      const host = document.querySelector("[data-testid=station-map]");
      const map = host?.__fuelMap;
      let inBounds = 0;
      if (map?.queryRenderedFeatures) {
        try {
          inBounds = map.queryRenderedFeatures(undefined, {
            layers: ["unclustered"],
          }).length;
        } catch {
          inBounds = 0;
        }
      }
      return {
        zoom: map?.getZoom() ?? null,
        pillCount: rects.length,
        inBoundsFeatures: inBounds,
        overlapPairs: pairs,
      };
    },
    { rawOverlaps: RAW_OVERLAPS, gap: GAP_PX },
  );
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
  if (RAW_OVERLAPS) {
    await page.addInitScript(() => {
      window.__FUEL_DISABLE_PILL_COLLISION = true;
    });
  }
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
    for (const zoom of scene.zooms) {
      const path = scene.path.includes("&z=")
        ? scene.path.replace(/&z=\d+/, `&z=${zoom}`)
        : `${scene.path}&z=${zoom}`;
      await page.goto(`${BASE_URL}${path}`);
      await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 60_000 });
      await page.locator(".maplibregl-canvas").waitFor({ timeout: 60_000 });
      await page.getByTestId("cheapest-nearby").waitFor({ timeout: 60_000 });
      await waitForMapHost(page);
      const sample = await measureOverlapAtZoom(page, zoom, { raw: RAW_OVERLAPS });
      if (sample.pillCount < 1) {
        throw new Error(
          `No DOM pills at ${scene.name} z${zoom} (inBoundsFeatures=${sample.inBoundsFeatures})`,
        );
      }
      rows.push({ scene: scene.name, label: LABEL, targetZoom: zoom, ...sample });
      if (scene.name === "bondi" && zoom === scene.zooms[0] && longTasks == null) {
        longTasks = await measureMoveEndLongTasks(page);
      }
    }
  }

  await browser.close();
  console.log(
    JSON.stringify(
      {
        label: LABEL,
        raw: RAW_OVERLAPS,
        gapPx: GAP_PX,
        rows,
        moveEndLongTasks: longTasks,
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