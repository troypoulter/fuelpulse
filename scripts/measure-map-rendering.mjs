/* eslint-disable no-undef */
/**
 * Compare GeoJSON in-view station count vs rendered pills/clusters at a zoom.
 * Usage: PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 node scripts/measure-map-rendering.mjs <label>
 */
import { chromium } from "@playwright/test";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const LABEL = process.argv[2] ?? "run";
const SCENES = [
  {
    name: "bondi",
    path: "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026",
    zooms: [10, 12, 13, 14],
  },
  {
    name: "sydney-cbd",
    path: "/search?lat=-33.8688&long=151.2093&fuelType=E10&radius=5&location=Sydney%20NSW%202000",
    zooms: [10, 12, 14],
  },
];

async function measureAtZoom(page, zoom) {
  await page.evaluate((z) => {
    const host = document.querySelector("[data-testid=station-map]");
    const map = host?.__fuelMap;
    if (map) map.jumpTo({ zoom: z });
  }, zoom);
  await page.waitForTimeout(1200);
  return page.evaluate(() => {
    const host = document.querySelector("[data-testid=station-map]");
    const map = host?.__fuelMap;
    if (!map) return null;
    const bounds = map.getBounds();
    const source = map.getSource("stations");
    const data = source?.serialize?.().data;
    const features = data?.features ?? [];
    const inBounds = features.filter((feature) => {
      if (feature.geometry?.type !== "Point") return false;
      const [lng, lat] = feature.geometry.coordinates;
      return bounds.contains([lng, lat]);
    }).length;
    const pills = document.querySelectorAll(
      ".fuel-price-pill.fuel-price-pill-visible, .fuel-price-pill:not(.fuel-price-pill-leaving)",
    ).length;
    const clusters = document.querySelectorAll(".fuel-cluster-badge").length;
    return {
      zoom: map.getZoom(),
      sourceFeatures: features.length,
      inBounds,
      pills,
      clusters,
    };
  });
}

async function run() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const rows = [];
  for (const scene of SCENES) {
    await page.goto(`${BASE_URL}${scene.path}`);
    await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 60_000 });
    await page.locator(".maplibregl-canvas").waitFor({ timeout: 60_000 });
    await page.getByTestId("cheapest-nearby").waitFor({ timeout: 60_000 });
    for (const zoom of scene.zooms) {
      const sample = await measureAtZoom(page, zoom);
      if (sample) rows.push({ scene: scene.name, label: LABEL, ...sample });
    }
  }
  await browser.close();
  console.log(JSON.stringify(rows, null, 2));
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});