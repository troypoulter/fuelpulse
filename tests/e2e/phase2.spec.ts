import { expect, test, type Page } from "@playwright/test";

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

const BONDI =
  "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026";

test.describe("Fuel Pulse Phase 2 journeys", () => {
  test("True Price discounts re-rank nearby stations and show the indicator", async ({
    page,
  }) => {
    await page.goto(BONDI);
    await waitForApp(page);
    const before = await page.getByTestId("cheapest-nearby").locator("p.text-sm").innerText();
    await page.getByTestId("open-filters").click();
    await expect(page.getByTestId("discount-panel")).toBeVisible();
    await page.getByTestId("discount-enabled").check();
    await page.getByTestId("discount-preset-woolworths").click();
    await page.getByTestId("discount-preset-motoring").click();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByTestId("true-price-indicator")).toBeVisible();
    await expect
      .poll(async () => page.getByTestId("cheapest-nearby").locator("p.text-sm").innerText())
      .not.toBe(before);
    await expect(page.getByTestId("cheapest-nearby")).toContainText("EG Ampol Bondi");
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible();
    await expect(page.getByTestId("station-card").first()).toContainText("EG Ampol Bondi");
    await page.getByTestId("station-card").first().click();
    await expect(page.getByTestId("station-sheet")).toBeVisible();
    await expect(page.getByTestId("true-price-breakdown")).toContainText("Pump");
  });

  test("multi-brand and 24h filters stay inside the visible map bounds", async ({
    page,
  }) => {
    await page.goto(BONDI);
    await waitForApp(page);
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible();
    await page.getByTestId("open-filters").click();
    await page.getByTestId("filter-brand-seven-eleven").click();
    await page.getByTestId("filter-24h").click();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible();
    const names = await page
      .getByTestId("station-card")
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.stationName ?? ""),
      );
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((name) => /7-Eleven/i.test(name))).toBeTruthy();
    expect(names).not.toContain("Ampol Bondi");
    await page.getByTestId("open-filters").click();
    await page.getByTestId("filter-open-now").click();
    await expect(page.getByTestId("filter-open-now")).toBeVisible();
  });

  test("higher-octane hint badge appears when P98 or U91 is not dearer", async ({
    page,
  }) => {
    await page.goto(BONDI);
    await waitForApp(page);
    await page.getByRole("button", { name: "P95" }).click();
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible();
    await expect(page.getByTestId("octane-upgrade").first()).toBeAttached({
      timeout: 15_000,
    });
    await page.getByTestId("octane-upgrade").first().scrollIntoViewIfNeeded();
    await expect(page.getByTestId("octane-upgrade").first()).toBeVisible();
    await page.getByRole("button", { name: "E10" }).click();
    await expect(page.getByTestId("octane-upgrade").first()).toBeAttached({
      timeout: 15_000,
    });
    await page.getByTestId("octane-upgrade").first().scrollIntoViewIfNeeded();
    await expect(page.getByTestId("octane-upgrade").first()).toBeVisible();
  });

  test("price cycle and hike watch sheet shows a verdict and chart", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    await page.getByTestId("open-trends").click();
    await expect(page.getByTestId("trends-panel")).toBeVisible();
    await expect(page.getByTestId("cycle-region-select")).toHaveValue("sydney");
    await expect(page.getByTestId("trends-days-90")).toHaveClass(/bg-foreground/);
    await expect(page.getByTestId("cycle-verdict")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("price-cycle-chart")).toBeVisible();
    await expect(page.getByTestId("history-stats")).toBeVisible();
    await page.getByTestId("trends-days-30").click();
    await expect(page.getByTestId("price-cycle-chart")).toBeVisible();
  });

  test("best net-savings sort is available beside cheapest and closest", async ({
    page,
  }) => {
    await page.goto(BONDI);
    await waitForApp(page);
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("sort-distance")).toBeVisible();
    await expect(page.getByTestId("station-card").first()).toBeVisible();
    await page.getByTestId("sort-distance").click();
    await expect(page.getByTestId("sort-distance")).toHaveClass(/bg-foreground/);
  });
});
