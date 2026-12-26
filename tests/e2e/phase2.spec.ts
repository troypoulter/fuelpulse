import { expect, test, type Page } from "@playwright/test";

async function waitForApp(page: Page) {
  await expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByText(/Cheapest nearby|Loading prices|No stations/i).first(),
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
    await page.getByTestId("open-discounts").click();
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
    await page.getByTestId("cheapest-nearby").click();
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
    await expect(page.getByTestId("octane-upgrade").first()).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "E10" }).click();
    await expect(page.getByTestId("octane-upgrade").first()).toBeVisible({
      timeout: 15_000,
    });
  });

  test("price cycle and hike watch sheet shows a verdict and chart", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    await page.getByTestId("open-trends").click();
    await expect(page.getByTestId("trends-panel")).toBeVisible();
    await expect(page.getByTestId("cycle-verdict")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("price-cycle-chart")).toBeVisible();
    await expect(page.getByTestId("hike-watch")).toBeVisible();
    await page.getByTestId("trends-days-90").click();
    await expect(page.getByTestId("price-cycle-chart")).toBeVisible();
  });

  test("spotlight shows cheapest in state and cheapest 7-Eleven", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    await page.getByTestId("open-spotlight").click();
    await expect(page.getByTestId("spotlight-panel")).toBeVisible();
    await expect(page.getByTestId("spotlight-station").first()).toBeVisible();
    await expect(page.getByTestId("spotlight-seven-eleven")).toBeVisible();
    await expect(page.getByTestId("spotlight-suburb").first()).toBeVisible();
    await expect(page.getByText("Metro Newtown")).toBeVisible();
    await expect(page.getByText("7-Eleven Paddington")).toBeVisible();
  });

  test("watchlist alert threshold persists on a favourite station", async ({
    page,
  }) => {
    await page.goto(BONDI);
    await waitForApp(page);
    await page.getByTestId("cheapest-nearby").click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible();
    await sheet.getByTestId("watch-target").fill("175.0");
    await sheet.getByTestId("watch-target").blur();
    await page.reload();
    await waitForApp(page);
    await page.getByRole("button", { name: "Favourites" }).click();
    await expect(page.getByTestId("hike-watch-toggle")).toBeVisible();
    await page.getByTestId("station-card").first().click();
    await expect(page.getByTestId("watch-target")).toHaveValue("175");
  });

  test("best net-savings sort is available beside cheapest and closest", async ({
    page,
  }) => {
    await page.goto(BONDI);
    await waitForApp(page);
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("sort-best")).toBeVisible();
    await expect(page.getByTestId("station-card").first()).toBeVisible();
    const cheapestOrder = await page
      .getByTestId("station-card")
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.stationName ?? ""),
      );
    await page.getByTestId("sort-best").click();
    await expect(page.getByTestId("sort-best")).toHaveClass(/bg-foreground/);
    await expect(page.getByTestId("station-card").first()).toBeVisible();
    const bestOrder = await page
      .getByTestId("station-card")
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.stationName ?? ""),
      );
    expect(bestOrder.length).toBe(cheapestOrder.length);
    await page.getByTestId("sort-distance").click();
    await expect(page.getByTestId("sort-distance")).toHaveClass(/bg-foreground/);
  });
});
