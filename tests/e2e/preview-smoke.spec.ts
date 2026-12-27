import { expect, test, type Page } from "@playwright/test";

const PREVIEW_BASE_URL = process.env.PLAYWRIGHT_BASE_URL;
const BYPASS_SECRET = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const HORNSBY = { lat: -33.704, lng: 151.099 };
const HORNSBY_CORE = /Hornsby|Asquith|Waitara|Normanhurst/i;
const HORNSBY_UPPER_NORTH_SHORE =
  /Hornsby|Asquith|Waitara|Normanhurst|Wahroonga|Thornleigh|Mount Colah|Turramurra|Pennant Hills|Berowra|Westleigh|Hornsby Heights|North Wahroonga|Cheltenham|Beecroft|North Epping|Gordon|Pymble|Warrawee|Roseville|Lindfield|Killara/i;
const INNER_SYDNEY_LEAK =
  /Mascot|Alexandria|Paddington|Redfern|Surry Hills|Bondi Beach|Newtown|Pyrmont|Darlinghurst|Zetland|Green Square|Ultimo|Haymarket|The Rocks|Waterloo NSW|Sydney NSW 2000/i;
const HORNSBY_LIST_MAX_KM = 10;

type StationCardSummary = {
  name: string;
  address: string;
  text: string;
  distanceKm: number | null;
};

function distanceKmFromCardText(text: string): number | null {
  const match = /([\d.]+)\s*km/i.exec(text);
  return match?.[1] != null ? Number.parseFloat(match[1]) : null;
}

function formatStationCardsForAssertion(cards: StationCardSummary[]): string {
  return cards
    .map(
      (card, index) =>
        `[${index + 1}] ${card.name || "(no name)"} | ${card.address || card.text.split("\n").slice(0, 3).join(" · ")}`,
    )
    .join("\n");
}

function diagnoseHornsbyList(
  cards: StationCardSummary[],
): { ok: true } | { ok: false; detail: string } {
  if (cards.length === 0) {
    return { ok: false, detail: "List has no station cards yet." };
  }

  const hasCoreStation = cards.some(
    (card) =>
      HORNSBY_CORE.test(card.name) ||
      HORNSBY_CORE.test(card.address) ||
      HORNSBY_CORE.test(card.text),
  );
  if (!hasCoreStation) {
    return {
      ok: false,
      detail: `Expected at least one Hornsby/Asquith/Waitara/Normanhurst station.\n${formatStationCardsForAssertion(cards)}`,
    };
  }

  const innerCity = cards.filter((card) => INNER_SYDNEY_LEAK.test(card.text));
  if (innerCity.length > 0) {
    return {
      ok: false,
      detail: `Inner Sydney stations leaked into Hornsby list:\n${formatStationCardsForAssertion(innerCity)}`,
    };
  }

  const invalid = cards.filter((card) => {
    const km = card.distanceKm ?? distanceKmFromCardText(card.text);
    const inUpperNorthShore =
      HORNSBY_UPPER_NORTH_SHORE.test(card.name) ||
      HORNSBY_UPPER_NORTH_SHORE.test(card.address) ||
      HORNSBY_UPPER_NORTH_SHORE.test(card.text);
    if (km != null && km <= HORNSBY_LIST_MAX_KM) return false;
    return !inUpperNorthShore;
  });
  if (invalid.length > 0) {
    return {
      ok: false,
      detail: `Stations outside ~${HORNSBY_LIST_MAX_KM} km and not recognized upper-north-shore suburbs:\n${formatStationCardsForAssertion(invalid)}`,
    };
  }

  return { ok: true };
}

async function readStationCards(page: Page): Promise<StationCardSummary[]> {
  return page.getByTestId("station-card").evaluateAll((nodes) =>
    nodes.map((node) => {
      const element = node as HTMLElement;
      const text = element.innerText;
      const distanceMatch = /([\d.]+)\s*km/i.exec(text);
      return {
        name: element.dataset.stationName ?? "",
        address:
          element.querySelector('[data-testid="station-address"]')?.textContent ?? "",
        text,
        distanceKm:
          distanceMatch?.[1] != null ? Number.parseFloat(distanceMatch[1]) : null,
      };
    }),
  );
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
    page.getByText(/Cheapest nearby|Loading prices|No stations/i).first(),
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

function isBenignCrossOriginConsole404(message: string) {
  // Chromium hides blocked/cross-origin URLs; map tiles occasionally 404 harmlessly.
  return /^Failed to load resource: the server responded with a status of 404 \(\)$/.test(
    message,
  );
}

function attachFailureGuards(page: Page, appOrigin?: string) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];
  const clientErrors: string[] = [];

  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (isBenignCrossOriginConsole404(text)) return;
    consoleErrors.push(text);
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });
  page.on("response", (response) => {
    const status = response.status();
    if (status >= 500) {
      serverErrors.push(`${status} ${response.url()}`);
      return;
    }
    if (
      status === 404 &&
      appOrigin &&
      new URL(response.url()).origin === appOrigin
    ) {
      clientErrors.push(`${status} ${response.url()}`);
    }
  });

  return {
    assertClean() {
      const clientDetails = clientErrors.length
        ? `\nApp 404 responses:\n${clientErrors.join("\n")}`
        : "";
      expect(consoleErrors, consoleErrors.join("\n") + clientDetails).toEqual(
        [],
      );
      expect(pageErrors, pageErrors.join("\n")).toEqual([]);
      expect(serverErrors, serverErrors.join("\n")).toEqual([]);
      expect(clientErrors, clientErrors.join("\n")).toEqual([]);
    },
  };
}

test.describe("Preview deployment smoke", () => {
  test.describe.configure({ retries: process.env.CI ? 1 : 0 });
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
    const appOrigin = PREVIEW_BASE_URL ? new URL(PREVIEW_BASE_URL).origin : undefined;
    const guards = attachFailureGuards(page, appOrigin);
    await page.goto(previewUrl("/"));
    await waitForApp(page);
    await expect(page.getByTestId("cheapest-nearby")).toBeVisible({
      timeout: 20_000,
    });
    const verdict = page.getByTestId("cheapest-verdict");
    await expect(verdict).toBeVisible({ timeout: 15_000 });
    await expect(verdict).toHaveCSS("white-space", "nowrap");
    const verdictBox = await verdict.boundingBox();
    expect(verdictBox).toBeTruthy();
    if (verdictBox) {
      expect(verdictBox.height).toBeLessThanOrEqual(36);
    }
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
    const priceText = await page.getByTestId("cheapest-nearby-price").innerText();
    const price = Number.parseFloat(priceText);
    expect(price).toBeGreaterThan(0);
    await expect
      .poll(
        async () => {
          const label = await page.getByTestId("cheapest-nearby").innerText();
          return HORNSBY_CORE.test(label);
        },
        { timeout: 20_000 },
      )
      .toBe(true);
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible({
      timeout: 20_000,
    });
    await expect
      .poll(async () => diagnoseHornsbyList(await readStationCards(page)), {
        timeout: 20_000,
      })
      .toEqual({ ok: true });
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
    await page.getByTestId("open-trends").click();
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
    const appOrigin = PREVIEW_BASE_URL ? new URL(PREVIEW_BASE_URL).origin : undefined;
    const guards = attachFailureGuards(page, appOrigin);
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
    const priceText = await sheet.getByTestId("station-hero-price").innerText();
    const price = Number.parseFloat(priceText);
    expect(price).toBeGreaterThan(0);
    await expect(sheet.getByTestId("station-local-price-bar")).toBeVisible();
    await assertNoHorizontalOverflow(page);
    guards.assertClean();
  });

  test("clicking a station card opens the sheet with instant local price context", async ({
    page,
  }) => {
    const appOrigin = PREVIEW_BASE_URL ? new URL(PREVIEW_BASE_URL).origin : undefined;
    const guards = attachFailureGuards(page, appOrigin);
    await page.goto(
      previewUrl(
        "/search?lat=-33.704&long=151.099&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Hornsby%20NSW%202077",
      ),
    );
    await waitForApp(page);
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByTestId("station-card").first()).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("station-card").first().click();
    const sheet = page.getByTestId("station-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId("station-local-comparison")).toBeVisible();
    await expect(sheet.getByTestId("station-local-price-bar")).toBeVisible();
    await expect(sheet.getByTestId("station-price-history")).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
    guards.assertClean();
  });
});
