import { expect, test } from "@playwright/test";
import { waitForApp } from "./helpers";

const PERTH_SEARCH =
  "/search?lat=-31.9523&long=115.8613&fuelType=U91&radius=8&tankSize=50&sortBy=price&location=Perth%20WA%206000";

test.describe("Wave 9B WA tomorrow prices, snapshots, and station mini-map", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("NSW cold load does not eagerly fetch WA or TAS snapshots", async ({
    page,
  }) => {
    const snapshotStates: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/api/snapshot") {
        snapshotStates.push(url.searchParams.get("state") ?? "");
      }
    });

    await page.goto("/");
    await waitForApp(page);
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible({
      timeout: 20_000,
    });
    await expect
      .poll(() => snapshotStates.includes("NSW"), { timeout: 15_000 })
      .toBeTruthy();
    expect(snapshotStates).not.toContain("WA");
    expect(snapshotStates).not.toContain("TAS");
  });

  test("WA list cards, cheapest bar, and station page show tomorrow prices", async ({
    page,
  }) => {
    await page.goto(PERTH_SEARCH);
    await waitForApp(page);
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("cheapest-tomorrow-price")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("cheapest-tomorrow-price")).toContainText(
      /Tomorrow \d+\.\dc \([+-]\d+\.\dc\)/,
    );

    await page.getByRole("button", { name: "List" }).click();
    const card = page.getByTestId("station-card").first();
    await expect(card).toBeVisible();
    await expect(card.getByTestId("tomorrow-price")).toBeVisible();
    await expect(card.getByTestId("station-address")).toContainText("Perth");

    await card.click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet.getByTestId("tomorrow-price")).toBeVisible();
    await expect(sheet.getByTestId("tomorrow-price")).toContainText(
      "From 6am tomorrow",
    );

    const href = await sheet
      .getByRole("link", { name: "Station details" })
      .getAttribute("href");
    expect(href).toMatch(/\/stations\/\d+/);
    await page.goto(href!);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("tomorrow-price").first()).toBeVisible();
    await expect(page.getByTestId("tomorrow-price").first()).toContainText(
      "From 6am tomorrow",
    );
  });

  test("station page mini-map re-renders after a theme toggle", async ({
    page,
  }) => {
    await page.goto(
      "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026",
    );
    await waitForApp(page);
    await page.getByTestId("cheapest-nearby").click();
    const href = await page
      .getByRole("link", { name: "Station details" })
      .getAttribute("href");
    expect(href).toMatch(/\/stations\/\d+/);
    await page.goto(href!);
    await expect(page.getByTestId("station-location-map")).toBeVisible();
    await expect(
      page.getByTestId("station-location-map").locator(".maplibregl-canvas"),
    ).toBeVisible({ timeout: 20_000 });

    const readMiniMap = async () =>
      page.evaluate(() => {
        const host = document.querySelector(
          '[data-testid="station-location-map"] [data-testid="station-map"]',
        ) as
          | (HTMLElement & {
              __fuelMap?: {
                getSource: (id: string) => unknown;
                getLayer: (id: string) => unknown;
              };
            })
          | null;
        const map = host?.__fuelMap;
        const canvas = host?.querySelector("canvas");
        return {
          hasMap: Boolean(map),
          hasStations: Boolean(map?.getSource("stations")),
          hasLayer: Boolean(map?.getLayer("unclustered")),
          canvasWidth: canvas?.width ?? 0,
          canvasHeight: canvas?.height ?? 0,
        };
      });

    await expect.poll(async () => (await readMiniMap()).hasStations).toBe(true);

    const themeButton = page.getByRole("button", { name: "Toggle colour theme" });
    await themeButton.click();
    await expect
      .poll(async () => {
        const state = await readMiniMap();
        return state.hasStations && state.hasLayer && state.canvasWidth > 0;
      })
      .toBe(true);

    await themeButton.click();
    await expect
      .poll(async () => {
        const state = await readMiniMap();
        return state.hasStations && state.hasLayer && state.canvasHeight > 0;
      })
      .toBe(true);
  });
});
