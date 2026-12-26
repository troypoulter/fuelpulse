import { expect, test, type Page } from "@playwright/test";

async function waitForApp(page: Page) {
  await expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("bottom-tab-bar")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("cycle-bottom-bar")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator(".maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });
}

async function readMapCamera(page: Page) {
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

async function waitForStableCamera(page: Page) {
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

test.describe("Fuel Pulse mobile UX", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("compact cheapest strip and bottom tabs keep the map as the main view", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible();
    const cheapestFuelType = page.getByTestId("cheapest-fuel-type");
    await expect(cheapestFuelType).toBeVisible();
    await expect(cheapestFuelType).toHaveCSS("flex-shrink", "0");
    await expect(cheapestFuelType).toContainText("E10");
    const fuelTypeBox = await cheapestFuelType.boundingBox();
    expect(fuelTypeBox).toBeTruthy();
    if (fuelTypeBox) {
      expect(fuelTypeBox.width).toBeGreaterThan(28);
    }
    const cheapestVerdict = page.getByTestId("cheapest-verdict");
    await expect(cheapestVerdict).toBeVisible({ timeout: 15_000 });
    await expect(cheapestVerdict).toHaveCSS("white-space", "nowrap");
    await expect(cheapestVerdict).toHaveCSS("flex-shrink", "0");
    const verdictBox = await cheapestVerdict.boundingBox();
    expect(verdictBox).toBeTruthy();
    if (verdictBox) {
      expect(verdictBox.height).toBeLessThan(24);
    }
    await expect(page.getByRole("button", { name: "List" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Trends" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
    await expect(page.getByTestId("cycle-sparkline")).toHaveCount(0);
    await page.getByTestId("cheapest-peek-toggle").click();
    await expect(page.getByTestId("cycle-sparkline")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("open-trends").click();
    await expect(page.getByTestId("trends-panel")).toBeVisible();
    await expect(page.getByTestId("trends-days-90")).toHaveClass(/bg-foreground/);
  });

  test("station sheet opens with 90d price history chart after tapping cheapest", async ({
    page,
  }) => {
    await page.goto(
      "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026",
    );
    await waitForApp(page);
    await page.getByTestId("cheapest-nearby").click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId("station-price-history")).toBeVisible();
    await expect(page.getByTestId("station-history-days-90")).toHaveClass(/bg-foreground/);
    await expect(sheet.getByTestId("price-cycle-chart")).toBeVisible({ timeout: 15_000 });
    await expect(sheet.getByTestId("station-history-stats")).toBeVisible({ timeout: 15_000 });
    await expect(sheet.getByTestId("price-verdict-detail")).toBeVisible();
    await expect(sheet.getByTestId("station-history-verdict")).toHaveCount(0);
    await expect(sheet.getByTestId("station-fuel-prices")).toBeVisible();
    await expect(
      sheet.getByTestId("station-fuel-prices").getByTestId("fuel-freshness").first(),
    ).toBeVisible();
    const fuelTiers = await sheet
      .getByTestId("station-fuel-prices")
      .locator("[data-freshness-tier]")
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.freshnessTier ?? ""),
      );
    expect(fuelTiers).toContain("fresh");
    expect(fuelTiers).toContain("aging");
  });

  test("list cards show freshness badges and the verdict pill stays single-line at 320px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto(
      "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026",
    );
    await waitForApp(page);
    const cheapestVerdict = page.getByTestId("cheapest-verdict");
    await expect(cheapestVerdict).toBeVisible({ timeout: 15_000 });
    await expect(cheapestVerdict).toHaveCSS("white-space", "nowrap");
    const verdictBox = await cheapestVerdict.boundingBox();
    expect(verdictBox).toBeTruthy();
    if (verdictBox) {
      expect(verdictBox.height).toBeLessThan(24);
    }
    await page.getByRole("button", { name: "List" }).click();
    const card = page.getByTestId("station-card").first();
    await expect(card).toBeVisible();
    await expect(card.getByTestId("fuel-freshness")).toBeVisible();
    await expect(card).toHaveAttribute("data-freshness-tier", "fresh");
  });

  test("panning then switching to light mode preserves the map viewport", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "fuelpulse:prefs",
        JSON.stringify({ theme: "dark" }),
      );
    });
    await page.goto(
      "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026",
    );
    await waitForApp(page);
    await expect(page.locator("html.dark")).toHaveCount(1);
    await expect
      .poll(async () => (await readMapCamera(page))?.styleLoaded ?? false, {
        timeout: 20_000,
      })
      .toBeTruthy();

    const canvas = page.locator(".maplibregl-canvas");
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    if (!box) return;

    await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.42);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.78, box.y + box.height * 0.42, {
      steps: 20,
    });
    await page.mouse.up();
    await waitForStableCamera(page);

    const before = await readMapCamera(page);
    expect(before).toBeTruthy();
    if (!before) return;

    const themeButton = page.getByRole("button", { name: "Toggle colour theme" });
    await themeButton.click();
    await expect(page.locator("html.dark")).toHaveCount(0);
    await expect
      .poll(async () => (await readMapCamera(page))?.styleLoaded ?? false, {
        timeout: 20_000,
      })
      .toBeTruthy();
    await waitForStableCamera(page);

    const after = await readMapCamera(page);
    expect(after).toBeTruthy();
    if (!after) return;
    expect(Math.abs(after.lat - before.lat)).toBeLessThan(0.0008);
    expect(Math.abs(after.lng - before.lng)).toBeLessThan(0.0008);
    expect(Math.abs(after.zoom - before.zoom)).toBeLessThan(0.05);
    expect(Math.abs(after.bearing - before.bearing)).toBeLessThan(0.5);
    expect(Math.abs(after.pitch - before.pitch)).toBeLessThan(0.5);
  });

  test("price cycle select defaults to the zoomed-in region and sheet stays flush", async ({
    page,
  }) => {
    await page.goto(
      "/search?lat=-33.704&long=151.099&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Hornsby%20NSW%202077",
    );
    await waitForApp(page);
    await page.getByTestId("open-trends").click();
    await expect(page.getByTestId("trends-panel")).toBeVisible();
    await expect(page.getByTestId("cycle-region-select")).toHaveValue("sydney");
    await expect(page.getByTestId("trends-days-90")).toHaveClass(/bg-foreground/);

    const layout = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight,
      bodyOverflow: getComputedStyle(document.body).overflowY,
    }));
    expect(layout.scrollHeight).toBeLessThanOrEqual(layout.viewportHeight + 2);

    const scroller = page.getByTestId("trends-panel").locator(".overflow-y-auto");
    await scroller.evaluate((node) => {
      node.scrollTop = node.scrollHeight;
    });
    await scroller.evaluate((node) => {
      node.scrollTop = 0;
    });
    expect(await scroller.evaluate((node) => node.scrollTop)).toBe(0);

    await page.getByRole("button", { name: "Map" }).click();
    const input = page.getByPlaceholder("Suburb or postcode");
    await input.click();
    await input.fill("Melbourne");
    await expect(page.getByRole("option", { name: /Melbourne/i }).first()).toBeVisible();
    await page.getByRole("option", { name: /Melbourne/i }).first().click();
    await page.getByTestId("open-trends").click();
    const regionSelect = page.getByTestId("cycle-region-select");
    await expect(regionSelect).not.toHaveValue("melbourne", { timeout: 15_000 });
    const optionValues = await regionSelect.locator("option").evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLOptionElement).value),
    );
    expect(optionValues).not.toContain("melbourne");
    expect(optionValues).not.toContain("brisbane");
    expect(optionValues).not.toContain("adelaide");
    expect(optionValues.length).toBeGreaterThan(0);
    await expect(page.getByTestId("price-cycle-chart")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("cycle-empty")).toHaveCount(0);
    await expect(page.getByText("Loading history…")).toHaveCount(0);
    await expect(page.getByText("History is still loading.")).toHaveCount(0);
  });

  test("suburb search clears, offers major cities, and blurs after a pick", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    const input = page.getByPlaceholder("Suburb or postcode");
    await expect(page.getByTestId("suburb-search-clear")).toBeVisible();
    await page.getByTestId("suburb-search-clear").click();
    await expect(input).toHaveValue("");
    await expect(input).toBeFocused();
    await expect(page.getByTestId("major-city-picks")).toBeVisible();
    await expect(page.getByRole("option", { name: /Sydney NSW/i })).toBeVisible();
    await expect(page.getByRole("option", { name: /Melbourne VIC/i })).toBeVisible();
    await expect(page.getByRole("option", { name: /Perth WA/i })).toBeVisible();
    await page.getByRole("option", { name: /Melbourne VIC/i }).click();
    await expect(input).not.toBeFocused();
    await expect(input).toHaveValue(/Melbourne/i);

    await input.click();
    await page.getByTestId("suburb-search-clear").click();
    await input.fill("Hornsby");
    await expect(page.getByRole("option", { name: /Hornsby/i }).first()).toBeVisible();
    await input.press("Enter");
    await expect(input).not.toBeFocused();
  });

  test("compass reset appears after rotation and restores north", async ({
    page,
  }) => {
    await page.goto(
      "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026",
    );
    await waitForApp(page);
    await expect
      .poll(async () => (await readMapCamera(page))?.styleLoaded ?? false, {
        timeout: 20_000,
      })
      .toBeTruthy();
    await expect(page.getByTestId("map-compass-reset")).toHaveCount(0);
    await page.evaluate(() => {
      const host = document.querySelector('[data-testid="station-map"]') as
        | (HTMLElement & {
            __fuelMap?: { easeTo: (options: { bearing: number; duration: number }) => void };
          })
        | null;
      host?.__fuelMap?.easeTo({ bearing: 48, duration: 0 });
    });
    await expect(page.getByTestId("map-compass-reset")).toBeVisible();
    await page.getByTestId("map-compass-reset").click();
    await expect
      .poll(async () => Math.abs((await readMapCamera(page))?.bearing ?? 99), {
        timeout: 5_000,
      })
      .toBeLessThan(1);
    await expect(page.getByTestId("map-compass-reset")).toHaveCount(0);
  });
});
