import { expect, test } from "@playwright/test";
import {
  BONDI_SEARCH,
  waitForApp,
} from "./helpers";

test.describe("Fuel Pulse critical journeys", () => {
  test("map-first load shows pins, list toggle, and fuel type chips", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    await expect(page.getByRole("button", { name: "E10", exact: true })).toBeVisible();
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible();
    await expect(page.locator(".fuel-price-pill").first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(".fuel-price-pill .fuel-brand-logo img").first()).toHaveAttribute(
      "src",
      /\/brands\//,
    );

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
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.stationName ?? ""),
      );
    const e10Price = await page
      .getByTestId("station-card")
      .first()
      .getByTestId("station-card-price")
      .innerText();

    await page.getByRole("button", { name: "U91" }).click();
    await expect(page.getByRole("button", { name: "U91" })).toHaveClass(/bg-foreground/);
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

  test("suburb search, clear button, and major-city quick picks", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    const input = page.getByPlaceholder("Suburb or postcode");

    await expect(page.getByTestId("suburb-search-clear")).toBeVisible();
    await page.getByTestId("suburb-search-clear").click();
    await expect(input).toHaveValue("");
    await expect(page.getByTestId("major-city-picks")).toBeVisible();
    await expect(page.getByRole("option", { name: /Sydney NSW/i })).toBeVisible();
    await expect(page.getByRole("option", { name: /Perth WA/i })).toBeVisible();
    await page.getByRole("option", { name: /Melbourne VIC/i }).click();
    await expect(input).toHaveValue(/Melbourne/i);
    await expect(input).not.toBeFocused();

    await input.click();
    await input.fill("Parramatta");
    await expect(page.getByRole("option", { name: /Parramatta/i }).first()).toBeVisible();
    await page.getByRole("option", { name: /Parramatta/i }).first().click();
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByRole("heading", { name: "Coles Express Parramatta" })).toBeVisible();
  });

  test("filter drawer applies True Price discounts and brand filters", async ({
    page,
  }) => {
    await page.goto(BONDI_SEARCH);
    await waitForApp(page);
    const before = await page.getByTestId("cheapest-nearby").locator("p.text-sm").innerText();

    await page.getByTestId("open-filters").click();
    await expect(page.getByTestId("discount-panel")).toBeVisible();
    await page.getByTestId("discount-enabled").check();
    await page.getByTestId("discount-preset-woolworths").click();
    await page.getByTestId("discount-preset-motoring").click();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByTestId("true-price-indicator")).toBeVisible();
    await expect
      .poll(async () => page.getByTestId("cheapest-nearby").locator("p.text-sm").innerText())
      .not.toBe(before);

    await page.getByRole("button", { name: "List" }).click();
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
    expect(names.every((name) => /7-Eleven/i.test(name))).toBeTruthy();
  });

  test("trends tab is full-bleed with verdict, chart, and history stats", async ({
    page,
  }) => {
    await page.goto(BONDI_SEARCH);
    await waitForApp(page);
    await page.getByTestId("open-trends").click();
    await expect(page.getByTestId("trends-panel")).toBeVisible();
    await expect(page.getByTestId("cycle-region-select")).toHaveValue("sydney");
    await expect(page.getByTestId("trends-days-90")).toHaveClass(/bg-foreground/);
    await expect(page.getByTestId("cycle-verdict")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("price-cycle-chart")).toBeVisible();
    await expect(page.getByTestId("history-stats")).toBeVisible();

    const layout = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight,
    }));
    expect(layout.scrollHeight).toBeLessThanOrEqual(layout.viewportHeight + 2);
  });

  test("saved stations persist after favouriting from the station sheet", async ({
    page,
  }) => {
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

  test("station sheet on mobile shows price tiles, freshness, chart, and station details", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BONDI_SEARCH);
    await waitForApp(page);
    await page.getByTestId("cheapest-nearby").click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId("station-fuel-prices")).toBeVisible();
    await expect(
      sheet.getByTestId("station-fuel-prices").getByTestId("fuel-freshness").first(),
    ).toBeVisible();
    await expect(sheet.getByTestId("price-cycle-chart")).toBeVisible({
      timeout: 15_000,
    });
    await expect(sheet.getByTestId("station-history-stats")).toBeVisible({
      timeout: 15_000,
    });
    await expect(sheet.getByTestId("station-history-stats")).toContainText(/Avg|Average/);
    const details = sheet.getByRole("link", { name: "Station details" });
    await expect(details).toHaveAttribute("href", /\/stations\/\d+/);
  });

  test("station sheet on desktop shows price tiles and price cycle chart", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(BONDI_SEARCH);
    await waitForApp(page);
    await page.getByTestId("cheapest-nearby").click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId("station-fuel-prices")).toBeVisible();
    await expect(sheet.getByTestId("price-cycle-chart")).toBeVisible({
      timeout: 15_000,
    });
    await expect(sheet.getByRole("link", { name: "Station details" })).toBeVisible();
  });

  test("WA stations show tomorrow price pill on list and station sheet", async ({
    page,
  }) => {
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
    await expect(sheet.getByTestId("tomorrow-price")).toContainText(
      "From 6am tomorrow",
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

    const second = await request.get("/api/snapshot?state=NSW", {
      headers: { "If-None-Match": etag ?? "" },
    });
    expect(second.status()).toBe(304);
  });
});