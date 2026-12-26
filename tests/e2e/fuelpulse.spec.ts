import { expect, test, type Page } from "@playwright/test";

async function waitForApp(page: Page, options?: { map?: boolean }) {
  await expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByText(/Cheapest in view|Loading prices|No stations/i).first(),
  ).toBeVisible({ timeout: 30_000 });
  if (options?.map !== false) {
    await expect(page.locator(".maplibregl-canvas")).toBeVisible({
      timeout: 20_000,
    });
  }
}

async function cheapestName(page: Page) {
  return page.getByTestId("cheapest-nearby").locator("p.text-sm").innerText();
}

async function visiblePinNames(page: Page) {
  return page.locator(".fuel-price-pill").evaluateAll((nodes) =>
    nodes
      .map((node) => (node as HTMLElement).dataset.stationName ?? "")
      .filter(Boolean)
      .sort(),
  );
}

test.describe("Fuel Pulse critical journeys", () => {
  test("initial map-first load shows centred price pins, brand logos, and cheapest nearby", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    await expect(page.getByRole("button", { name: "E10", exact: true })).toBeVisible();
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible();
    await expect(page.locator(".fuel-price-pill").first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(".fuel-price-pill .fuel-brand-logo").first()).toBeVisible();
    await expect(page.locator(".fuel-price-pill .fuel-brand-logo img").first()).toHaveAttribute(
      "src",
      /\/brands\//,
    );
    await expect(page.locator(".fuel-price-pill .fuel-price-pill-price").first()).toBeVisible();
    await expect(page.getByTestId("cheapest-nearby").locator("[data-brand-logo] img")).toHaveAttribute(
      "src",
      /\/brands\//,
    );
  });

  test("panning and zooming updates map pins and the bottom-sheet list for the new viewport", async ({
    page,
  }) => {
    await page.goto(
      "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026",
    );
    await waitForApp(page);
    await expect(page.locator(".fuel-price-pill").first()).toBeVisible({
      timeout: 20_000,
    });
    const beforePins = await visiblePinNames(page);
    const beforeCheapest = await cheapestName(page);
    expect(beforePins.length).toBeGreaterThan(0);

    const canvas = page.locator(".maplibregl-canvas");
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    if (!box) return;

    await page.locator(".maplibregl-canvas").dragTo(page.locator(".maplibregl-canvas"), {
      sourcePosition: {
        x: Math.round(box.width * 0.35),
        y: Math.round(box.height * 0.45),
      },
      targetPosition: {
        x: Math.round(box.width * 0.8),
        y: Math.round(box.height * 0.45),
      },
      force: true,
    });

    await expect
      .poll(async () => (await visiblePinNames(page)).join("|"), { timeout: 15_000 })
      .not.toBe(beforePins.join("|"));
    await expect(page.locator(".fuel-price-pill").first()).toBeVisible();
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible();

    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible({
      timeout: 15_000,
    });
    const listNames = await page
      .getByTestId("station-card")
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.stationName ?? ""),
      );
    expect(listNames.length).toBeGreaterThan(0);
    expect(listNames.some((name) => !beforePins.includes(name))).toBeTruthy();
    expect(beforeCheapest.length).toBeGreaterThan(0);
  });

  test("panning toward another state fetches that state's snapshot", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.clear();
      Object.defineProperty(navigator, "connection", {
        configurable: true,
        value: { saveData: true },
      });
    });

    const requested = new Set<string>();
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/api/snapshot") {
        const state = url.searchParams.get("state");
        if (state) requested.add(state);
      }
    });

    await page.goto(
      "/search?lat=-33.8688&long=151.2093&fuelType=E10&radius=8&tankSize=50&sortBy=price&location=Sydney%20NSW%202000",
    );
    await waitForApp(page);
    expect(requested.has("NSW")).toBeTruthy();
    expect(requested.has("ACT")).toBeFalsy();

    const zoomCanvas = page.locator(".maplibregl-canvas");
    const box = await zoomCanvas.boundingBox();
    expect(box).toBeTruthy();
    if (!box) return;

    await zoomCanvas.hover({ force: true });
    for (let i = 0; i < 10; i += 1) {
      await page.mouse.wheel(0, 900);
    }
    const panWest = async () => {
      await zoomCanvas.dragTo(zoomCanvas, {
        sourcePosition: {
          x: Math.round(box.width * 0.25),
          y: Math.round(box.height * 0.5),
        },
        targetPosition: {
          x: Math.round(box.width * 0.75),
          y: Math.round(box.height * 0.5),
        },
        force: true,
      });
    };
    await panWest();
    await panWest();

    let viewportNudgedWest = false;
    await expect
      .poll(async () => {
        if (requested.has("ACT") || requested.has("VIC")) return true;
        if (!viewportNudgedWest) {
          viewportNudgedWest = true;
          await page.evaluate(() => {
            const root = document.querySelector(
              '[data-testid="station-map"]',
            ) as (HTMLElement & {
              __fuelMap?: {
                getZoom: () => number;
                jumpTo: (options: {
                  center: [number, number];
                  zoom: number;
                }) => void;
              };
            }) | null;
            const map = root?.__fuelMap;
            if (!map) return;
            map.jumpTo({ center: [149.13, -35.28], zoom: map.getZoom() });
          });
        }
        return requested.has("ACT") || requested.has("VIC");
      }, { timeout: 20_000 })
      .toBeTruthy();
  });

  test("zooming out switches to WebGL clustering with no DOM pins", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    await expect(page.locator(".fuel-price-pill").first()).toBeVisible({
      timeout: 20_000,
    });
    const zoomedInPills = await page.locator(".fuel-price-pill").count();
    expect(zoomedInPills).toBeGreaterThan(0);
    const zoomCanvas = page.locator(".maplibregl-canvas");
    await zoomCanvas.hover({ force: true });
    for (let i = 0; i < 6; i += 1) {
      await page.mouse.wheel(0, 900);
    }
    await expect
      .poll(async () => page.locator(".fuel-price-pill").count(), {
        timeout: 10_000,
      })
      .toBe(0);
    await expect(page.locator(".maplibregl-canvas")).toBeVisible();
    expect(zoomedInPills).toBeLessThan(80);
  });

  test("switching fuel types updates prices and re-ranks cheapest stations", async ({
    page,
  }) => {
    await page.goto(
      "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026",
    );
    await waitForApp(page);
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible();
    await expect(
      page.getByTestId("station-card").first().locator("[data-brand-logo] img"),
    ).toHaveAttribute("src", /\/brands\//);
    const e10Order = await page
      .getByTestId("station-card")
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.stationName ?? ""),
      );
    const e10Price = await page
      .getByTestId("station-card")
      .first()
      .locator(".font-mono.text-2xl")
      .innerText();
    await page.getByRole("button", { name: "U91" }).click();
    await expect(page.getByRole("button", { name: "U91" })).toHaveClass(
      /bg-foreground/,
    );
    await expect(page.getByTestId("station-card").getByText(/U91/).first()).toBeVisible();
    await expect
      .poll(async () => {
        const u91Price = await page
          .getByTestId("station-card")
          .first()
          .locator(".font-mono.text-2xl")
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

  test("suburb search moves the map and shows stations for that suburb", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    const input = page.getByPlaceholder("Suburb or postcode");
    await input.click();
    await input.fill("Parramatta");
    await expect(page.getByRole("option", { name: /Parramatta/i }).first()).toBeVisible();
    await page.getByRole("option", { name: /Parramatta/i }).first().click();
    await expect(input).toHaveValue(/Parramatta/i);
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole("heading", { name: "Coles Express Parramatta" })).toBeVisible();
    const listNames = await page
      .getByTestId("station-card")
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.stationName ?? ""),
      );
    expect(listNames).toContain("Coles Express Parramatta");
    expect(listNames).not.toContain("Bondi Beach 7-Eleven");
    expect(listNames.length).toBeLessThan(15);
  });

  test("station detail sheet shows logo, hours, 50L savings, favourite persistence, and directions", async ({
    page,
  }) => {
    await page.goto(
      "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026",
    );
    await waitForApp(page);
    await page.getByTestId("cheapest-nearby").click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet.locator("[data-brand-logo] img")).toHaveAttribute("src", /\/brands\//);
    await expect(
      sheet.getByText(/Open 24h|Open · Closes|Closed · Opens/),
    ).toBeVisible();
    await expect(sheet.getByText(/for 50L/)).toBeVisible();
    await expect(sheet.getByTestId("price-verdict")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("station-history-days-90")).toHaveClass(/bg-foreground/);
    await expect(sheet.getByTestId("price-cycle-chart")).toBeVisible({ timeout: 15_000 });
    await expect(sheet.getByRole("link", { name: /Directions/i })).toHaveAttribute(
      "href",
      /google\.com\/maps|maps\.apple\.com/,
    );

    const stationName = await sheet.locator("h2").innerText();
    await sheet.getByRole("button", { name: "Toggle favourite" }).click();
    await page.reload();
    await waitForApp(page);
    await page.getByRole("button", { name: "List" }).click();
    await page.getByRole("button", { name: "Favourites" }).click();
    await expect(page.getByText(stationName).first()).toBeVisible({
      timeout: 20_000,
    });
  });

  test("dark mode and list view toggles work", async ({ page }) => {
    await page.goto("/");
    await waitForApp(page);
    const themeButton = page.getByRole("button", { name: "Toggle colour theme" });
    for (let i = 0; i < 3; i += 1) {
      if (await page.locator("html.dark").count()) break;
      await themeButton.click();
    }
    await expect(page.locator("html.dark")).toHaveCount(1);

    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole("link", { name: /Details/i }).first()).toBeVisible();
  });

  test.describe("PWA", () => {
    test.use({ serviceWorkers: "allow" });

    test("Slow 3G load stays usable and the PWA manifest and service worker register", async ({
    page,
    context,
    request,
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

    await client.send("Network.emulateNetworkConditions", {
      offline: false,
      downloadThroughput: -1,
      uploadThroughput: -1,
      latency: 0,
    });

    const manifest = await request.get("/manifest.webmanifest");
    expect(manifest.ok()).toBeTruthy();
    const manifestBody = await manifest.json();
    expect(manifestBody.name).toBe("Fuel Pulse");
    expect(manifestBody.start_url).toBe("/");

    const worker = await request.get("/sw.js");
    expect(worker.ok()).toBeTruthy();
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const registration = await navigator.serviceWorker.getRegistration();
            return Boolean(
              registration?.active || registration?.installing || registration?.waiting,
            );
          }),
        { timeout: 15_000 },
      )
      .toBeTruthy();
    });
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
    expect(
      body.stations.some(
        (station: { hours?: string; h24?: number }) => station.hours || station.h24,
      ),
    ).toBeTruthy();

    const second = await request.get("/api/snapshot?state=NSW", {
      headers: { "If-None-Match": etag ?? "" },
    });
    expect(second.status()).toBe(304);
  });
});
