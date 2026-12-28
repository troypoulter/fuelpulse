/* eslint-disable no-undef */
/**
 * Station sheet gestures at Hornsby (390×844, touch).
 *
 * Each gesture reloads Hornsby, waits until the camera is still, puts the
 * sheet in a known state, then records from the first touch until the camera
 * and sheet settle. Shift is the screen-pixel travel of the geographic point
 * that sat at the map centre when recording started.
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
const SETTLE_STABLE_MS = 400;
const PILL_STABLE_MS = 5000;
const SETTLE_TIMEOUT_MS = 30_000;
const SAMPLE_MS = 32;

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

async function sampleMap(page, stationId, anchor) {
  return page.evaluate(
    ({ id, anchorLng, anchorLat }) => {
      const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
      if (!map) return null;
      const center = map.getCenter();
      const padding = map.getPadding();
      const mapRect = map.getContainer().getBoundingClientRect();
      const chrome = document.querySelector("[data-testid=top-chrome]");
      const sheet = document.querySelector('[data-testid="station-sheet"]');
      const chromeBottom =
        chrome && mapRect
          ? chrome.getBoundingClientRect().bottom - mapRect.top
          : padding.top;
      const projected =
        anchorLng != null && anchorLat != null
          ? map.project([anchorLng, anchorLat])
          : map.project(center);
      let pill = null;
      let pillVisible = null;
      let pillWouldHide = null;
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
          const sheetTop = sheet?.getBoundingClientRect().top ?? mapRect.bottom;
          const clearTop = top >= chromeBottom + 6;
          const clearSheet = bottom <= sheetTop - mapRect.top + 4;
          pillVisible = Boolean(sheet) && clearTop && clearSheet;
          const sheetEl = document.querySelector("[data-testid=app-sheet]");
          const laidOutSheetTop =
            sheetEl && sheetEl.offsetHeight > 0
              ? window.innerHeight - sheetEl.offsetHeight - mapRect.top
              : mapRect.height - Math.max(padding.bottom ?? 0, Math.round(mapRect.height * 0.82));
          pillWouldHide = !clearTop || bottom > laidOutSheetTop - 4;
        }
      }
      return {
        lng: center.lng,
        lat: center.lat,
        zoom: map.getZoom(),
        moving: map.isMoving(),
        paddingTop: padding.top ?? 0,
        paddingBottom: padding.bottom ?? 0,
        chromeBottomPx: Number(chromeBottom.toFixed(1)),
        anchorX: projected.x,
        anchorY: projected.y,
        sheetOpen: Boolean(sheet),
        pill,
        pillVisible,
        pillWouldHide,
      };
    },
    { id: stationId, anchorLng: anchor?.lng ?? null, anchorLat: anchor?.lat ?? null },
  );
}

function lngLatToWorldPx(lng, lat, zoom) {
  const scale = 512 * 2 ** zoom;
  const x = ((lng + 180) / 360) * scale;
  const sin = Math.sin((lat * Math.PI) / 180);
  const y =
    (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale;
  return { x, y };
}

async function waitCameraSettled(page) {
  const started = Date.now();
  let last = null;
  let stableSince = Date.now();
  while (Date.now() - started < SETTLE_TIMEOUT_MS) {
    const sample = await sampleMap(page, null, null);
    if (!sample) {
      await page.waitForTimeout(SAMPLE_MS);
      continue;
    }
    const same =
      last &&
      !sample.moving &&
      Math.abs(sample.lng - last.lng) < 1e-7 &&
      Math.abs(sample.lat - last.lat) < 1e-7 &&
      Math.abs(sample.zoom - last.zoom) < 1e-4 &&
      sample.paddingTop === last.paddingTop &&
      sample.paddingBottom === last.paddingBottom;
    if (!same) stableSince = Date.now();
    last = sample;
    if (same && Date.now() - stableSince >= SETTLE_STABLE_MS) return sample;
    await page.waitForTimeout(SAMPLE_MS);
  }
  throw new Error(`camera did not settle: ${JSON.stringify(last)}`);
}

async function sheetOpen(page) {
  return page.getByTestId("station-sheet").isVisible().catch(() => false);
}

async function waitSheet(page, open) {
  if (open) {
    await page.getByTestId("station-sheet").waitFor({ state: "visible", timeout: 15_000 });
    return;
  }
  await page.getByTestId("station-sheet").waitFor({ state: "hidden", timeout: 15_000 });
}

async function waitPillsSettled(page) {
  const started = Date.now();
  let last = "";
  let stableSince = Date.now();
  while (Date.now() - started < SETTLE_TIMEOUT_MS) {
    const key = await page.evaluate(() =>
      [...document.querySelectorAll(".fuel-price-pill-visible")]
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return `${el.dataset.stationId}:${rect.top.toFixed(1)}:${rect.left.toFixed(1)}`;
        })
        .sort()
        .join("|"),
    );
    if (key !== last) stableSince = Date.now();
    last = key;
    if (key && Date.now() - stableSince >= PILL_STABLE_MS) return;
    await page.waitForTimeout(SAMPLE_MS);
  }
  throw new Error("pills did not settle");
}

async function tapStationById(page, stationId) {
  const target = await page.evaluate((id) => {
    const el = document.querySelector(`.fuel-price-pill[data-station-id="${id}"]`);
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const stack = document.elementsFromPoint(x, y);
    const pillUnder = stack
      .map((node) => node.closest?.(".fuel-price-pill"))
      .find(Boolean);
    return {
      x,
      y,
      hitsSelf: pillUnder === el,
    };
  }, stationId);
  if (!target) throw new Error(`pill ${stationId} missing`);
  if (!target.hitsSelf) {
    throw new Error(`pill ${stationId} tap would miss the pill`);
  }
  await page.touchscreen.tap(target.x, target.y);
}

async function openSheetSettled(page, stationId) {
  await waitCameraSettled(page);
  await waitPillsSettled(page);
  await tapStationById(page, stationId);
  await waitSheet(page, true);
  await waitCameraSettled(page);
  await waitPillsSettled(page);
  if (!(await sheetOpen(page))) {
    throw new Error(`setup failed to open sheet for ${stationId}`);
  }
}

async function recordGesture(page, name, action, options) {
  const { stationId, expectSheetOpen, expectSheetOpenAtStart } = options;
  await waitCameraSettled(page);
  await waitPillsSettled(page);
  const start = await sampleMap(page, stationId, null);
  if (!start) throw new Error(`${name}: map missing at start`);
  const sheetAtStart = await sheetOpen(page);
  if (sheetAtStart !== expectSheetOpenAtStart) {
    throw new Error(
      `${name}: expected sheet ${expectSheetOpenAtStart ? "open" : "closed"} at start, got ${
        sheetAtStart ? "open" : "closed"
      }`,
    );
  }
  await page.evaluate(
    ({ id, anchorLng, anchorLat }) => {
      const sample = () => {
        const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
        if (!map) return null;
        const center = map.getCenter();
        const padding = map.getPadding();
        const mapRect = map.getContainer().getBoundingClientRect();
        const chrome = document.querySelector("[data-testid=top-chrome]");
        const sheet = document.querySelector('[data-testid="station-sheet"]');
        const chromeBottom =
          chrome && mapRect
            ? chrome.getBoundingClientRect().bottom - mapRect.top
            : padding.top;
        const projected = map.project([anchorLng, anchorLat]);
        let pill = null;
        let pillVisible = null;
        let pillWouldHide = null;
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
            const sheetTop = sheet?.getBoundingClientRect().top ?? mapRect.bottom;
            const clearTop = top >= chromeBottom + 6;
            const clearSheet = bottom <= sheetTop - mapRect.top + 4;
            pillVisible = Boolean(sheet) && clearTop && clearSheet;
            const sheetEl = document.querySelector("[data-testid=app-sheet]");
            const laidOutSheetTop =
              sheetEl && sheetEl.offsetHeight > 0
                ? window.innerHeight - sheetEl.offsetHeight - mapRect.top
                : mapRect.height -
                  Math.max(padding.bottom ?? 0, Math.round(mapRect.height * 0.82));
            pillWouldHide = !clearTop || bottom > laidOutSheetTop - 4;
          }
        }
        return {
          lng: center.lng,
          lat: center.lat,
          zoom: map.getZoom(),
          moving: map.isMoving(),
          paddingTop: padding.top ?? 0,
          paddingBottom: padding.bottom ?? 0,
          chromeBottomPx: Number(chromeBottom.toFixed(1)),
          anchorX: projected.x,
          anchorY: projected.y,
          sheetOpen: Boolean(sheet),
          pill,
          pillVisible,
          pillWouldHide,
        };
      };
      const started = performance.now();
      const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
      window.__fuelGestureFrames = [{ t: 0, ...sample() }];
      const push = () => {
        const next = sample();
        if (!next) return;
        window.__fuelGestureFrames.push({
          t: Math.round(performance.now() - started),
          ...next,
        });
      };
      window.__fuelGesturePush = push;
      map?.on("move", push);
      const tick = () => {
        push();
        window.__fuelGestureRaf = window.requestAnimationFrame(tick);
      };
      window.__fuelGestureRaf = window.requestAnimationFrame(tick);
    },
    { id: stationId, anchorLng: start.lng, anchorLat: start.lat },
  );
  const stopRecorder = () =>
    page.evaluate(() => {
      const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
      if (window.__fuelGesturePush) map?.off("move", window.__fuelGesturePush);
      if (window.__fuelGestureRaf) window.cancelAnimationFrame(window.__fuelGestureRaf);
    });
  try {
    await action();
  } catch (error) {
    await stopRecorder();
    throw error;
  }
  const started = Date.now();
  let last = start;
  let stableSince = Date.now();
  let settled = false;
  while (Date.now() - started < SETTLE_TIMEOUT_MS) {
    await page.waitForTimeout(SAMPLE_MS);
    const sample = await sampleMap(page, stationId, {
      lng: start.lng,
      lat: start.lat,
    });
    const same =
      sample &&
      last &&
      !sample.moving &&
      Math.abs(sample.lng - last.lng) < 1e-7 &&
      Math.abs(sample.lat - last.lat) < 1e-7 &&
      sample.paddingTop === last.paddingTop &&
      sample.paddingBottom === last.paddingBottom &&
      sample.sheetOpen === expectSheetOpen;
    if (!same) stableSince = Date.now();
    last = sample;
    if (same && Date.now() - stableSince >= SETTLE_STABLE_MS) {
      settled = true;
      break;
    }
  }
  const frames = await page.evaluate(() => {
    const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
    if (window.__fuelGesturePush) map?.off("move", window.__fuelGesturePush);
    if (window.__fuelGestureRaf) window.cancelAnimationFrame(window.__fuelGestureRaf);
    return window.__fuelGestureFrames ?? [];
  });
  if (!settled) {
    const sheetNow = await sheetOpen(page);
    if (sheetNow !== expectSheetOpen) {
      throw new Error(
        `${name}: expected sheet ${expectSheetOpen ? "open" : "closed"}, got ${
          sheetNow ? "open" : "closed"
        }`,
      );
    }
    throw new Error(`${name}: camera and sheet did not settle after the gesture`);
  }
  if (frames.length < 2) {
    throw new Error(`${name}: gesture recorder captured no samples`);
  }
  const end = frames.at(-1);
  const sheetAtEnd = await sheetOpen(page);
  if (sheetAtEnd !== expectSheetOpen) {
    throw new Error(
      `${name}: expected sheet ${expectSheetOpen ? "open" : "closed"}, got ${
        sheetAtEnd ? "open" : "closed"
      }`,
    );
  }
  const startPxLog = lngLatToWorldPx(start.lng, start.lat, start.zoom);
  const shiftLog = Math.max(
    ...frames.map((frame) => {
      const px = lngLatToWorldPx(frame.lng, frame.lat, start.zoom);
      return Math.hypot(px.x - startPxLog.x, px.y - startPxLog.y);
    }),
  );
  console.error(
    `${name} shift=${shiftLog.toFixed(1)} sheet=${sheetAtEnd ? "open" : "closed"}`,
  );
  const startPx = lngLatToWorldPx(start.lng, start.lat, start.zoom);
  const maxCenterShiftPx = Math.max(
    ...frames.map((frame) => {
      const px = lngLatToWorldPx(frame.lng, frame.lat, start.zoom);
      return Math.hypot(px.x - startPx.x, px.y - startPx.y);
    }),
  );
  const recordedStart = frames[0];
  const maxProjectedAnchorShiftPx = Math.max(
    ...frames.map((frame) =>
      Math.hypot(
        frame.anchorX - recordedStart.anchorX,
        frame.anchorY - recordedStart.anchorY,
      ),
    ),
  );
  const sheetElTop = await page.evaluate(() => {
    const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
    const sheet = document.querySelector("[data-testid=app-sheet]");
    if (!map || !sheet || sheet.offsetHeight <= 0) return null;
    return window.innerHeight - sheet.offsetHeight - map.getContainer().getBoundingClientRect().top;
  });
  const startBottom = start.pill?.top != null && start.pill?.y != null ? start.pill.y : null;
  return {
    gesture: name,
    stationId,
    sheetAtStart,
    sheetAtEnd,
    startPillTop: start.pill?.top ?? null,
    startPillBottom: startBottom,
    sheetTopAtEnd: sheetElTop,
    startCenter: { lng: start.lng, lat: start.lat, zoom: start.zoom },
    endCenter: { lng: end.lng, lat: end.lat, zoom: end.zoom },
    pinWouldHideIfUnmoved:
      startBottom != null && sheetElTop != null
        ? startBottom > sheetElTop - 4 || start.pill.top < (start.chromeBottomPx ?? 0)
        : start.pillWouldHide,
    maxCenterShiftPx: Number(maxCenterShiftPx.toFixed(1)),
    maxProjectedAnchorShiftPx: Number(maxProjectedAnchorShiftPx.toFixed(1)),
    paddingTopDelta: Number((end.paddingTop - start.paddingTop).toFixed(1)),
    paddingBottomDelta: Number((end.paddingBottom - start.paddingBottom).toFixed(1)),
    zoomDelta: Number((end.zoom - start.zoom).toFixed(3)),
    pinNeededRevealAtStart: start.pillWouldHide,
    pillVisible: end.pillVisible,
    pillEndTop: end.pill?.top ?? null,
    frames: frames.length,
    measureMs: end.t,
  };
}

async function loadHornsby(page) {
  await page.goto(`${BASE_URL}${HORNSBY}`, { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder("Suburb or postcode").waitFor({ timeout: 60_000 });
  await page.waitForFunction(
    () => document.querySelectorAll(".fuel-price-pill-visible").length > 0,
    undefined,
    { timeout: 90_000 },
  );
  await waitCameraSettled(page);
  await waitPillsSettled(page);
  if (await sheetOpen(page)) {
    throw new Error("sheet was open after Hornsby load");
  }
}

async function firstVisiblePillId(page) {
  return page.evaluate(() => {
    const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
    const mapRect = map.getContainer().getBoundingClientRect();
    const chrome = document.querySelector("[data-testid=top-chrome]");
    const chromeBottom = chrome
      ? chrome.getBoundingClientRect().bottom
      : mapRect.top;
    for (const el of document.querySelectorAll(
      ".fuel-price-pill-visible:not(.fuel-price-pill-leaving):not(.fuel-price-pill-collision-dot)",
    )) {
      const rect = el.getBoundingClientRect();
      if (rect.top < chromeBottom + 4) continue;
      if (rect.bottom > mapRect.bottom - 80) continue;
      const id = Number(el.dataset.stationId);
      const hit = document.elementFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      if (Number.isFinite(id) && hit?.closest?.(".fuel-price-pill") === el) return id;
    }
    return null;
  });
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
      const rect = el.getBoundingClientRect();
      const top = rect.top - mapRect.top;
      const hit = document.elementFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      if (hit?.closest?.(".fuel-price-pill") !== el) continue;
      if (!best || top < best.top) best = { id, top };
    }
    return best;
  });
}

async function visibleDotId(page) {
  return page.evaluate(() => {
    const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
    const mapRect = map.getContainer().getBoundingClientRect();
    const chrome = document.querySelector("[data-testid=top-chrome]");
    const chromeBottom = chrome
      ? chrome.getBoundingClientRect().bottom
      : mapRect.top;
    for (const el of document.querySelectorAll(
      ".fuel-price-pill-collision-dot.fuel-price-pill-visible",
    )) {
      const rect = el.getBoundingClientRect();
      if (rect.top < chromeBottom + 4) continue;
      if (rect.bottom > mapRect.bottom - 80) continue;
      const id = Number(el.dataset.stationId);
      const hit = document.elementFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      if (Number.isFinite(id) && hit?.closest?.(".fuel-price-pill") === el) return id;
    }
    return null;
  });
}

async function secondVisiblePillId(page, skip) {
  return page.evaluate((skipId) => {
    const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
    const mapRect = map.getContainer().getBoundingClientRect();
    const sheet = document.querySelector('[data-testid="station-sheet"]');
    const sheetTop = sheet?.getBoundingClientRect().top ?? mapRect.bottom;
    const chrome = document.querySelector("[data-testid=top-chrome]");
    const chromeBottom = chrome
      ? chrome.getBoundingClientRect().bottom
      : mapRect.top;
    for (const el of document.querySelectorAll(
      ".fuel-price-pill-visible:not(.fuel-price-pill-leaving)",
    )) {
      const id = Number(el.dataset.stationId);
      if (!Number.isFinite(id) || id === skipId) continue;
      const rect = el.getBoundingClientRect();
      if (rect.top < chromeBottom + 4) continue;
      if (rect.bottom > sheetTop - 4) continue;
      const stack = document.elementsFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      const pillUnder = stack
        .map((node) => node.closest?.(".fuel-price-pill"))
        .find(Boolean);
      if (pillUnder !== el) continue;
      return id;
    }
    return null;
  }, skip);
}

async function tapMapBackground(page) {
  const point = await page.evaluate(() => {
    const map = document.querySelector("[data-testid=station-map]")?.__fuelMap;
    const mapRect = map.getContainer().getBoundingClientRect();
    const chrome = document.querySelector("[data-testid=top-chrome]");
    const sheet = document.querySelector('[data-testid="app-sheet"]');
    const top = (chrome?.getBoundingClientRect().bottom ?? mapRect.top) + 24;
    const bottom = (sheet?.getBoundingClientRect().top ?? mapRect.bottom) - 24;
    const candidates = [
      [0.22, 0.35],
      [0.78, 0.35],
      [0.5, 0.28],
      [0.18, 0.45],
    ];
    for (const [fx, fy] of candidates) {
      const x = mapRect.left + mapRect.width * fx;
      const y = top + (bottom - top) * fy;
      const stack = document.elementsFromPoint(x, y);
      if (stack.length === 0) continue;
      if (
        stack.some((node) =>
          node.closest?.(".fuel-price-pill, .fuel-cluster-badge, [data-testid=app-sheet]"),
        )
      ) {
        continue;
      }
      const hit = stack[0];
      return { x, y, tag: hit.tagName, testId: hit.getAttribute("data-testid") };
    }
    return null;
  });
  if (!point) throw new Error("no empty map point to tap");
  await page.touchscreen.tap(point.x, point.y);
  return point;
}

async function swipeSheetClosed(page) {
  const box = await page.getByTestId("app-sheet").boundingBox();
  if (!box) throw new Error("sheet missing for swipe");
  const x = box.x + box.width / 2;
  const y = box.y + 18;
  await page.touchscreen.tap(x, y);
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  });
  for (let i = 1; i <= 12; i += 1) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: y + i * 18 }],
    });
  }
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await session.detach();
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

  const gestures = [];
  let failed = false;
  const runGesture = async (name, setup, action, optionsFor) => {
    let options = {
      stationId: null,
      expectSheetOpen: false,
      expectSheetOpenAtStart: false,
    };
    try {
      await setup();
      options = optionsFor();
      gestures.push(await recordGesture(page, name, action, options));
    } catch (error) {
      failed = true;
      const message = error instanceof Error ? error.message : String(error);
      console.error(`${name} failed: ${message}`);
      gestures.push({
        gesture: name,
        stationId: options.stationId ?? null,
        error: message,
        sheetAtEnd: await sheetOpen(page),
      });
    }
  };

  let pillId = null;
  await runGesture(
    "tap-pill-open",
    async () => {
      await loadHornsby(page);
      pillId = await firstVisiblePillId(page);
      if (pillId == null) throw new Error("no tappable pill");
    },
    async () => {
      await tapStationById(page, pillId);
    },
    () => ({
      stationId: pillId,
      expectSheetOpen: true,
      expectSheetOpenAtStart: false,
    }),
  );

  let dotId = null;
  await runGesture(
    "tap-dot-open",
    async () => {
      await loadHornsby(page);
      dotId = await visibleDotId(page);
      if (dotId == null) throw new Error("no tappable collision dot");
    },
    async () => {
      await tapStationById(page, dotId);
    },
    () => ({
      stationId: dotId,
      expectSheetOpen: true,
      expectSheetOpenAtStart: false,
    }),
  );

  let top = null;
  await runGesture(
    "tap-top-edge-pill-open",
    async () => {
      await loadHornsby(page);
      top = await topEdgePillId(page);
      if (top?.id == null) throw new Error("no top-edge pill");
    },
    async () => {
      await tapStationById(page, top.id);
    },
    () => ({
      stationId: top.id,
      expectSheetOpen: true,
      expectSheetOpenAtStart: false,
    }),
  );

  let closePillId = null;
  await runGesture(
    "close-map-tap",
    async () => {
      await loadHornsby(page);
      closePillId = await firstVisiblePillId(page);
      await openSheetSettled(page, closePillId);
    },
    async () => {
      await tapMapBackground(page);
    },
    () => ({
      stationId: closePillId,
      expectSheetOpen: false,
      expectSheetOpenAtStart: true,
    }),
  );

  let closeXId = null;
  await runGesture(
    "close-x",
    async () => {
      await loadHornsby(page);
      closeXId = await firstVisiblePillId(page);
      await openSheetSettled(page, closeXId);
    },
    async () => {
      await page.getByRole("button", { name: "Close" }).first().tap();
    },
    () => ({
      stationId: closeXId,
      expectSheetOpen: false,
      expectSheetOpenAtStart: true,
    }),
  );

  let closeSwipeId = null;
  await runGesture(
    "close-swipe",
    async () => {
      await loadHornsby(page);
      closeSwipeId = await firstVisiblePillId(page);
      await openSheetSettled(page, closeSwipeId);
    },
    async () => {
      await swipeSheetClosed(page);
    },
    () => ({
      stationId: closeSwipeId,
      expectSheetOpen: false,
      expectSheetOpenAtStart: true,
    }),
  );

  let switchTo = null;
  await runGesture(
    "switch-station",
    async () => {
      await loadHornsby(page);
      const switchFrom = await firstVisiblePillId(page);
      await openSheetSettled(page, switchFrom);
      await waitPillsSettled(page);
      switchTo = await secondVisiblePillId(page, switchFrom);
      if (switchTo == null) throw new Error("no second pill to switch to");
    },
    async () => {
      await tapStationById(page, switchTo);
    },
    () => ({
      stationId: switchTo,
      expectSheetOpen: true,
      expectSheetOpenAtStart: true,
    }),
  );

  const out = {
    label: LABEL,
    viewport: "390x844",
    metric:
      "maxCenterShiftPx is geographic camera-centre travel in pixels at the starting zoom. Padding changes do not count as a centre shift.",
    gestures,
  };
  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
