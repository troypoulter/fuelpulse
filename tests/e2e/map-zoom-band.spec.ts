import { expect, test } from "@playwright/test";

const BONDI_SEARCH =
  "/search?lat=-33.8930404&long=151.2765367&fuelType=E10&radius=5&tankSize=50&sortBy=price&location=Bondi%20NSW%202026";

async function markerCounts(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const map = document.querySelector('[data-testid="station-map"]') as
      | (HTMLElement & {
          __fuelMap?: {
            getZoom: () => number;
            queryRenderedFeatures: (
              arg:
                | { layers: string[] }
                | [number, number],
              opts?: { layers: string[] },
            ) => Array<{ properties?: Record<string, unknown> }>;
            getSource: (id: string) => {
              serialize?: () => { data?: { features?: unknown[] } };
            };
          };
        })
      | null;
    const m = map?.__fuelMap;
    if (!m) return null;
    let renderedVector = 0;
    for (let y = 80; y < 700; y += 22) {
      for (let x = 40; x < 360; x += 22) {
        renderedVector += m.queryRenderedFeatures([x, y], {
          layers: ["clusters", "unclustered"],
        }).length;
      }
    }
    const dataLen = m.getSource("stations").serialize?.().data?.features?.length ?? 0;
    return {
      zoom: m.getZoom(),
      dataLen,
      renderedVector,
      clusters: document.querySelectorAll(".fuel-cluster-badge").length,
      pills: document.querySelectorAll(".fuel-price-pill").length,
    };
  });
}

async function setZoom(page: import("@playwright/test").Page, zoom: number) {
  await page.evaluate((target) => {
    const host = document.querySelector('[data-testid="station-map"]') as
      | (HTMLElement & { __fuelMap?: { easeTo: (o: { zoom: number; duration: number }) => void } })
      | null;
    host?.__fuelMap?.easeTo({ zoom: target, duration: 0 });
  }, zoom);
  await page.waitForTimeout(1200);
}

test.describe("map zoom band regression", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("keeps markers visible from zoom 10 through 11.5 to 12 and back to 11", async ({
    page,
  }) => {
    await page.goto(BONDI_SEARCH);
    await expect(page.locator(".maplibregl-canvas")).toBeVisible({ timeout: 45_000 });
    await page.waitForTimeout(4000);

    for (const zoom of [10, 11.5, 12, 11]) {
      await setZoom(page, zoom);
      const counts = await markerCounts(page);
      expect(counts).toBeTruthy();
      expect(counts!.dataLen).toBeGreaterThan(0);
      const visible =
        (counts!.renderedVector ?? 0) + counts!.clusters + counts!.pills;
      expect(visible).toBeGreaterThan(0);
    }
  });
});