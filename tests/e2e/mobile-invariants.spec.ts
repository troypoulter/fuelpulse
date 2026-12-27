import { expect, test } from "@playwright/test";
import {
  BONDI_SEARCH,
  MOBILE_VIEWPORTS,
  assertNoHorizontalOverflow,
  assertSheetFlush,
  assertSingleLineVerdict,
  clickThemeUntil,
  readMapCamera,
  scrollByWheelOver,
  waitForApp,
  waitForStableCamera,
} from "./helpers";

for (const viewport of MOBILE_VIEWPORTS) {
  test.describe(`mobile invariants ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("map, list, sheets, and station page have zero horizontal overflow", async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await page.goto(BONDI_SEARCH);
      await waitForApp(page);
      await expect(page.getByTestId("cheapest-nearby")).toBeVisible({
        timeout: 20_000,
      });
      await assertNoHorizontalOverflow(page);
      await assertSingleLineVerdict(page);

      await page.getByRole("button", { name: "List" }).click();
      await expect(page.getByTestId("station-card").first()).toBeVisible({
        timeout: 15_000,
      });
      await assertNoHorizontalOverflow(page);

      await page.getByTestId("station-card").first().click();
      const stationSheet = page.getByTestId("station-sheet");
      await expect(stationSheet).toBeVisible();
      await expect(stationSheet.getByTestId("price-cycle-chart")).toBeVisible({
        timeout: 15_000,
      });
      await assertNoHorizontalOverflow(page);
      await assertSheetFlush(page, "app-sheet");

      await page.getByRole("button", { name: "Close" }).first().click();
      await expect(stationSheet).toHaveCount(0);
      await page.getByRole("button", { name: "Trends" }).click();
      await expect(page.getByTestId("trends-panel")).toBeVisible();
      await expect(
        page.getByTestId("cycle-empty").or(page.getByTestId("price-cycle-chart")),
      ).toBeVisible({ timeout: 15_000 });
      await assertNoHorizontalOverflow(page);
      await page.getByRole("button", { name: "Saved" }).click();
      await expect(page.getByTestId("saved-panel")).toBeVisible();
      await assertNoHorizontalOverflow(page);

      await page.getByRole("button", { name: "Map" }).click();
      await expect(page.getByTestId("cheapest-nearby")).toBeVisible();
      await page.getByTestId("cheapest-nearby").click();
      await expect(page.getByTestId("station-sheet")).toBeVisible();
      const details = page.getByRole("link", { name: "Station details" });
      const href = await details.getAttribute("href");
      expect(href).toMatch(/\/stations\/\d+/);
      await page.goto(href!);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({
        timeout: 20_000,
      });
      await assertNoHorizontalOverflow(page);
    });

    test("station sheet and price cycle drawer scroll cleanly, including over the chart", async ({
      page,
    }) => {
      await page.goto(BONDI_SEARCH);
      await waitForApp(page);
      await page.getByTestId("cheapest-nearby").click();
      const stationSheet = page.getByTestId("station-sheet");
      await expect(stationSheet).toBeVisible();
      await expect(stationSheet.getByTestId("station-history-stats")).toBeVisible({
        timeout: 15_000,
      });
      const stationChart = stationSheet.getByTestId("price-cycle-chart");
      await expect(stationChart).toBeVisible();
      await assertSheetFlush(page, "app-sheet");
      await scrollByWheelOver(page, stationChart, stationSheet);
      await assertSheetFlush(page, "app-sheet");

      await page.getByRole("button", { name: "Close" }).first().click();
      await page.getByTestId("open-trends").click();
      const trends = page.getByTestId("trends-panel");
      await expect(trends).toBeVisible();
      const cycleChart = trends.getByTestId("price-cycle-chart");
      await expect(cycleChart).toBeVisible({ timeout: 15_000 });
      await expect(trends.getByTestId("history-stats")).toBeVisible({
        timeout: 15_000,
      });
      const cycleScroller = trends.locator(".overflow-y-auto");
      await scrollByWheelOver(page, cycleChart, cycleScroller);
      await assertNoHorizontalOverflow(page);
    });

    test("theme toggle is bidirectional and keeps the map camera on home and station pages", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        if (!localStorage.getItem("fuelpulse:prefs")) {
          localStorage.setItem(
            "fuelpulse:prefs",
            JSON.stringify({ theme: "dark" }),
          );
        }
      });
      await page.goto(BONDI_SEARCH);
      await waitForApp(page);
      await expect(page.locator("html.dark")).toHaveCount(1);
      await expect
        .poll(async () => (await readMapCamera(page))?.styleLoaded ?? false, {
          timeout: 20_000,
        })
        .toBeTruthy();
      await waitForStableCamera(page);

      const before = await readMapCamera(page);
      expect(before).toBeTruthy();
      if (!before) return;

      await clickThemeUntil(page, "light");
      await expect(page.locator("html.dark")).toHaveCount(0);
      await expect
        .poll(async () => (await readMapCamera(page))?.styleLoaded ?? false, {
          timeout: 20_000,
        })
        .toBeTruthy();
      await waitForStableCamera(page);
      const afterLight = await readMapCamera(page);
      expect(afterLight).toBeTruthy();
      if (!afterLight) return;
      expect(Math.abs(afterLight.lat - before.lat)).toBeLessThan(0.0008);
      expect(Math.abs(afterLight.lng - before.lng)).toBeLessThan(0.0008);
      expect(Math.abs(afterLight.zoom - before.zoom)).toBeLessThan(0.05);

      await clickThemeUntil(page, "dark");
      await expect(page.locator("html.dark")).toHaveCount(1);
      await expect
        .poll(async () => (await readMapCamera(page))?.styleLoaded ?? false, {
          timeout: 20_000,
        })
        .toBeTruthy();
      await waitForStableCamera(page);
      const afterDark = await readMapCamera(page);
      expect(afterDark).toBeTruthy();
      if (!afterDark) return;
      expect(Math.abs(afterDark.lat - before.lat)).toBeLessThan(0.0008);
      expect(Math.abs(afterDark.lng - before.lng)).toBeLessThan(0.0008);
      expect(Math.abs(afterDark.zoom - before.zoom)).toBeLessThan(0.05);

      await page.getByTestId("cheapest-nearby").click();
      await expect(page.getByTestId("station-sheet")).toBeVisible();
      const href = await page
        .getByRole("link", { name: "Station details" })
        .getAttribute("href");
      expect(href).toMatch(/\/stations\/\d+/);
      await page.goto(href!);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator("html.dark")).toHaveCount(1);
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
        "content",
        "#0a0a0a",
      );

      await page.goto(BONDI_SEARCH);
      await waitForApp(page);
      await clickThemeUntil(page, "light");
      await expect(page.locator("html.dark")).toHaveCount(0);
      await page.goto(href!);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator("html.dark")).toHaveCount(0);
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
        "content",
        "#fafafa",
      );
    });
  });
}
