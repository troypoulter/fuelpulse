import { expect, test, type Page } from "@playwright/test";

const PREVIEW_BASE_URL = process.env.PLAYWRIGHT_BASE_URL;
const BYPASS_SECRET = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const HORNSBY = { lat: -33.704, lng: 151.099 };
const HORNSBY_LOCALITY = /Hornsby|Asquith|Waitara|Normanhurst/i;
const FAR_FROM_HORNSBY = /Paddington|Redfern|Surry Hills|Bondi Beach|Newtown/i;

function distanceKmFromCardText(text: string): number | null {
  const match = /([\d.]+)\s*km/i.exec(text);
  return match?.[1] != null ? Number.parseFloat(match[1]) : null;
}

function previewUrl(path: string) {
  const url = new URL(path, PREVIEW_BASE_URL);
  if (BYPASS_SECRET) {
    url.searchParams.set("x-vercel-protection-bypass", BYPASS_SECRET);
    url.searchParams.set("x-vercel-set-bypass-cookie", "true");
  }
  return url.toString();
}

async function waitForApp(page: Page) {
  await expect(page.getByPlaceholder("Suburb or postcode")).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByText(/Cheapest in view|Loading prices|No stations/i).first(),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
}

async function readMapCamera(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector('[data-testid="station-map"]') as
      | (HTMLElement & {
          __fuelMap?: {
            getCenter: () => { lat: number; lng: number };
            getZoom: () => number;
            isStyleLoaded: () => boolean;
          };
        })
      | null;
    const map = host?.__fuelMap;
    if (!map) return null;
    const center = map.getCenter();
    return {
      lat: center.lat,
      lng: center.lng,
      zoom: map.getZoom(),
      styleLoaded: map.isStyleLoaded(),
    };
  });
}

async function waitForStableCamera(page: Page) {
  let previous = "";
  await expect
    .poll(
      async () => {
        const camera = await readMapCamera(page);
        if (!camera?.styleLoaded) return false;
        const key = `${camera.lat.toFixed(5)}:${camera.lng.toFixed(5)}:${camera.zoom.toFixed(3)}`;
        const stable = previous !== "" && key === previous;
        previous = key;
        return stable;
      },
      { timeout: 10_000 },
    )
    .toBeTruthy();
}

function attachFailureGuards(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });
  page.on("response", (response) => {
    if (response.status() >= 500) {
      serverErrors.push(`${response.status()} ${response.url()}`);
    }
  });

  return {
    assertClean() {
      expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
      expect(pageErrors, pageErrors.join("\n")).toEqual([]);
      expect(serverErrors, serverErrors.join("\n")).toEqual([]);
    },
  };
}

test.describe("Preview deployment smoke", () => {
  test.skip(
    !PREVIEW_BASE_URL,
    "Preview smoke runs against PLAYWRIGHT_BASE_URL on a real deployment",
  );
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    if (!PREVIEW_BASE_URL || !BYPASS_SECRET) return;
    const origin = new URL(PREVIEW_BASE_URL).origin;
    // extraHTTPHeaders apply to every origin. Strip Vercel bypass headers from
    // third-party map tiles so OpenFreeMap styles and tiles still load.
    await page.route("**/*", async (route) => {
      const request = route.request();
      if (new URL(request.url()).origin === origin) {
        await route.continue();
        return;
      }
      const headers = { ...request.headers() };
      delete headers["x-vercel-protection-bypass"];
      delete headers["x-vercel-set-bypass-cookie"];
      await route.continue({ headers });
    });
  });

  test("home loads cleanly without console errors, 5xx responses, or overflow", async ({
    page,
  }) => {
    const guards = attachFailureGuards(page);
    await page.goto(previewUrl("/"));
    await waitForApp(page);
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible({
      timeout: 20_000,
    });
    await assertNoHorizontalOverflow(page);
    guards.assertClean();
  });

  test("searching Hornsby loads local stations with real prices", async ({
    page,
  }) => {
    await page.goto(previewUrl("/"));
    await waitForApp(page);
    const input = page.getByPlaceholder("Suburb or postcode");
    await input.click();
    await input.fill("Hornsby");
    await expect(page.getByRole("option", { name: /Hornsby/i }).first()).toBeVisible();
    await page.getByRole("option", { name: /Hornsby/i }).first().click();
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible({
      timeout: 20_000,
    });
    await expect
      .poll(async () => {
        const camera = await readMapCamera(page);
        if (!camera) return false;
        return (
          Math.abs(camera.lat - HORNSBY.lat) < 0.08 &&
          Math.abs(camera.lng - HORNSBY.lng) < 0.08
        );
      }, { timeout: 20_000 })
      .toBeTruthy();
    const priceText = await page
      .getByTestId("cheapest-nearby")
      .locator("p.font-mono")
      .innerText();
    const price = Number.parseFloat(priceText);
    expect(price).toBeGreaterThan(0);
    await expect
      .poll(
        async () => {
          const label = await page.getByTestId("cheapest-nearby").innerText();
          return HORNSBY_LOCALITY.test(label);
        },
        { timeout: 20_000 },
      )
      .toBe(true);
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible({
      timeout: 20_000,
    });
    await expect
      .poll(
        async () => {
          const cards = await page.getByTestId("station-card").evaluateAll((nodes) =>
            nodes.map((node) => {
              const element = node as HTMLElement;
              return {
                name: element.dataset.stationName ?? "",
                address:
                  element.querySelector('[data-testid="station-address"]')?.textContent ??
                  "",
                text: element.innerText,
              };
            }),
          );
          if (cards.length === 0) return false;
          const hasHornsbyArea = cards.some(
            (card) =>
              HORNSBY_LOCALITY.test(card.name) ||
              HORNSBY_LOCALITY.test(card.address) ||
              HORNSBY_LOCALITY.test(card.text),
          );
          const noInnerCityStale = !cards.some((card) =>
            FAR_FROM_HORNSBY.test(card.text),
          );
          const distances = cards.map((card) => distanceKmFromCardText(card.text));
          const allNearby =
            distances.length > 0 &&
            distances.every((km) => km != null && km <= 12);
          return hasHornsbyArea && noInnerCityStale && allNearby;
        },
        { timeout: 20_000 },
      )
      .toBe(true);
    await assertNoHorizontalOverflow(page);
  });

  test("toggling theme preserves the Hornsby map viewport", async ({ page }) => {
    await page.goto(
      previewUrl(
        "/search?lat=-33.704&long=151.099&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Hornsby%20NSW%202077",
      ),
    );
    await waitForApp(page);
    await expect
      .poll(async () => (await readMapCamera(page))?.styleLoaded ?? false, {
        timeout: 20_000,
      })
      .toBeTruthy();

    const before = await readMapCamera(page);
    expect(before).toBeTruthy();
    if (!before) return;
    expect(Math.abs(before.lat - HORNSBY.lat)).toBeLessThan(0.08);
    expect(Math.abs(before.lng - HORNSBY.lng)).toBeLessThan(0.08);

    await page.getByRole("button", { name: "Toggle colour theme" }).click();
    await expect
      .poll(async () => (await readMapCamera(page))?.styleLoaded ?? false, {
        timeout: 20_000,
      })
      .toBeTruthy();
    await waitForStableCamera(page);

    const after = await readMapCamera(page);
    expect(after).toBeTruthy();
    if (!after) return;
    expect(Math.abs(after.lat - before.lat)).toBeLessThan(0.0008);
    expect(Math.abs(after.lng - before.lng)).toBeLessThan(0.0008);
    expect(Math.abs(after.zoom - before.zoom)).toBeLessThan(0.05);
    expect(Math.abs(after.lat - HORNSBY.lat)).toBeLessThan(0.08);
    expect(Math.abs(after.lng - HORNSBY.lng)).toBeLessThan(0.08);
  });

  test("price cycle sheet defaults to 90d and renders without overflow", async ({
    page,
  }) => {
    await page.goto(
      previewUrl(
        "/search?lat=-33.704&long=151.099&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Hornsby%20NSW%202077",
      ),
    );
    await waitForApp(page);
    await page.getByRole("button", { name: "Price Cycle" }).click();
    await expect(page.getByTestId("trends-panel")).toBeVisible();
    await expect(page.getByTestId("trends-days-90")).toHaveClass(/bg-foreground/);
    await expect(
      page.getByTestId("cycle-empty").or(page.getByTestId("price-cycle-chart")),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("cycle-loading")).toHaveCount(0);
    await expect(page.getByText("Loading history…")).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  });

  test("tapping a station opens details with valid prices", async ({ page }) => {
    await page.goto(
      previewUrl(
        "/search?lat=-33.704&long=151.099&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Hornsby%20NSW%202077",
      ),
    );
    await waitForApp(page);
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("cheapest-nearby").click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible();
    const priceText = await sheet.locator(".font-mono.text-3xl").innerText();
    const price = Number.parseFloat(priceText);
    expect(price).toBeGreaterThan(0);
    await assertNoHorizontalOverflow(page);
  });
});
