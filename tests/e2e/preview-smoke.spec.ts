import { expect, test, type Page } from "@playwright/test";

const PREVIEW_BASE_URL = process.env.PLAYWRIGHT_BASE_URL;
const HORNSBY = { lat: -33.704, lng: 151.099 };

async function waitForApp(page: Page) {
  await expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByText(/Cheapest in view|Loading prices|No stations/i).first(),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
}

async function readMapCamera(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector('[data-testid="station-map"]') as
      | (HTMLElement & {
          __fuelMap?: {
            getCenter: () => { lat: number; lng: number };
            getZoom: () => number;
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
      styleLoaded: map.isStyleLoaded(),
    };
  });
}

function attachFailureGuards(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });
  page.on("response", (response) => {
    if (response.status() >= 500) {
      serverErrors.push(`${response.status()} ${response.url()}`);
    }
  });

  return {
    assertClean() {
      expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
      expect(pageErrors, pageErrors.join("\n")).toEqual([]);
      expect(serverErrors, serverErrors.join("\n")).toEqual([]);
    },
  };
}

test.describe("Preview deployment smoke", () => {
  test.skip(
    !PREVIEW_BASE_URL,
    "Preview smoke runs against PLAYWRIGHT_BASE_URL on a real deployment",
  );
  test.use({ viewport: { width: 390, height: 844 } });

  test("home loads cleanly without console errors, 5xx responses, or overflow", async ({
    page,
  }) => {
    const guards = attachFailureGuards(page);
    await page.goto("/");
    await waitForApp(page);
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible({
      timeout: 20_000,
    });
    await assertNoHorizontalOverflow(page);
    guards.assertClean();
  });

  test("searching Hornsby loads local stations with real prices", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    const input = page.getByPlaceholder("Suburb or postcode");
    await input.click();
    await input.fill("Hornsby");
    await expect(page.getByRole("option", { name: /Hornsby/i }).first()).toBeVisible();
    await page.getByRole("option", { name: /Hornsby/i }).first().click();
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible({
      timeout: 20_000,
    });
    const priceText = await page
      .getByTestId("cheapest-nearby")
      .locator("p.font-mono")
      .innerText();
    const price = Number.parseFloat(priceText);
    expect(price).toBeGreaterThan(0);
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible({
      timeout: 20_000,
    });
    const addresses = await page
      .getByTestId("station-card")
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).innerText),
      );
    expect(addresses.some((text) => /Hornsby|Asquith|Waitara|Normanhurst/i.test(text))).toBe(
      true,
    );
    await assertNoHorizontalOverflow(page);
  });

  test("toggling theme preserves the Hornsby map viewport", async ({ page }) => {
    await page.goto(
      "/search?lat=-33.704&long=151.099&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Hornsby%20NSW%202077",
    );
    await waitForApp(page);
    await expect
      .poll(async () => (await readMapCamera(page))?.styleLoaded ?? false, {
        timeout: 20_000,
      })
      .toBeTruthy();

    const before = await readMapCamera(page);
    expect(before).toBeTruthy();
    if (!before) return;
    expect(Math.abs(before.lat - HORNSBY.lat)).toBeLessThan(0.08);
    expect(Math.abs(before.lng - HORNSBY.lng)).toBeLessThan(0.08);

    await page.getByRole("button", { name: "Toggle colour theme" }).click();
    await expect
      .poll(async () => (await readMapCamera(page))?.styleLoaded ?? false, {
        timeout: 20_000,
      })
      .toBeTruthy();
    await page.waitForTimeout(400);

    const after = await readMapCamera(page);
    expect(after).toBeTruthy();
    if (!after) return;
    expect(Math.abs(after.lat - before.lat)).toBeLessThan(0.0008);
    expect(Math.abs(after.lng - before.lng)).toBeLessThan(0.0008);
    expect(Math.abs(after.zoom - before.zoom)).toBeLessThan(0.05);
    expect(Math.abs(after.lat - HORNSBY.lat)).toBeLessThan(0.08);
    expect(Math.abs(after.lng - HORNSBY.lng)).toBeLessThan(0.08);
  });

  test("price cycle sheet defaults to 90d and renders without overflow", async ({
    page,
  }) => {
    await page.goto(
      "/search?lat=-33.704&long=151.099&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Hornsby%20NSW%202077",
    );
    await waitForApp(page);
    await page.getByRole("button", { name: "Price Cycle" }).click();
    await expect(page.getByTestId("trends-panel")).toBeVisible();
    await expect(page.getByTestId("trends-days-90")).toHaveClass(/bg-foreground/);
    await expect(
      page.getByTestId("cycle-empty").or(page.getByTestId("price-cycle-chart")),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("cycle-loading")).toHaveCount(0);
    await expect(page.getByText("Loading history…")).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  });

  test("tapping a station opens details with valid prices", async ({ page }) => {
    await page.goto(
      "/search?lat=-33.704&long=151.099&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Hornsby%20NSW%202077",
    );
    await waitForApp(page);
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("cheapest-nearby").click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible();
    const priceText = await sheet.locator(".font-mono.text-3xl").innerText();
    const price = Number.parseFloat(priceText);
    expect(price).toBeGreaterThan(0);
    await assertNoHorizontalOverflow(page);
  });
});
