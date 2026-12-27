import { expect, type Page } from "@playwright/test";

export const BONDI_SEARCH =
  "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026";

export const MOBILE_VIEWPORTS = [
  { name: "small-phone", width: 320, height: 568 },
  { name: "standard-phone", width: 390, height: 844 },
] as const;

export async function waitForApp(page: Page, options?: { map?: boolean }) {
  await expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("bottom-tab-bar")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("cycle-bottom-bar")).toBeVisible({
    timeout: 30_000,
  });
  if (options?.map !== false) {
    await expect(page.locator(".maplibregl-canvas")).toBeVisible({
      timeout: 20_000,
    });
  }
}

export async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
}

export async function assertSheetFlush(page: Page, testId: string) {
  const layout = await page.evaluate((id) => {
    const panel = document.querySelector(`[data-testid="${id}"]`);
    const rect = panel?.getBoundingClientRect();
    return {
      sheetBottom: rect ? rect.bottom : 0,
      viewportHeight: window.innerHeight,
      scrollHeight: document.documentElement.scrollHeight,
    };
  }, testId);
  expect(layout.sheetBottom).toBeGreaterThan(layout.viewportHeight - 4);
  expect(layout.scrollHeight).toBeLessThanOrEqual(layout.viewportHeight + 2);
}

export async function assertSingleLineVerdict(page: Page) {
  const verdict = page.getByTestId("cheapest-verdict");
  await expect(verdict).toBeVisible({ timeout: 15_000 });
  await expect(verdict).toHaveCSS("white-space", "nowrap");
  const box = await verdict.boundingBox();
  expect(box).toBeTruthy();
  if (box) {
    expect(box.height).toBeLessThanOrEqual(36);
  }
  const overflow = await verdict.evaluate((node) => ({
    scrollWidth: node.scrollWidth,
    clientWidth: node.clientWidth,
    scrollHeight: node.scrollHeight,
    clientHeight: node.clientHeight,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
  expect(overflow.scrollHeight).toBeLessThanOrEqual(overflow.clientHeight + 1);

  const fuelType = page.getByTestId("cheapest-fuel-type");
  await expect(fuelType).toBeVisible();
  const fuelBox = await fuelType.boundingBox();
  expect(fuelBox).toBeTruthy();
  if (fuelBox) {
    expect(fuelBox.width).toBeGreaterThan(20);
    expect(fuelBox.height).toBeGreaterThan(8);
  }
  const fuelClip = await fuelType.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return {
      text: node.textContent ?? "",
      width: rect.width,
      height: rect.height,
      scrollWidth: node.scrollWidth,
      clientWidth: node.clientWidth,
    };
  });
  expect(fuelClip.text).toMatch(/E10|U91|P95|P98|DL|PDL|LPG/);
  expect(fuelClip.scrollWidth).toBeLessThanOrEqual(fuelClip.clientWidth + 1);
}

export async function readMapCamera(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector('[data-testid="station-map"]') as
      | (HTMLElement & {
          __fuelMap?: {
            getCenter: () => { lat: number; lng: number };
            getZoom: () => number;
            getBearing: () => number;
            getPitch: () => number;
            isStyleLoaded: () => boolean;
          };
        })
      | null;
    const map = host?.__fuelMap;
    if (!map) return null;
    const center = map.getCenter();
    return {
      lat: center.lat,
      lng: center.lng,
      zoom: map.getZoom(),
      bearing: map.getBearing(),
      pitch: map.getPitch(),
      styleLoaded: map.isStyleLoaded(),
    };
  });
}

export async function waitForStableCamera(page: Page) {
  let previous = "";
  await expect
    .poll(
      async () => {
        const camera = await readMapCamera(page);
        if (!camera?.styleLoaded) return false;
        const key = `${camera.lat.toFixed(5)}:${camera.lng.toFixed(5)}:${camera.zoom.toFixed(3)}:${camera.bearing.toFixed(2)}:${camera.pitch.toFixed(2)}`;
        const stable = previous !== "" && key === previous;
        previous = key;
        return stable;
      },
      { timeout: 10_000 },
    )
    .toBeTruthy();
}

export async function clickThemeUntil(
  page: Page,
  resolved: "dark" | "light",
) {
  const themeButton = page.getByRole("button", { name: "Toggle colour theme" });
  for (let i = 0; i < 3; i += 1) {
    const isDark = (await page.locator("html.dark").count()) > 0;
    if ((resolved === "dark") === isDark) return;
    await themeButton.click();
  }
  if (resolved === "dark") {
    await expect(page.locator("html.dark")).toHaveCount(1);
  } else {
    await expect(page.locator("html.dark")).toHaveCount(0);
  }
}

/** History finished loading and the chart node is mounted (not mid swap remount). */
export async function waitForSettledPriceChart(
  container: ReturnType<Page["locator"]>,
  statsTestId: "station-history-stats" | "history-stats" = "station-history-stats",
) {
  await expect(container.getByTestId(statsTestId)).toBeVisible({
    timeout: 15_000,
  });
  const chart = container.getByTestId("price-cycle-chart");
  await expect
    .poll(
      async () => {
        if ((await chart.count()) !== 1) return false;
        if (!(await chart.isVisible())) return false;
        const box = await chart.boundingBox();
        return box !== null && box.height > 8;
      },
      { timeout: 15_000, intervals: [50, 100, 200, 300] },
    )
    .toBe(true);
}

export async function scrollByWheelOver(
  page: Page,
  target: ReturnType<Page["locator"]>,
  scroller: ReturnType<Page["locator"]>,
) {
  await expect(target).toBeVisible({ timeout: 15_000 });
  const before = await scroller.evaluate((node) => ({
    scrollTop: node.scrollTop,
    scrollHeight: node.scrollHeight,
    clientHeight: node.clientHeight,
  }));
  const pageScrollBefore = await page.evaluate(() => window.scrollY);

  await target.hover({ force: true });
  await page.mouse.wheel(0, 480);

  if (before.scrollHeight > before.clientHeight + 8) {
    await expect
      .poll(async () => scroller.evaluate((node) => node.scrollTop), {
        timeout: 5_000,
      })
      .toBeGreaterThan(before.scrollTop);

    const afterDown = await scroller.evaluate((node) => node.scrollTop);
    const deltaDown = afterDown - before.scrollTop;
    await scroller.hover({ force: true });
    await page.mouse.wheel(0, -640);
    // Tiny scroll deltas on very short viewports are unreliable after wheel-up.
    if (deltaDown > 20) {
      await expect
        .poll(async () => scroller.evaluate((node) => node.scrollTop), {
          timeout: 5_000,
        })
        .toBeLessThan(afterDown);
    }
  } else {
    await expect
      .poll(async () => scroller.evaluate((node) => node.scrollTop))
      .toBe(before.scrollTop);
  }

  expect(await page.evaluate(() => window.scrollY)).toBe(pageScrollBefore);
}
