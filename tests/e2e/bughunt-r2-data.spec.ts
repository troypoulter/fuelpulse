import { expect, test, type Page } from "@playwright/test";
import { pickSort, pickTrendsDays, waitForApp } from "./helpers";

const BONDI =
  "/search?lat=-33.8930404&lng=151.2765367&fuel=E10&q=Bondi%20NSW%202026";

const ARTIFACT_DIR = "/opt/cursor/artifacts/bughunt-r2-data";

async function waitForChrome(page: Page) {
  await expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("bottom-tab-bar")).toBeVisible({
    timeout: 30_000,
  });
}

async function saveThemes(
  page: Page,
  name: string,
  viewport: { width: number; height: number },
) {
  await page.setViewportSize(viewport);
  await page.emulateMedia({ colorScheme: "light" });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/${name}-light-${viewport.width}x${viewport.height}.png`,
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/${name}-dark-${viewport.width}x${viewport.height}.png`,
  });
}

test.describe("bug hunt r2 — data surfaces", () => {
  test.describe("mobile 390", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test("invalid area deep link reconciles URL and trends region picker", async ({
      page,
    }) => {
      await page.goto(`${BONDI}&tab=trends&area=notarealregion`);
      await waitForChrome(page);
      await expect(page.getByTestId("trends-panel")).toBeVisible();
      await expect(page.getByTestId("cycle-region-select")).not.toHaveValue(
        "notarealregion",
        { timeout: 20_000 },
      );
      await expect(page).not.toHaveURL(/area=notarealregion/, { timeout: 10_000 });
    });

    test("trends region change shows loading instead of stale chart", async ({
      page,
    }) => {
      await page.route("**/api/trends?*", async (route, request) => {
        const url = request.url();
        if (url.includes("regions=1")) {
          await route.continue();
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 900));
        await route.continue();
      });

      await page.goto(BONDI);
      await waitForApp(page);
      await page.getByTestId("open-trends").click();
      await expect(page.getByTestId("price-cycle-chart")).toBeVisible({
        timeout: 20_000,
      });

      const select = page.getByTestId("cycle-region-select");
      const current = await select.inputValue();
      const other = await select.locator("option").evaluateAll((nodes, cur) => {
        return nodes
          .map((n) => (n as HTMLOptionElement).value)
          .find((v) => v && v !== cur);
      }, current);
      expect(other).toBeTruthy();
      if (!other) return;

      await select.selectOption(other);
      await expect(page.getByTestId("cycle-loading")).toBeVisible();
      await expect(page.getByTestId("price-cycle-chart")).toBeHidden();
      await expect(page.getByTestId("price-cycle-chart")).toBeVisible({
        timeout: 20_000,
      });
    });

    test("list sort and trends range round-trip in the URL", async ({ page }) => {
      test.setTimeout(60_000);
      await page.goto(BONDI);
      await waitForApp(page);
      await pickSort(page, "distance");
      await expect(page).toHaveURL(/sort=distance/);
      await page.getByTestId("tab-list").click();
      await expect(page.getByTestId("list-tab-panel")).toBeVisible();

      await page.getByTestId("open-trends").click({ force: true });
      await pickTrendsDays(page, 30);
      await expect(page).toHaveURL(/range=30d/);

      const url = page.url();
      await page.goto(url);
      await waitForChrome(page);
      await expect(page.getByTestId("trends-panel")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId("trends-filter-range")).toContainText("30d", {
        timeout: 15_000,
      });
      await expect(page).toHaveURL(/sort=distance/);

      const listUrl = new URL(page.url());
      listUrl.searchParams.set("tab", "list");
      await page.goto(listUrl.toString());
      await waitForChrome(page);
      await expect(page.getByTestId("list-tab-panel")).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByTestId("sort-distance")).toHaveClass(/bg-foreground/);
    });
  });

  test("mobile screenshots — list, trends, analytics", async ({ page }) => {
    test.setTimeout(120_000);
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 360, height: 780 },
    ] as const) {
      await page.goto(BONDI);
      await waitForApp(page);
      await page.getByTestId("tab-list").click();
      await expect(page.getByTestId("station-card").first()).toBeVisible({
        timeout: 20_000,
      });
      await saveThemes(page, "station-list", viewport);

      await page.getByTestId("open-trends").click();
      await expect(page.getByTestId("price-cycle-chart")).toBeVisible({
        timeout: 20_000,
      });
      await saveThemes(page, "trends", viewport);

      await page.goto("/analytics");
      await expect(
        page.getByRole("heading", { name: /You see what I see/i }),
      ).toBeVisible();
      await saveThemes(page, "analytics", viewport);
    }
  });
});