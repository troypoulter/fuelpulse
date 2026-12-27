import { expect, test } from "@playwright/test";
import { waitForApp } from "./helpers";

test.describe("trends area deep links", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("preserves ?area= when opening Trends from the tab bar", async ({ page }) => {
    await page.goto(
      "/?lat=-33.8930404&lng=151.2765367&fuel=E10&area=regional-nsw&q=Bondi",
    );
    await waitForApp(page);
    await page.getByTestId("open-trends").click();
    await expect(page.getByTestId("trends-panel")).toBeVisible();
    await expect(page.getByTestId("cycle-region-select")).toHaveValue("regional-nsw", {
      timeout: 15_000,
    });
  });
});