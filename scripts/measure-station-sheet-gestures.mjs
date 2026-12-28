/* eslint-disable no-undef */
/**
 * Troy-style station sheet gestures at Hornsby (390×844, touch).
 * Records camera center/zoom/padding and selected pill screen position per frame.
 *
 * Usage:
 *   PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 \
 *   FUEL_SNAPSHOT_ORIGIN=https://fuelpulse.vercel.app \
 *   node scripts/measure-station-sheet-gestures.mjs [before|after]
 */
import { chromium, devices } from "@playwright/test";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const SNAPSHOT_ORIGIN = (process.env.FUEL_SNAPSHOT_ORIGIN ?? "").replace(/\/$/, "");
const LABEL = process.argv[2] ?? "run";
const HORNSBY =
  "/search?lat=-33.7047&long=151.0993&fuelType=E10&radius=8&sortBy=price&location=Hornsby%20NSW%202077";

async function installSnapshotProxy(page) {
  if (!SNAPSHOT_ORIGIN) return;
  await page.route("**/api/snapshot**", async (route) => {
    const url = new URL(route.request().url());
    const target = `${SNAPSHOT_ORIGIN}${url.pathname}${url.search}`;
    const response = await fetch(target, { headers: { accept: "application/json" } });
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

async function sampleMap(page, stationId) {
  return page.evaluate((id) => {
    const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
    if (!map) return null;
    const center = map.getCenter();
    const padding = map.getPadding();
    let pill = null;
    if (id != null) {
      const el = document.querySelector(
        `.fuel-price-pill[data-station-id="${id}"]`,
      );
      if (el) {
        const rect = el.getBoundingClientRect();
        const mapRect = map.getContainer().getBoundingClientRect();
        pill = {
          x: rect.left + rect.width / 2 - mapRect.left,
          y: rect.bottom - mapRect.top,
        };
      }
    }
    return {
      lng: center.lng,
      lat: center.lat,
      zoom: map.getZoom(),
      paddingBottom: padding.bottom ?? 0,
      pill,
    };
  }, stationId);
}

async function recordGesture(page, name, action, stationId) {
  const frames = [];
  const tick = async () => {
    frames.push({ t: frames.length * 32, ...(await sampleMap(page, stationId)) });
  };
  await tick();
  await action();
  for (let i = 0; i < 18; i += 1) {
    await page.waitForTimeout(32);
    await tick();
  }
  const start = frames[0];
  const end = frames.at(-1);
  const maxCenterShift = Math.max(
    ...frames.map((f) =>
      Math.hypot(
        (f.lng - start.lng) * 50_000,
        (f.lat - start.lat) * 50_000,
      ),
    ),
  );
  const pillShift =
    start.pill && end.pill
      ? Math.hypot(end.pill.x - start.pill.x, end.pill.y - start.pill.y)
      : null;
  return {
    gesture: name,
    frames: frames.length,
    start,
    end,
    maxCenterShiftPx: Number(maxCenterShift.toFixed(1)),
    pillShiftPx: pillShift == null ? null : Number(pillShift.toFixed(1)),
    paddingDelta: Number((end.paddingBottom - start.paddingBottom).toFixed(1)),
  };
}

async function main() {
  const iphone = devices["iPhone 13"];
  const browser = await chromium.launch();
  const context = await browser.newContext({
    ...iphone,
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
    hasTouch: true,
  });
  const page = await context.newPage();
  await installSnapshotProxy(page);
  await page.goto(`${BASE_URL}${HORNSBY}`, { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 60_000 });
  await page.waitForFunction(
    () => document.querySelectorAll(".fuel-price-pill-visible").length > 0,
    undefined,
    { timeout: 90_000 },
  );

  const pillId = await page.evaluate(() => {
    const full = document.querySelector(
      ".fuel-price-pill-visible.fuel-price-pill-selected, .fuel-price-pill-visible:not(.fuel-price-pill-collision-dot)",
    );
    const dot = document.querySelector(
      ".fuel-price-pill-collision-dot.fuel-price-pill-visible",
    );
    const pick = full ?? dot;
    return pick ? Number(pick.dataset.stationId) : null;
  });

  const results = [];

  results.push(
    await recordGesture(page, "tap-pill", async () => {
      await page.locator(".fuel-price-pill-visible").first().tap();
    }, pillId),
  );

  await page.getByRole("button", { name: "Close" }).first().tap();
  await page.waitForTimeout(400);

  const dot = page.locator(".fuel-price-pill-collision-dot.fuel-price-pill-visible").first();
  if (await dot.count()) {
    const dotId = Number(await dot.getAttribute("data-station-id"));
    results.push(
      await recordGesture(page, "tap-dot", async () => {
        await dot.tap();
      }, dotId),
    );
    await page.getByRole("button", { name: "Close" }).first().tap();
    await page.waitForTimeout(400);
  }

  results.push(
    await recordGesture(page, "close-backdrop", async () => {
      await page.locator(".fuel-price-pill-visible").first().tap();
      await page.waitForTimeout(200);
      await page.getByTestId("station-sheet-backdrop").tap({ position: { x: 40, y: 40 } });
    }, null),
  );

  await page.locator(".fuel-price-pill-visible").first().tap();
  await page.waitForTimeout(300);
  results.push(
    await recordGesture(page, "close-button", async () => {
      await page.getByRole("button", { name: "Close" }).first().tap();
    }, null),
  );

  await page.locator(".fuel-price-pill-visible").first().tap();
  await page.waitForTimeout(300);
  results.push(
    await recordGesture(page, "swipe-sheet-down", async () => {
      const sheet = page.getByTestId("app-sheet");
      const box = await sheet.boundingBox();
      if (!box) return;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + 12);
      await page.mouse.move(box.x + box.width / 2, box.y + 12);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height + 80, { steps: 12 });
      await page.mouse.up();
    }, null),
  );

  const out = { label: LABEL, viewport: "390x844", gestures: results };
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});