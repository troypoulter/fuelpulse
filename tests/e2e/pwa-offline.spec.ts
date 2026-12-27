import { expect, test } from "@playwright/test";
import { BONDI_SEARCH, waitForApp } from "./helpers";

async function waitForServiceWorkerControl(page: import("@playwright/test").Page) {
  await page.waitForFunction(
  // IndexedDB tile/snapshot work on another PR; we only need an active, controlling SW.
    () => Boolean(navigator.serviceWorker?.controller),
    undefined,
    { timeout: 20_000 },
  );
}

test.describe("PWA offline shell", () => {
  test.use({
    serviceWorkers: "allow",
    viewport: { width: 390, height: 844 },
  });

  test("station deep link offline uses shell and snapshot, not a blank home map", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await page.goto("/");
    await waitForServiceWorkerControl(page);
    await page.goto(BONDI_SEARCH, { waitUntil: "commit" }).catch((error) => {
      if (!String(error).includes("ERR_ABORTED")) throw error;
    });
    await expect(page).toHaveURL(/Bondi|fuelType=E10|lat=-33/, { timeout: 15_000 });
    await waitForApp(page);
    await page.getByTestId("cheapest-nearby").click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible({ timeout: 20_000 });
    const stationName = (await sheet.locator("h2, h3").first().textContent()) ?? "";
    expect(stationName.length).toBeGreaterThan(2);

    const href = await page.evaluate(() => {
      const id = new URLSearchParams(location.search).get("station");
      return id ? `/stations/${id}` : null;
    });
    expect(href).toMatch(/^\/stations\/\d+/);
    await page.goto(href!);
    await expect(sheet).toBeVisible({ timeout: 20_000 });

    await context.setOffline(true);
    await page.goto(href!, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("offline-banner")).toBeVisible({
      timeout: 15_000,
    });
    await expect(sheet).toBeVisible({ timeout: 20_000 });
    await expect(sheet).toContainText(stationName.trim(), { timeout: 15_000 });
  });

  test("unknown path offline shows unavailable page, not the map at the wrong URL", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    await waitForServiceWorkerControl(page);
    await context.setOffline(true);
    const response = await page.goto("/settings", {
      waitUntil: "domcontentloaded",
    });
    expect(response?.status()).toBe(503);
    await expect(page.getByText(/not available offline/i)).toBeVisible();
    await expect(page.getByPlaceholder("Suburb or postcode")).toHaveCount(0);
  });
});