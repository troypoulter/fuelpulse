import { expect, type Page } from "@playwright/test";

export const BONDI_SEARCH =
  "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026";

export const MOBILE_VIEWPORTS = [
  { name: "small-phone", width: 320, height: 568 },
  { name: "standard-phone", width: 390, height: 844 },
] as const;

export async function waitForApp(page: Page, options?: { map?: boolean }) {
  await Promise.all([
    expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
      timeout: 20_000,
    }),
    expect(page.getByTestId("bottom-tab-bar")).toBeVisible({
      timeout: 20_000,
    }),
    expect(page.getByTestId("cycle-bottom-bar")).toBeVisible({
      timeout: 20_000,
    }),
    expect(page.getByTestId("map-filter-row")).toBeVisible({
      timeout: 20_000,
    }),
  ]);
  if (options?.map !== false) {
    await expect(page.locator(".maplibregl-canvas")).toBeVisible({
      timeout: 12_000,
    });
  }
}

export async function waitForMapFilters(page: Page) {
  await Promise.all([
    expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
      timeout: 15_000,
    }),
    expect(page.getByTestId("map-filter-row")).toBeVisible({
      timeout: 15_000,
    }),
    expect(page.getByTestId("cheapest-nearby")).toBeVisible({
      timeout: 15_000,
    }),
  ]);
}

export async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
}

export async function expectFilterPillClosed(page: Page, testId: string) {
  await expect(page.getByTestId(testId)).toHaveAttribute("aria-expanded", "false");
}

export async function expectFilterPillOpen(page: Page, testId: string) {
  await expect(page.getByTestId(testId)).toHaveAttribute("aria-expanded", "true");
}

export async function openFilterPill(page: Page, testId: string) {
  const pill = page.getByTestId(testId);
  await expectFilterPillClosed(page, testId);
  await pill.click();
  await expectFilterPillOpen(page, testId);
}

export async function pickFuelType(page: Page, code: string) {
  await openFilterPill(page, "filter-pill-fuel");
  await page.getByTestId(`filter-fuel-${code}`).click();
  await expect(page.getByTestId("filter-pill-fuel")).toContainText(code);
}

export async function pickSort(page: Page, sort: "price" | "distance") {
  await page.getByTestId("tab-list").click({ force: true });
  await page.getByTestId(`sort-${sort}`).click({ force: true });
}

export async function pickTrendsDays(page: Page, days: 30 | 90) {
  await expect(page.getByTestId("trends-filter-row")).toBeVisible({ timeout: 15_000 });
  const pill = page.getByTestId("trends-filter-range");
  await pill.scrollIntoViewIfNeeded();
  await pill.click({ force: true });
  await page.getByTestId(`trends-days-${days}`).click({ force: true });
  await expect(pill).toContainText(`${days}d`);
}

export async function assertRowFitsWithoutScroll(
  target: ReturnType<Page["locator"]>,
) {
  const overflow = await target.evaluate((node) => ({
    scrollWidth: node.scrollWidth,
    clientWidth: node.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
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

export async function scrollByWheelOver(
  page: Page,
  target: ReturnType<Page["locator"]>,
  scroller: ReturnType<Page["locator"]>,
) {
  await expect(target).toBeVisible();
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
