import { expect, test } from "@playwright/test";
import { waitForApp } from "./helpers";

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
});

test.describe("Suburb search fixes", () => {
  test("no-results state, Horns ranking, postcode Enter, Melbourne guidance", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    const input = page.getByPlaceholder("Suburb or postcode");

    await input.tap();
    await input.fill("zzzznotaplace");
    await expect(page.getByTestId("suburb-search-no-results")).toBeVisible();
    await expect(input).toHaveAttribute("aria-expanded", "true");

    await input.fill("Horns");
    await expect(page.getByRole("option").first()).toContainText("Hornsby");
    await expect(page.getByRole("option").first()).not.toContainText("Heights");

    await input.fill("2077");
    await input.press("Enter");
    await expect(input).toHaveValue(/Hornsby NSW 2077/);

    await page.getByTestId("suburb-search-clear").tap();
    await page.getByRole("option", { name: /Melbourne VIC/i }).tap();
    await expect(page.getByText(/NSW is currently supported/i)).toBeVisible({
      timeout: 25_000,
    });
  });
});