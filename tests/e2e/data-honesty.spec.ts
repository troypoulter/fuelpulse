import { expect, test } from "@playwright/test";
import { waitForApp } from "./helpers";
import {
  FRESH_STATION_NAME,
  MIXED_STATION_NAME,
  STALE_STATION_NAME,
  installHonestyFixtures,
} from "./honesty-fixtures";

const BONDI =
  "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026";

const PETROL_CYCLE_COPY =
  /Fill now|Fill soon|Near low|near the 30-day low|wait if you can|Top up only|Good price/i;

test.describe("data honesty, freshness, and savings", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await installHonestyFixtures(page);
  });

  test("a rising rebound shows Rising / Fill soon and never Good price", async ({
    page,
  }) => {
    await page.goto(BONDI);
    await waitForApp(page);
    const verdict = page.getByTestId("cheapest-verdict");
    await expect(verdict).toBeVisible({ timeout: 15_000 });
    await expect(verdict).toHaveAttribute("data-verdict", "rising");
    await expect(verdict).toHaveText("Rising");
    await expect(page.getByTestId("open-cycle-bar")).toContainText("Fill soon");
    await expect(page.getByText("Good price")).toHaveCount(0);

    await page.getByTestId("open-trends").click();
    await expect(page.getByTestId("trends-panel")).toBeVisible();
    await expect(page.getByTestId("cycle-verdict")).toContainText(/Fill soon|Rising/);
    await expect(page.getByTestId("trends-panel")).not.toContainText("Good price");
    await expect(page.getByTestId("price-cycle-chart")).toBeVisible();
  });

  test("switching to diesel or LPG never renders petrol price-cycle copy", async ({
    page,
  }) => {
    await page.goto(BONDI);
    await waitForApp(page);
    await expect(page.getByTestId("cheapest-verdict")).toHaveText("Rising", {
      timeout: 15_000,
    });

    await page.getByRole("button", { name: "DL", exact: true }).click();
    await expect(page.getByTestId("cheapest-fuel-type")).toContainText("DL");
    await expect(page.getByTestId("cheapest-verdict")).toBeVisible({
      timeout: 15_000,
    });
    await expect
      .poll(async () => page.getByTestId("cheapest-verdict").innerText())
      .toMatch(/Steady|Below average|Elevated/);
    await expect(page.locator("body")).not.toContainText(PETROL_CYCLE_COPY);

    await page.getByTestId("open-trends").click();
    await expect(page.getByTestId("trends-panel")).toBeVisible();
    await expect(page.getByTestId("price-cycle-chart")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("trends-panel")).toContainText(/Diesel/);
    await expect(page.getByTestId("trends-panel")).not.toContainText(
      PETROL_CYCLE_COPY,
    );
    await page.getByRole("button", { name: "Close" }).first().click();

    await page.getByRole("button", { name: "LPG", exact: true }).click();
    await expect(page.getByTestId("cheapest-fuel-type")).toContainText("LPG");
    await expect
      .poll(async () => page.getByTestId("cheapest-verdict").innerText())
      .toMatch(/Steady|Below average|Elevated/);
    await expect(page.locator("body")).not.toContainText(PETROL_CYCLE_COPY);

    await page.getByTestId("open-trends").click();
    await expect(page.getByTestId("trends-panel")).toContainText(/LPG/);
    await expect(page.getByTestId("trends-panel")).not.toContainText(
      PETROL_CYCLE_COPY,
    );
  });

  test("mixed-age fuels show distinct freshness and cheapest prefers a fresh station", async ({
    page,
  }) => {
    await page.goto(BONDI);
    await waitForApp(page);
    await expect(page.getByTestId("cheapest-nearby")).toContainText(
      FRESH_STATION_NAME,
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("cheapest-nearby")).not.toContainText(
      STALE_STATION_NAME,
    );
    await expect(
      page.getByTestId("cheapest-nearby").getByTestId("fuel-freshness"),
    ).toHaveAttribute("data-freshness-tier", "fresh");

    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible();
    const names = await page
      .getByTestId("station-card")
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.stationName ?? ""),
      );
    expect(names).toContain(FRESH_STATION_NAME);
    expect(names).toContain(STALE_STATION_NAME);

    const staleCard = page.locator(
      `[data-testid="station-card"][data-station-name="${STALE_STATION_NAME}"]`,
    );
    await expect(staleCard).toHaveAttribute("data-freshness-tier", "stale");
    await expect(staleCard.getByTestId("fuel-freshness")).toHaveAttribute(
      "data-freshness-tier",
      "stale",
    );

    await page
      .locator(
        `[data-testid="station-card"][data-station-name="${MIXED_STATION_NAME}"]`,
      )
      .click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible();
    const tiers = await sheet
      .getByTestId("station-fuel-prices")
      .locator("[data-freshness-tier]")
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.freshnessTier ?? ""),
      );
    expect(tiers).toContain("fresh");
    expect(tiers.some((tier) => tier === "aging" || tier === "stale")).toBeTruthy();
    expect(new Set(tiers).size).toBeGreaterThan(1);
  });

  test("opening a station sheet renders 90d history with Low/Avg/High and the station price line", async ({
    page,
  }) => {
    await page.goto(BONDI);
    await waitForApp(page);
    await page.getByTestId("cheapest-nearby").click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId("station-price-history")).toBeVisible();
    await expect(sheet.getByTestId("station-history-days-90")).toHaveClass(
      /bg-foreground/,
    );
    await expect(sheet.getByTestId("price-cycle-chart")).toBeVisible({
      timeout: 15_000,
    });
    const stats = sheet.getByTestId("station-history-stats");
    await expect(stats).toBeVisible();
    await expect(stats).toContainText("Low");
    await expect(stats).toContainText("Average");
    await expect(stats).toContainText("High");
    await expect(sheet.getByTestId("price-verdict-detail")).toBeVisible();
    await expect(sheet.getByTestId("station-history-verdict")).toHaveCount(0);
    await expect(
      sheet.getByTestId("price-cycle-chart").locator("svg"),
    ).toBeVisible();
    await expect(sheet.getByTestId("price-cycle-chart")).toContainText(/Station/);

    await sheet.getByTestId("station-history-days-30").click();
    await expect(sheet.getByTestId("station-history-days-30")).toHaveClass(
      /bg-foreground/,
    );
    await expect(sheet.getByTestId("price-cycle-chart")).toBeVisible();
    await expect(stats).toContainText("Low");
  });
});
