import { expect, test, type Page } from "@playwright/test";

const STATION_COUNT = 2400;

function fixtureSnapshot() {
  const stations = [];
  for (let i = 0; i < STATION_COUNT; i += 1) {
    stations.push({
      id: i + 1,
      code: String(30000 + i),
      name: `Fixture Servo ${i + 1}`,
      brand: i % 2 === 0 ? "Ampol" : "BP",
      address: `${i} Test Street, Sydney NSW 2000`,
      state: "NSW",
      lat: -33.92 + (i % 50) * 0.0032,
      lng: 151.12 + Math.floor(i / 50) * 0.0032,
      delay: 0,
      prices: {
        E10: 170 + (i % 17),
        U91: 188 + (i % 17),
        P95: 206 + (i % 17),
        P98: 222 + (i % 17),
        DL: 181 + (i % 17),
        PDL: 197 + (i % 17),
        LPG: 92 + (i % 11),
      },
      updated: {
        E10: "2026-12-26T00:00:00Z",
        U91: "2026-12-26T00:00:00Z",
        P95: "2026-12-26T00:00:00Z",
        P98: "2026-12-26T00:00:00Z",
        DL: "2026-12-26T00:00:00Z",
        PDL: "2026-12-26T00:00:00Z",
        LPG: "2026-12-26T00:00:00Z",
      },
    });
  }
  return {
    state: "NSW",
    etag: '"fixture-nsw"',
    stationCount: stations.length,
    updatedAt: "2026-12-26T00:00:00Z",
    stations,
  };
}

async function installFixture(page: Page) {
  const snapshot = fixtureSnapshot();
  await page.addInitScript(() => {
    window.localStorage.clear();
  });
  await page.route("**/api/snapshot**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/manifest")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          stationCount: snapshot.stationCount,
          updatedAt: snapshot.updatedAt,
          states: [
            {
              state: "NSW",
              stationCount: snapshot.stationCount,
              etag: snapshot.etag,
              updatedAt: snapshot.updatedAt,
            },
          ],
        }),
      });
      return;
    }
    if (url.searchParams.get("state") === "NSW") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(snapshot),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        state: url.searchParams.get("state") ?? "ACT",
        etag: '"empty"',
        stationCount: 0,
        updatedAt: snapshot.updatedAt,
        stations: [],
      }),
    });
  });
}

async function waitForPins(page: Page) {
  await expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator(".maplibregl-canvas")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".fuel-price-pill").first()).toBeVisible({
    timeout: 30_000,
  });
}

async function pinPrices(page: Page) {
  return page.locator(".fuel-price-pill").evaluateAll((nodes) =>
    nodes.map((node) => Number((node as HTMLElement).dataset.price ?? "0")),
  );
}

async function clusterMinPrices(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector("[data-testid='station-map']") as
      | (HTMLElement & {
          __fuelMap?: {
            querySourceFeatures: (source: string) => Array<{
              properties?: { cluster?: boolean; minPrice?: number };
            }>;
          };
        })
      | null;
    const features = host?.__fuelMap?.querySourceFeatures("stations") ?? [];
    return features
      .filter((feature) => feature.properties?.cluster)
      .map((feature) => Number(feature.properties?.minPrice ?? 0))
      .filter((price) => Number.isFinite(price) && price > 0);
  });
}

async function measureChipSwitch(
  page: Page,
  fuel: string,
  predicate: (prices: number[]) => boolean,
) {
  return page.evaluate(
    async ({ fuel, predicateSrc }) => {
      const matches = new Function("prices", `return (${predicateSrc})(prices);`) as (
        prices: number[],
      ) => boolean;
      const chip = [...document.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === fuel,
      );
      if (!chip) throw new Error(`Missing chip ${fuel}`);
      const read = () =>
        [...document.querySelectorAll(".fuel-price-pill")].map((node) =>
          Number((node as HTMLElement).dataset.price ?? "0"),
        );
      const start = performance.now();
      chip.click();
      const deadline = start + 4000;
      while (performance.now() < deadline) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const prices = read();
        if (prices.length && matches(prices)) {
          return performance.now() - start;
        }
      }
      return -1;
    },
    { fuel, predicateSrc: predicate.toString() },
  );
}

for (const viewport of [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 800 },
]) {
  test.describe(`fuel chip map updates (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("switching fuel chips instantly updates pin and cluster prices", async ({
      page,
    }) => {
      await installFixture(page);
      await page.goto(
        "/search?lat=-33.8688&long=151.2093&fuelType=E10&radius=8&tankSize=50&sortBy=price&location=Sydney%20NSW%202000",
      );
      await waitForPins(page);

      const e10Pins = await pinPrices(page);
      expect(e10Pins.length).toBeGreaterThan(0);
      expect(e10Pins.every((price) => price >= 170 && price < 188)).toBeTruthy();

      const p95Ms = await measureChipSwitch(page, "P95", (prices) =>
        prices.every((price) => price >= 206 && price < 223),
      );
      expect(p95Ms).toBeGreaterThan(0);
      expect(p95Ms).toBeLessThan(250);

      const u91Ms = await measureChipSwitch(page, "U91", (prices) =>
        prices.every((price) => price >= 188 && price < 205),
      );
      expect(u91Ms).toBeGreaterThan(0);
      expect(u91Ms).toBeLessThan(250);

      for (let i = 0; i < 6; i += 1) {
        const zoomOut = page.getByRole("button", { name: "Zoom out" });
        if (await zoomOut.count()) await zoomOut.click();
        else {
          await page.mouse.wheel(0, 800);
        }
      }

      await expect
        .poll(async () => page.locator(".fuel-price-pill").count(), { timeout: 10_000 })
        .toBe(0);

      const beforeClusters = await clusterMinPrices(page);
      expect(beforeClusters.length).toBeGreaterThan(0);
      expect(beforeClusters.every((price) => price >= 188 && price < 205)).toBeTruthy();

      await page.getByRole("button", { name: "P98", exact: true }).click();
      await expect
        .poll(async () => {
          const mins = await clusterMinPrices(page);
          return mins.length > 0 && mins.every((price) => price >= 222);
        })
        .toBeTruthy();
    });
  });
}
