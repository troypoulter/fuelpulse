import { expect, test } from "@playwright/test";
import {
  BONDI_SEARCH,
  MOBILE_VIEWPORTS,
  assertNoHorizontalOverflow,
  scrollByWheelOver,
  waitForApp,
  waitForMapFilters,
} from "./helpers";

for (const viewport of MOBILE_VIEWPORTS) {
  test.describe(`mobile layout ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("map, list, sheets, and panels avoid horizontal overflow", async ({
      page,
    }) => {
      await page.goto(BONDI_SEARCH);
      await waitForMapFilters(page);
      await assertNoHorizontalOverflow(page);

      const cheapestLabel = await page
        .getByTestId("cheapest-nearby")
        .getAttribute("aria-label");
      const cheapestStationName =
        cheapestLabel?.replace(/^Cheapest nearby:\s*/, "") ?? "";

      await page.getByRole("button", { name: "List" }).click();
      await expect(page.getByTestId("station-card").first()).toBeVisible();
      await assertNoHorizontalOverflow(page);

      const cheapestCard = page.locator(
        `[data-testid="station-card"][data-station-name="${cheapestStationName}"]`,
      );
      if ((await cheapestCard.count()) > 0) {
        await cheapestCard.click({ noWaitAfter: true });
      } else {
        await page.getByTestId("tab-map").click();
        await page.getByTestId("cheapest-nearby").click({ noWaitAfter: true });
      }
      const stationSheet = page.getByTestId("station-sheet");
      await expect(stationSheet).toBeVisible();
      await expect(stationSheet.getByTestId("station-fuel-prices")).toBeVisible();
      await assertNoHorizontalOverflow(page);

      await page.keyboard.press("Escape");
      await expect(stationSheet).toBeHidden();
      await page.getByTestId("tab-saved").click();
      await expect(
        page.getByRole("heading", { name: "Saved stations" }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page);
    });
  });
}

test.describe("mobile scroll and PWA invariants", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("station and trends sheets scroll over the chart without page scroll", async ({
    page,
  }) => {
    await page.goto(BONDI_SEARCH);
    await waitForApp(page);
    await page.getByTestId("cheapest-nearby").click();
    const stationSheet = page.getByTestId("station-sheet");
    const fuelTiles = stationSheet.getByTestId("station-fuel-prices");
    await expect(fuelTiles).toBeVisible();
    await scrollByWheelOver(page, fuelTiles, stationSheet);

    await page.getByRole("button", { name: "Close" }).first().click();
    await page.getByTestId("open-trends").click();
    const trends = page.getByTestId("trends-panel");
    const cycleChart = trends.getByTestId("price-cycle-chart");
    await expect(cycleChart).toBeVisible({ timeout: 15_000 });
    const layout = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight,
    }));
    expect(layout.scrollHeight).toBeLessThanOrEqual(layout.viewportHeight + 2);
  });

  test.describe("PWA assets", () => {
    test.use({ serviceWorkers: "allow" });

    test("manifest, service worker, and safe-area chrome on first paint", async ({
      page,
    }) => {
      await page.goto("/");
      await waitForApp(page);

      const manifest = await page.evaluate(async () => {
        const response = await fetch("/manifest.webmanifest");
        return response.json() as Promise<{ name: string; start_url: string }>;
      });
      expect(manifest.name).toBe("FuelPulse");
      expect(manifest.start_url).toBe("/");

      const swStatus = await page.evaluate(async () => {
        const response = await fetch("/sw.js");
        return response.ok;
      });
      expect(swStatus).toBeTruthy();
      await expect(page.getByTestId("top-chrome")).toHaveClass(/safe-area-inset-top/);
      await expect(page.getByTestId("bottom-tab-bar")).toHaveClass(
        /safe-area-inset-bottom/,
      );
      await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
        "href",
        /manifest\.webmanifest/,
      );
    });
  });
});