import { expect, test } from "@playwright/test";
import { BONDI_SEARCH, waitForApp } from "./helpers";

test.describe("map sheet pin visibility", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("selected pill stays above the station sheet after opening", async ({
    page,
  }) => {
    await page.goto(BONDI_SEARCH);
    await waitForApp(page);
    await page.evaluate(() => {
      const host = document.querySelector('[data-testid="station-map"]') as
        | (HTMLElement & {
            __fuelMap?: { easeTo: (o: { zoom: number; duration: number }) => void };
          })
        | null;
      host?.__fuelMap?.easeTo({ zoom: 12.5, duration: 0 });
    });
    await expect
      .poll(async () => page.locator(".fuel-price-pill").count())
      .toBeGreaterThan(0);

    await page.evaluate(() => {
      const pill = document.querySelector<HTMLButtonElement>(
        'button.fuel-price-pill[data-station-id="1"]',
      );
      pill?.click();
    });
    await expect(page.getByTestId("station-sheet")).toBeVisible();
    await expect(page.locator(".fuel-price-pill-selected")).toBeVisible();
    await expect
      .poll(async () => {
        const layout = await page.evaluate(() => {
          const sheet = document.querySelector('[data-testid="app-sheet"]');
          const pillNode = document.querySelector(
            ".fuel-price-pill-selected, .fuel-price-pill.fuel-price-pill-selected",
          );
          const sheetTop = sheet?.getBoundingClientRect().top ?? 0;
          const pillRect = pillNode?.getBoundingClientRect();
          return pillRect ? pillRect.bottom <= sheetTop + 4 : false;
        });
        return layout;
      })
      .toBe(true);

    const layout = await page.evaluate(() => {
      const sheet = document.querySelector('[data-testid="app-sheet"]');
      const pillNode = document.querySelector(
        ".fuel-price-pill-selected, .fuel-price-pill.fuel-price-pill-selected",
      );
      const sheetTop = sheet?.getBoundingClientRect().top ?? 0;
      const pillRect = pillNode?.getBoundingClientRect();
      return {
        sheetTop,
        pillBottom: pillRect?.bottom ?? 0,
        pillTop: pillRect?.top ?? 0,
      };
    });

    expect(layout.pillBottom).toBeGreaterThan(0);
    expect(layout.pillTop).toBeGreaterThan(40);
    expect(layout.pillBottom).toBeLessThanOrEqual(layout.sheetTop + 4);
  });
});