import { expect, test } from "@playwright/test";
import {
  BONDI_SEARCH,
  assertRowFitsWithoutScroll,
  expectFilterPillClosed,
  expectFilterPillOpen,
  openFilterPill,
  waitForApp,
  waitForMapFilters,
  pickFuelType,
} from "./helpers";

test.describe("FuelPulse critical journeys", () => {
  test("map-first load shows pins, list toggle, and fuel filter pill", async ({ page }) => {
    await page.goto("/");
    await waitForApp(page);
    await expect(page.getByTestId("filter-pill-fuel")).toContainText("U91");
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible();
    await expect(page.locator(".fuel-price-pill").first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(".fuel-price-pill .fuel-brand-logo img").first()).toHaveAttribute(
      "src",
      /\/brands\//,
    );

    const zoomedOutDots = await page.evaluate(async () => {
      const host = document.querySelector('[data-testid="station-map"]') as
        | (HTMLElement & {
            __fuelMap?: {
              getLayer: (id: string) => unknown;
              jumpTo: (camera: { center: [number, number]; zoom: number }) => void;
              once: (event: string, handler: () => void) => void;
              queryRenderedFeatures: (options: { layers: string[] }) => unknown[];
            };
          })
        | null;
      const map = host?.__fuelMap;
      if (!map?.getLayer("unclustered")) {
        return { hasLayer: false, count: 0 };
      }
      map.jumpTo({ center: [151.0993, -33.7047], zoom: 9 });
      await Promise.race([
        new Promise<void>((resolve) => map.once("idle", resolve)),
        new Promise<void>((resolve) => setTimeout(resolve, 8_000)),
      ]);
      return {
        hasLayer: Boolean(map.getLayer("unclustered")),
        count: map.queryRenderedFeatures({ layers: ["unclustered"] }).length,
      };
    });
    expect(zoomedOutDots.hasLayer).toBe(true);
    expect(zoomedOutDots.count).toBeGreaterThan(0);

    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByTestId("station-card").first().locator("[data-brand-logo] img"),
    ).toHaveAttribute("src", /\/brands\//);
  });

  test("fuel type switch re-ranks the station list", async ({ page }) => {
    await page.goto(BONDI_SEARCH);
    await waitForApp(page);
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible();
    const e10Order = await page
      .getByTestId("station-card")
      .evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.stationName ?? ""));
    const e10Price = await page
      .getByTestId("station-card")
      .first()
      .getByTestId("station-card-price")
      .innerText();

    await page.getByTestId("filter-pill-fuel").click();
    await page.getByTestId("filter-fuel-U91").click();
    await expect(page.getByTestId("filter-pill-fuel")).toContainText("U91");
    await expect
      .poll(async () => {
        const u91Price = await page
          .getByTestId("station-card")
          .first()
          .getByTestId("station-card-price")
          .innerText();
        const u91Order = await page
          .getByTestId("station-card")
          .evaluateAll((nodes) =>
            nodes.map((node) => (node as HTMLElement).dataset.stationName ?? ""),
          );
        return u91Price !== e10Price || u91Order.join("|") !== e10Order.join("|");
      })
      .toBeTruthy();
  });

  test("suburb search, clear button, and major-city quick picks", async ({ page }) => {
    await page.goto("/");
    await waitForApp(page);
    const input = page.getByPlaceholder("Suburb or postcode");

    await expect(page.getByTestId("suburb-search-clear")).toBeVisible();
    await expect(input).toHaveCSS("border-top-width", "0px");
    await page.getByTestId("suburb-search-clear").click();
    await expect(input).toHaveValue("");
    await expect(page.getByTestId("major-city-picks")).toBeVisible();
    await expect(page.getByRole("option", { name: /Sydney NSW/i })).toBeVisible();
    await expect(page.getByRole("option", { name: /Perth WA/i })).toBeVisible();
    await page.getByRole("option", { name: /Melbourne VIC/i }).click();
    await expect(page.getByTestId("coverage-note")).toHaveCount(0);
    await expect(input).toHaveValue(/Melbourne/i);
    await expect(input).not.toBeFocused();

    await input.click();
    await input.fill("Parramatta");
    await expect(page.getByRole("option", { name: /Parramatta/i }).first()).toBeVisible();
    await page
      .getByRole("option", { name: /Parramatta/i })
      .first()
      .click();
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByRole("heading", { name: "Coles Express Parramatta" })).toBeVisible();
  });

  test("filter pills apply rewards discounts and brand filters", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(BONDI_SEARCH, { waitUntil: "domcontentloaded" });
    await waitForMapFilters(page);
    await expect(page.getByTestId("coverage-note")).toHaveCount(0);
    await assertRowFitsWithoutScroll(page.getByTestId("map-filter-row"));
    await openFilterPill(page, "filter-pill-rewards");
    await page.getByTestId("discount-preset-woolworths").click();
    await expect(page.getByTestId("filter-pill-rewards-value")).toHaveText("On");
    await page.getByTestId("filter-pill-rewards").press("Escape");
    await expectFilterPillClosed(page, "filter-pill-rewards");

    await page.getByTestId("filter-pill-brand").click();
    await expectFilterPillOpen(page, "filter-pill-brand");
    await expect(page.getByRole("listbox")).toBeVisible();
    await page.getByTestId("filter-brand-seven-eleven").click();
    await expectFilterPillClosed(page, "filter-pill-brand");
    await expect(page.getByTestId("filter-pill-brand-value")).toContainText("7-Eleven");
  });

  test("trends tab is full-bleed with verdict, chart, and history stats", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BONDI_SEARCH);
    await waitForApp(page);
    await page.getByTestId("open-trends").click();
    await expect(page.getByTestId("trends-panel")).toBeVisible();
    await assertRowFitsWithoutScroll(page.getByTestId("trends-filter-row"));
    await expect(page.getByTestId("cycle-region-select")).toHaveValue("sydney");
    await expect(page.getByTestId("trends-filter-range")).toContainText("90d");
    await expect(page.getByTestId("cycle-verdict")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("price-cycle-chart")).toBeVisible();
    await expect(page.getByTestId("history-stats")).toBeVisible();

    const layout = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight,
    }));
    expect(layout.scrollHeight).toBeLessThanOrEqual(layout.viewportHeight + 2);
  });

  test("saved stations persist after favouriting from the station sheet", async ({ page }) => {
    await page.goto(BONDI_SEARCH);
    await waitForApp(page);
    await page.getByTestId("cheapest-nearby").click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible();
    const stationName = await sheet.locator("h2").innerText();
    await sheet.getByRole("button", { name: "Toggle favourite" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("station-sheet")).toBeHidden({ timeout: 10_000 });
    await expect(page).not.toHaveURL(/station=/, { timeout: 5_000 });
    await page.reload();
    await waitForApp(page);
    await page.getByRole("button", { name: "Saved" }).click();
    await expect(page.getByText(stationName).first()).toBeVisible({
      timeout: 20_000,
    });
  });

  test("station sheet on mobile shows local comparison, fuel tiles, and details link", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BONDI_SEARCH);
    await waitForApp(page);
    await page.getByTestId("cheapest-nearby").click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId("station-local-comparison")).toBeVisible();
    await expect(sheet.getByTestId("station-fuel-prices")).toBeVisible();
    await expect(
      sheet.getByTestId("station-fuel-prices").getByTestId("fuel-freshness").first(),
    ).toBeVisible();
    await expect(sheet.getByTestId("station-hours-schedule")).not.toBeVisible();
    await expect(sheet.getByTestId("station-open-trends")).toBeVisible();
    const details = sheet.getByRole("link", { name: "Station details" });
    await expect(details).toHaveAttribute("href", /\/stations\/\d+/);
  });

  test("station sheet on desktop shows local comparison and fuel tiles", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(BONDI_SEARCH);
    await waitForApp(page);
    await page.getByTestId("cheapest-nearby").click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId("station-local-comparison")).toBeVisible();
    await expect(sheet.getByTestId("station-fuel-prices")).toBeVisible();
    await expect(sheet.getByRole("link", { name: "Station details" })).toBeVisible();
  });

  test("WA stations show tomorrow price pill on list and station sheet", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const perth =
      "/search?lat=-31.9523&long=115.8613&fuelType=U91&radius=8&tankSize=50&sortBy=price&location=Perth%20WA%206000";
    await page.goto(perth);
    await waitForApp(page);
    await page.getByRole("button", { name: "List" }).click();
    const card = page.getByTestId("station-card").first();
    await expect(card).toBeVisible();
    await expect(card.getByTestId("tomorrow-price")).toBeVisible();
    await card.click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet.getByTestId("tomorrow-price")).toContainText("From 6am tomorrow");
  });

  test("per-state snapshot API returns compact NSW payload and 304s", async ({ request }) => {
    const first = await request.get("/api/snapshot?state=NSW");
    expect(first.ok()).toBeTruthy();
    const etag = first.headers()["etag"];
    expect(etag).toBeTruthy();
    const body = await first.json();
    expect(body.state).toBe("NSW");
    expect(body.stationCount).toBeGreaterThan(0);

    const second = await request.get("/api/snapshot?state=NSW", {
      headers: { "If-None-Match": etag ?? "" },
    });
    expect(second.status()).toBe(304);
  });

  test("fuel and tab URL changes survive reload", async ({ page }) => {
    await page.goto("/");
    await waitForApp(page);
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

  test("closing station sheet keeps search coordinates and fuel in the URL", async ({ page }) => {
    await page.goto("/search?lat=-33.8915&lng=151.2767&fuel=P95&q=Bondi");
    await waitForApp(page);
    await page.getByTestId("cheapest-nearby").click();
    await expect(page).toHaveURL(/station=\d+/, { timeout: 5_000 });
    await page.getByLabel("Close").click();
    await expect(page.getByTestId("station-sheet")).toBeHidden({ timeout: 10_000 });
    await expect(page).not.toHaveURL(/station=/);
    await expect(page).toHaveURL(/fuel=P95/);
    await expect(page).toHaveURL(/[?&]lat=-/);
  });

  test("platform 404 pages avoid the map shell", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/does-not-exist");
    await expect(page.getByTestId("app-not-found")).toBeVisible();
    await expect(page.locator(".fixed.inset-0")).toHaveCount(0);
    await page.goto("/stations/abc");
    await expect(page.getByTestId("station-not-found")).toBeVisible();
    await expect(page.getByPlaceholder("Suburb or postcode")).toHaveCount(0);
  });

  test("bare /search redirects home after hydration", async ({ page }) => {
    await page.goto("/search");
    await expect.poll(() => new URL(page.url()).pathname).toBe("/");
    await waitForApp(page);
  });

  test("browser back from cold station URL returns to search without sheet", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(
      "/stations/1?lat=-33.8915&lng=151.2767&q=Campbell%20Parade%2C%20Bondi%20Beach%20NSW%202026&fuel=E10",
    );
    await expect(page.getByTestId("station-sheet")).toBeVisible({
      timeout: 45_000,
    });
    await page.waitForFunction(() => window.history.length >= 2);
    await page.goBack();
    await expect(page).toHaveURL(/\/search/, { timeout: 15_000 });
    await expect(page.getByTestId("app-sheet")).toBeHidden();
    await waitForApp(page);
  });
});
