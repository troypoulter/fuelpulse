/* eslint-disable no-undef */
/**
 * Station sheet gestures at Hornsby (390×844, touch).
 *
 * Usage:
 *   PLAYWRIGHT_BASE_URL=... FUEL_SNAPSHOT_ORIGIN=... \
 *   node scripts/measure-station-sheet-gestures.mjs before|after [out.json]
 */
import { chromium, devices } from "@playwright/test";
import fs from "node:fs";

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const SNAPSHOT_ORIGIN = (process.env.FUEL_SNAPSHOT_ORIGIN ?? "").replace(/\/$/, "");
const LABEL = process.argv[2] ?? "run";
const OUT_PATH =
  process.argv[3] ??
  `/opt/cursor/artifacts/hornsby-sheet-gestures-${LABEL}.json`;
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
    const mapRect = map.getContainer().getBoundingClientRect();
    const chrome = document.querySelector("[data-testid=top-chrome]");
    const sheet = document.querySelector('[data-testid="app-sheet"]');
    const chromeBottom =
      chrome && mapRect
        ? chrome.getBoundingClientRect().bottom - mapRect.top
        : padding.top;
    let pill = null;
    let pillVisible = null;
    if (id != null) {
      const el = document.querySelector(
        `.fuel-price-pill[data-station-id="${id}"]`,
      );
      if (el) {
        const rect = el.getBoundingClientRect();
        const top = rect.top - mapRect.top;
        const bottom = rect.bottom - mapRect.top;
        pill = {
          x: rect.left + rect.width / 2 - mapRect.left,
          y: bottom,
          top,
        };
        const clearTop = top >= chromeBottom + 6;
        const sheetTop = sheet?.getBoundingClientRect().top ?? mapRect.bottom;
        const clearSheet = top < sheetTop - mapRect.top - 8;
        pillVisible = clearTop && clearSheet;
      }
    }
    return {
      lng: center.lng,
      lat: center.lat,
      zoom: map.getZoom(),
      paddingTop: padding.top ?? 0,
      paddingBottom: padding.bottom ?? 0,
      chromeBottomPx: Number(chromeBottom.toFixed(1)),
      pill,
      pillVisible,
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
  for (let i = 0; i < 22; i += 1) {
    await page.waitForTimeout(32);
    await tick();
  }
  const start = frames[0];
  const end = frames.at(-1);
  const maxCenterShiftPx = Math.max(
    ...frames.map((f) =>
      Math.hypot(
        (f.lng - start.lng) * 50_000,
        (f.lat - start.lat) * 50_000,
      ),
    ),
  );
  return {
    gesture: name,
    maxCenterShiftPx: Number(maxCenterShiftPx.toFixed(1)),
    paddingTopDelta: Number((end.paddingTop - start.paddingTop).toFixed(1)),
    paddingBottomDelta: Number((end.paddingBottom - start.paddingBottom).toFixed(1)),
    endChromeBottomPx: end.chromeBottomPx,
    pillEndY: end.pill?.y ?? null,
    pillVisible: end.pillVisible,
    pillClearOfChrome:
      end.pill == null
        ? null
        : end.pill.top >= end.chromeBottomPx + 6,
  };
}

async function tapStationById(page, stationId) {
  await page.evaluate((id) => {
    const el = document.querySelector(
      `.fuel-price-pill[data-station-id="${id}"]`,
    );
    el?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }, stationId);
}

async function closeSheet(page) {
  await page.getByRole("button", { name: "Close" }).first().tap();
  await page.waitForTimeout(450);
}

async function waitMap(page) {
  await page.goto(`${BASE_URL}${HORNSBY}`, { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 60_000 });
  await page.waitForFunction(
    () => document.querySelectorAll(".fuel-price-pill-visible").length > 0,
    undefined,
    { timeout: 90_000 },
  );
}

async function topEdgePillId(page) {
  return page.evaluate(() => {
    const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
    if (!map) return null;
    const mapRect = map.getContainer().getBoundingClientRect();
    let best = null;
    for (const el of document.querySelectorAll(
      ".fuel-price-pill-visible:not(.fuel-price-pill-leaving)",
    )) {
      if (el.classList.contains("fuel-price-pill-collision-dot")) continue;
      const id = Number(el.dataset.stationId);
      if (!Number.isFinite(id)) continue;
      const top = el.getBoundingClientRect().top - mapRect.top;
      if (!best || top < best.top) best = { id, top };
    }
    return best?.id ?? null;
  });
}

async function main() {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    ...devices["iPhone 13"],
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
    hasTouch: true,
  });
  const page = await context.newPage();
  await installSnapshotProxy(page);
  await waitMap(page);

  const gestures = [];
  const firstPillId = Number(
    await page.locator(".fuel-price-pill-visible").first().getAttribute("data-station-id"),
  );

  gestures.push(
    await recordGesture(page, "tap-pill-open", async () => {
      await tapStationById(page, firstPillId);
    }, firstPillId),
  );
  await closeSheet(page);

  const dotId = await page.evaluate(() => {
    const el = document.querySelector(
      ".fuel-price-pill-collision-dot.fuel-price-pill-visible",
    );
    return el ? Number(el.dataset.stationId) : null;
  });
  if (dotId != null) {
    gestures.push(
      await recordGesture(page, "tap-dot-open", async () => {
        await tapStationById(page, dotId);
      }, dotId),
    );
    await closeSheet(page);
  }

  const topId = await topEdgePillId(page);
  if (topId != null) {
    gestures.push(
      await recordGesture(page, "tap-top-edge-pill-open", async () => {
        await tapStationById(page, topId);
      }, topId),
    );
    await closeSheet(page);
  }

  gestures.push(
    await recordGesture(page, "close-map-tap", async () => {
      await tapStationById(page, firstPillId);
      await page.waitForTimeout(350);
      const map = page.locator(".maplibregl-canvas");
      const box = await map.boundingBox();
      if (box) {
        await page.touchscreen.tap(box.x + box.width * 0.35, box.y + box.height * 0.22);
      }
    }, null),
  );

  await tapStationById(page, firstPillId);
  await page.waitForTimeout(350);
  gestures.push(
    await recordGesture(page, "close-x", async () => {
      await page.getByRole("button", { name: "Close" }).first().tap();
    }, null),
  );

  await tapStationById(page, firstPillId);
  await page.waitForTimeout(350);
  gestures.push(
    await recordGesture(page, "close-swipe", async () => {
      const sheet = page.getByTestId("app-sheet");
      const box = await sheet.boundingBox();
      if (!box) return;
      await page.mouse.move(box.x + box.width / 2, box.y + 16);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height + 100, {
        steps: 14,
      });
      await page.mouse.up();
    }, null),
  );

  const secondId = await page.evaluate((skip) => {
    const ids = [...document.querySelectorAll(".fuel-price-pill-visible")]
      .map((el) => Number(el.dataset.stationId))
      .filter((id) => Number.isFinite(id) && id !== skip);
    return ids[0] ?? null;
  }, firstPillId);
  await tapStationById(page, firstPillId);
  await page.waitForTimeout(350);
  if (secondId != null) {
    gestures.push(
      await recordGesture(page, "switch-station", async () => {
        await tapStationById(page, secondId);
      }, secondId),
    );
  }

  const out = { label: LABEL, viewport: "390x844", gestures };
  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});