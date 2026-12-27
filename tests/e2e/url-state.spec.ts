import { expect, test } from "@playwright/test";
import { pickFuelType } from "./helpers";

async function waitForMap(page: import("@playwright/test").Page) {
  await expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator(".maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("Shareable URL state", () => {
  test("fuel and tab changes update the URL; reload restores state", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForMap(page);

    await pickFuelType(page, "P98");
    await expect(page).toHaveURL(/fuel=P98/, { timeout: 5_000 });

    await page.getByTestId("tab-list").click();
    await expect(page).toHaveURL(/tab=list/);
    await expect(page.getByTestId("list-tab-panel")).toBeVisible();

    const url = page.url();
    await page.goto(url);
    await expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("list-tab-panel")).toBeVisible();
    await expect(page.getByTestId("filter-pill-fuel")).toContainText("P98");
  });

  test("closing the station sheet keeps lat, lng, and fuel in the URL", async ({
    page,
  }) => {
    await page.goto(
      "/search?lat=-33.8915&lng=151.2767&fuel=P95&q=Bondi",
    );
    await waitForMap(page);
    await page.getByTestId("cheapest-nearby").click();
    await expect(page).toHaveURL(/station=\d+/, { timeout: 5_000 });
    await expect(page).toHaveURL(/lat=-33\.8915/);
    await page.getByLabel("Close").click();
    await expect(page.getByTestId("station-sheet")).toBeHidden({ timeout: 10_000 });
    await expect(page).not.toHaveURL(/station=/);
    await expect(page).toHaveURL(/[?&]lat=-/);
    await expect(page).toHaveURL(/[?&]lng=151\./);
    await expect(page).toHaveURL(/fuel=P95/);
  });

  test("shared station param opens the station sheet after load", async ({
    page,
  }) => {
    await page.goto(
      "/search?lat=-33.8930404&lng=151.2765367&fuel=E10&q=Bondi%20NSW%202026",
    );
    await waitForMap(page);
    await page.getByTestId("cheapest-nearby").click();
    await expect(page.getByTestId("station-sheet")).toBeVisible();
    await expect(page).toHaveURL(/station=\d+/);

    const shared = page.url();
    await page.goto(shared);
    await waitForMap(page);
    await expect(page.getByTestId("station-sheet")).toBeVisible({
      timeout: 20_000,
    });
  });
});