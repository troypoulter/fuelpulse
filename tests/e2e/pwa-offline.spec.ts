import { expect, test, type Page } from "@playwright/test";
import { BONDI_SEARCH } from "./helpers";

function isNavigationAborted(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("ERR_ABORTED");
}

function resolveAppUrl(page: Page, url: string) {
  const base = page.url().startsWith("http") ? page.url() : "http://localhost:3000/";
  return new URL(url, base);
}

async function waitForBondiSearchReady(page: Page) {
  await expect(page.getByTestId("cheapest-nearby")).toBeVisible({
    timeout: 15_000,
  });
}

/** sw-register reloads on first control unless the user already interacted with the page. */
async function ensureControllingServiceWorker(page: Page) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
    timeout: 15_000,
  });
  await page.mouse.click(12, 12);
  await page.waitForFunction(
    () => Boolean(navigator.serviceWorker?.controller),
    undefined,
    { timeout: 15_000 },
  );
  await page.waitForLoadState("load");
}

async function gotoAppShell(page: Page, url: string) {
  const target = resolveAppUrl(page, url);
  try {
    await page.goto(url, { waitUntil: "commit" });
  } catch (error) {
    if (!isNavigationAborted(error)) throw error;
  }
  await page.waitForURL(
    (href) =>
      href.pathname === target.pathname && href.search === target.search,
    { timeout: 10_000 },
  );
  await waitForBondiSearchReady(page);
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
    test.setTimeout(60_000);
    await ensureControllingServiceWorker(page);
    await gotoAppShell(page, BONDI_SEARCH);
    await page.getByTestId("cheapest-nearby").click({ noWaitAfter: true });
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible({ timeout: 15_000 });
    const stationName = (await sheet.locator("h2, h3").first().textContent()) ?? "";
    expect(stationName.length).toBeGreaterThan(2);

    const href = await page.evaluate(() => {
      const id = new URLSearchParams(location.search).get("station");
      return id ? `/stations/${id}` : null;
    });
    expect(href).toMatch(/^\/stations\/\d+/);
    const stationPath = resolveAppUrl(page, href!).pathname;

    await page.goto(href!, { waitUntil: "commit" });
    await page.waitForURL((u) => u.pathname === stationPath, { timeout: 20_000 });
    await expect(sheet).toBeVisible({ timeout: 15_000 });

    await context.setOffline(true);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "onLine", {
        configurable: true,
        get: () => false,
      });
    });
    try {
      await page.goto(href!, { waitUntil: "commit", timeout: 15_000 });
    } catch (error) {
      if (!isNavigationAborted(error)) throw error;
    }
    await page.waitForURL((u) => u.pathname === stationPath, { timeout: 10_000 });
    const offlineSheet = page.getByTestId("station-sheet");
    await expect(page.getByTestId("offline-banner")).toBeVisible({
      timeout: 10_000,
    });
    await expect(offlineSheet).toBeVisible({ timeout: 10_000 });
    await expect(offlineSheet).toContainText(stationName.trim(), { timeout: 10_000 });
  });

  test("unknown path offline shows unavailable page, not the map at the wrong URL", async ({
    page,
    context,
  }) => {
    await ensureControllingServiceWorker(page);
    await context.setOffline(true);
    const response = await page.goto("/settings", {
      waitUntil: "domcontentloaded",
    });
    expect(response?.status()).toBe(503);
    await expect(page.getByText(/not available offline/i)).toBeVisible();
    await expect(page.getByPlaceholder("Suburb or postcode")).toHaveCount(0);
  });
});