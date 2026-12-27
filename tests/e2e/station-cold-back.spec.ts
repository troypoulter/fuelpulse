import { expect, test } from "@playwright/test";
import { waitForApp } from "./helpers";

const COLD_STATION_URL =
  "/stations/1?lat=-33.8915&lng=151.2767&q=Campbell%20Parade%2C%20Bondi%20Beach%20NSW%202026&fuel=E10";

test.describe("cold station page history", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("browser back leaves station sheet and returns to search", async ({
    page,
  }) => {
    await page.goto(COLD_STATION_URL);
    await expect(page.getByTestId("station-sheet")).toBeVisible({
      timeout: 45_000,
    });
    await page.waitForFunction(() => window.history.length >= 2);

    await page.goBack();

    await expect(page).toHaveURL(/\/search/, { timeout: 15_000 });
    await expect(page.getByTestId("app-sheet")).toBeHidden();
    await waitForApp(page);
  });
});