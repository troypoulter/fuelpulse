import { expect, test } from "@playwright/test";
import { BONDI_SEARCH, waitForApp } from "./helpers";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3456";

const viewports = [
  { width: 360, height: 780 },
  { width: 390, height: 844 },
];

for (const viewport of viewports) {
  test.describe(`station sheet @ ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test("footer reachable with scroll body", async ({ page }) => {
      await page.goto(`${BASE}${BONDI_SEARCH}`);
      await waitForApp(page);
      await page.getByRole("button", { name: "List" }).click();
      await page.getByTestId("station-card").first().click();
      await expect(page.getByTestId("station-sheet")).toBeVisible();

      const layout = await page.evaluate(() => {
        const footer = document.querySelector('[data-testid="station-sheet-footer"]');
        const panel = document.querySelector('[data-testid="app-sheet"]');
        const footerRect = footer?.getBoundingClientRect();
        const panelRect = panel?.getBoundingClientRect();
        const scroller = document.querySelector(
          '[data-testid="station-sheet"] .overflow-y-auto',
        );
        return {
          footerBottom: footerRect?.bottom ?? 0,
          panelBottom: panelRect?.bottom ?? 0,
          hasScroller: Boolean(scroller),
          scrollable:
            scroller != null && scroller.scrollHeight > scroller.clientHeight + 1,
        };
      });

      expect(layout.hasScroller).toBe(true);
      expect(layout.footerBottom).toBeLessThanOrEqual(layout.panelBottom + 2);
      if (layout.scrollable) {
        await page.evaluate(() => {
          const scroller = document.querySelector(
            '[data-testid="station-sheet"] .overflow-y-auto',
          );
          scroller?.scrollTo(0, scroller.scrollHeight);
        });
        const afterScroll = await page.evaluate(() => {
          const footer = document.querySelector('[data-testid="station-sheet-footer"]');
          const panel = document.querySelector('[data-testid="app-sheet"]');
          return (
            (footer?.getBoundingClientRect().bottom ?? 0) <=
            (panel?.getBoundingClientRect().bottom ?? 0) + 2
          );
        });
        expect(afterScroll).toBe(true);
      }

      await expect(page.getByRole("link", { name: "Station details" })).toBeVisible();
    });
  });
}

test("station sheet shows fuel fallback when fuel unavailable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    `${BASE}/search?lat=-33.8930404&lng=151.2765367&fuel=LPG&station=1&q=Bondi%20NSW%202026`,
  );
  await expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("station-sheet")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("station-fuel-unavailable")).toBeVisible();
  await expect(page.getByTestId("station-fuel-prices").locator("button").first()).toBeVisible();
});