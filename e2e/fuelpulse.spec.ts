import { expect, test } from "@playwright/test";

async function waitForApp(
  page: import("@playwright/test").Page,
  options?: { map?: boolean },
) {
  await expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/Cheapest nearby|Loading prices|No stations/i).first()).toBeVisible({
    timeout: 30_000,
  });
  if (options?.map !== false) {
    await expect(page.locator(".maplibregl-canvas")).toBeVisible({ timeout: 20_000 });
  }
}

test.describe("Fuel Pulse", () => {
  test("home map loads with search and fuel pills", async ({ page }) => {
    await page.goto("/");
    await waitForApp(page);
    await expect(page.getByRole("button", { name: "E10" })).toBeVisible();
    await expect(page.getByRole("button", { name: "List" })).toBeVisible();
  });

  test("suburb autocomplete finds Bondi", async ({ page }) => {
    await page.goto("/");
    await waitForApp(page);
    const input = page.getByPlaceholder("Suburb or postcode");
    await input.click();
    await input.fill("Bondi");
    await expect(input).toHaveValue("Bondi");
    await expect(page.getByRole("option", { name: /Bondi/i }).first()).toBeVisible();
    await page.getByRole("option", { name: /Bondi/i }).first().click();
    await expect(input).toHaveValue(/Bondi/i);
  });

  test("list and map toggle, fuel filter, and station directions", async ({
    page,
  }) => {
    await page.goto(
      "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026",
    );
    await waitForApp(page);
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByText(/Cheapest nearby/i).first()).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole("button", { name: "U91" }).click();
    await expect(page.getByText(/U91/).first()).toBeVisible();
    await page.getByRole("link", { name: /Details/i }).first().click();
    await expect(page.getByRole("link", { name: /Get Directions/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Get Directions/i })).toHaveAttribute(
      "href",
      /google\.com\/maps|maps\.apple\.com/,
    );
  });

  test("per-state snapshot API returns compact NSW payload and 304s", async ({
    request,
  }) => {
    const first = await request.get("/api/snapshot?state=NSW");
    expect(first.ok()).toBeTruthy();
    const etag = first.headers()["etag"];
    expect(etag).toBeTruthy();
    const body = await first.json();
    expect(body.state).toBe("NSW");
    expect(body.stationCount).toBeGreaterThan(0);
    expect(body.stations[0].prices).toBeTruthy();

    const second = await request.get("/api/snapshot?state=NSW", {
      headers: { "If-None-Match": etag ?? "" },
    });
    expect(second.status()).toBe(304);

    const manifest = await request.get("/api/snapshot/manifest");
    expect(manifest.ok()).toBeTruthy();
    const manifestBody = await manifest.json();
    expect(manifestBody.stationCount).toBeGreaterThan(0);
  });

  test("zooming out uses clustered map rendering", async ({ page }) => {
    await page.goto("/");
    await waitForApp(page);
    const canvas = page.locator(".maplibregl-canvas");
    await canvas.hover();
    await expect(page.locator(".fuel-price-pill").first()).toBeVisible({
      timeout: 20_000,
    });
    const zoomedInPills = await page.locator(".fuel-price-pill").count();
    expect(zoomedInPills).toBeGreaterThan(0);
    for (let i = 0; i < 6; i += 1) {
      await page.getByRole("button", { name: "Zoom out" }).click();
    }
    await expect
      .poll(async () => page.locator(".fuel-price-pill").count(), { timeout: 10_000 })
      .toBe(0);
    await expect(page.locator(".maplibregl-canvas")).toBeVisible();
    expect(zoomedInPills).toBeLessThan(80);
  });

  test("initial load and client filtering stay usable on Slow 3G", async ({
    page,
    context,
  }) => {
    const client = await context.newCDPSession(page);
    await client.send("Network.emulateNetworkConditions", {
      offline: false,
      downloadThroughput: (500 * 1024) / 8,
      uploadThroughput: (500 * 1024) / 8,
      latency: 400,
    });

    await page.goto("/");
    await waitForApp(page, { map: false });
    await page.getByRole("button", { name: "List" }).click();
    const started = Date.now();
    await page.getByRole("button", { name: "U91" }).click();
    await expect(page.getByText(/U91/).first()).toBeVisible();
    expect(Date.now() - started).toBeLessThan(1500);
  });
});
