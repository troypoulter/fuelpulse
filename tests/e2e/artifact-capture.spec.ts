import { expect, test } from "@playwright/test";
import { installHonestyFixtures } from "./honesty-fixtures";
import { waitForApp } from "./helpers";

const BONDI_SEARCH =
  "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026";

test.describe("mobile artifact capture", () => {
  test.skip(Boolean(process.env.CI), "Manual screenshot capture for PR review");
  test.use({ viewport: { width: 390, height: 844 } });

  test("saves station, trends, peek, and cluster screenshots", async ({ page }) => {
    test.setTimeout(120_000);
    await installHonestyFixtures(page);
    await page.goto(BONDI_SEARCH);
    await waitForApp(page, { map: false });
    await page.getByTestId("cheapest-nearby").waitFor({ timeout: 20_000 });

    await page.getByTestId("cheapest-peek-toggle").click();
    await page.getByTestId("cycle-sparkline").waitFor({ timeout: 15_000 });
    await page.screenshot({
      path: "/opt/cursor/artifacts/map-cycle-peek-mobile.png",
    });

    await page.getByTestId("open-trends").click();
    await page.getByTestId("trends-panel").waitFor();
    await page.getByTestId("price-cycle-chart").waitFor({ timeout: 15_000 });
    await page.getByTestId("trends-tank-summary").waitFor({ timeout: 15_000 });
    await page.screenshot({
      path: "/opt/cursor/artifacts/trends-mobile.png",
    });

    await page.getByRole("button", { name: "Map" }).click();
    await page.getByTestId("cheapest-nearby").click();
    await page.getByTestId("station-sheet").waitFor();
    await page.screenshot({
      path: "/opt/cursor/artifacts/station-sheet-mobile.png",
    });
    await page.getByRole("button", { name: "Close" }).click();

    await page.locator(".maplibregl-canvas").hover({ force: true });
    for (let i = 0; i < 7; i += 1) {
      await page.mouse.wheel(0, 900);
    }
    await page.evaluate(() => {
      const host = document.querySelector("[data-testid='station-map']") as
        | (HTMLElement & { __fuelMap?: { easeTo: (o: { bearing: number; duration: number }) => void } })
        | null;
      host?.__fuelMap?.easeTo({ bearing: 24, duration: 0 });
    });
    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const host = document.querySelector("[data-testid='station-map']") as
            | (HTMLElement & {
                __fuelMap?: {
                  querySourceFeatures: (id: string) => Array<{ properties?: { cluster?: boolean } }>;
                };
              })
            | null;
          const features = host?.__fuelMap?.querySourceFeatures("stations") ?? [];
          return features.filter((feature) => feature.properties?.cluster).length;
        });
      }, { timeout: 10_000 })
      .toBeGreaterThan(0);
    await page.screenshot({
      path: "/opt/cursor/artifacts/map-clusters-mobile.png",
    });
  });
});