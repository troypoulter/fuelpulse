import { expect, test } from "@playwright/test";
import { waitForApp } from "./helpers";

test.describe("platform routes and chrome", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("app and station 404s use scrollable status layout, not the map shell", async ({
    page,
  }) => {
    await page.goto("/does-not-exist");
    await expect(page.getByTestId("app-not-found")).toBeVisible();
    await expect(page.locator(".fixed.inset-0")).toHaveCount(0);

    await page.goto("/stations/abc");
    await expect(page.getByTestId("station-not-found")).toBeVisible();
    await expect(page.locator(".fixed.inset-0")).toHaveCount(0);
    await expect(page.getByPlaceholder("Suburb or postcode")).toHaveCount(0);
  });

  test("bare /search redirects to home after hydration", async ({ page }) => {
    await page.goto("/search");
    await expect
      .poll(() => new URL(page.url()).pathname)
      .toBe("/");
    await waitForApp(page);
  });

  test("analytics is noindex with a scrollable layout", async ({ page }) => {
    const res = await page.goto("/analytics");
    expect(res?.status()).toBe(200);
    await expect(page.locator(".fixed.inset-0")).toHaveCount(0);
    const robots = await page
      .locator('meta[name="robots"]')
      .getAttribute("content");
    expect(robots ?? "").toMatch(/noindex/i);
  });

  test("theme boot script runs before paint without hydration errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/");
    await waitForApp(page);
    const themeColor = await page
      .locator('meta[name="theme-color"]')
      .getAttribute("content");
    expect(themeColor === "#fafafa" || themeColor === "#0a0a0a").toBeTruthy();
    const htmlClass = await page.locator("html").evaluate((el) => el.className);
    expect(htmlClass === "" || htmlClass === "dark").toBeTruthy();
    expect(errors.filter((message) => /hydration/i.test(message))).toHaveLength(
      0,
    );
  });
});