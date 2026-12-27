import { expect, test } from "@playwright/test";
import { waitForApp } from "./helpers";

test.describe("PWA and offline resilience", () => {
  test("manifest, apple touch icon, and dark theme-color are present on first paint", async ({
    page,
    request,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "fuelpulse:prefs",
        JSON.stringify({ theme: "dark" }),
      );
    });

    const manifest = await request.get("/manifest.webmanifest");
    expect(manifest.status()).toBe(200);
    const body = await manifest.json();
    expect(body.name).toBe("Fuel Pulse");
    expect(Array.isArray(body.icons)).toBeTruthy();
    expect(body.icons.length).toBeGreaterThan(0);
    for (const icon of body.icons as Array<{ src?: string; sizes?: string }>) {
      expect(icon.src).toBeTruthy();
      const iconResponse = await request.get(icon.src!);
      expect(iconResponse.status(), icon.src).toBe(200);
    }

    const apple = await request.get("/apple-touch-icon.png");
    expect(apple.status()).toBe(200);

    await page.goto("/");
    await expect(page.locator("html.dark")).toHaveCount(1);
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
      "content",
      "#0a0a0a",
    );
  });

  test("offline banner appears when the browser goes offline and hides when back online", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForApp(page);
    await expect(page.getByTestId("offline-banner")).toHaveCount(0);

    await context.setOffline(true);
    await expect(page.getByTestId("offline-banner")).toBeVisible();
    await expect(page.getByTestId("offline-banner")).toContainText(/Offline/i);

    await context.setOffline(false);
    await expect(page.getByTestId("offline-banner")).toHaveCount(0);
  });

  test("install prompt appears after beforeinstallprompt and stays dismissed", async ({
    page,
  }) => {
    await page.goto("/");
    await page.evaluate(() => {
      window.localStorage.removeItem("fuelpulse:install-prompt-dismissed-at");
    });
    await page.reload();
    await waitForApp(page);
    await expect(page.getByTestId("install-prompt")).toHaveCount(0);

    await page.evaluate(() => {
      const event = new Event("beforeinstallprompt") as Event & {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
      };
      event.prompt = async () => undefined;
      event.userChoice = Promise.resolve({ outcome: "dismissed" });
      window.dispatchEvent(event);
    });

    const prompt = page.getByTestId("install-prompt");
    await expect(prompt).toBeVisible();
    await expect(prompt).toContainText("Install Fuel Pulse");
    const promptBox = await prompt.boundingBox();
    const tabBox = await page.getByTestId("bottom-tab-bar").boundingBox();
    const stripBox = await page.getByTestId("cycle-bottom-bar").boundingBox();
    expect(promptBox).toBeTruthy();
    expect(tabBox).toBeTruthy();
    expect(stripBox).toBeTruthy();
    if (promptBox && tabBox && stripBox) {
      expect(promptBox.y + promptBox.height).toBeLessThanOrEqual(stripBox.y + 1);
      expect(promptBox.y + promptBox.height).toBeLessThanOrEqual(tabBox.y + 1);
    }
    await prompt.getByRole("button", { name: "Dismiss install prompt" }).click();
    await expect(prompt).toHaveCount(0);

    await page.reload();
    await waitForApp(page);
    await page.evaluate(() => {
      const event = new Event("beforeinstallprompt") as Event & {
        prompt: () => Promise<void>;
      };
      event.prompt = async () => undefined;
      window.dispatchEvent(event);
    });
    await expect(page.getByTestId("install-prompt")).toHaveCount(0);
  });

  test("standalone display hides the install prompt even after beforeinstallprompt", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => {
        if (query.includes("display-mode: standalone")) {
          return {
            matches: true,
            media: query,
            onchange: null,
            addEventListener() {},
            removeEventListener() {},
            addListener() {},
            removeListener() {},
            dispatchEvent() {
              return false;
            },
          } as MediaQueryList;
        }
        return original(query);
      };
    });
    await page.goto("/");
    await waitForApp(page);
    await page.evaluate(() => {
      const event = new Event("beforeinstallprompt") as Event & {
        prompt: () => Promise<void>;
      };
      event.prompt = async () => undefined;
      window.dispatchEvent(event);
    });
    await expect(page.getByTestId("install-prompt")).toHaveCount(0);
  });

  test("safe-area chrome and dvh sizing keep map tabs clear of system bars", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForApp(page);

    const topChrome = page.getByTestId("top-chrome");
    const tabBar = page.getByTestId("bottom-tab-bar");
    await expect(topChrome).toHaveClass(/safe-area-inset-top/);
    await expect(tabBar).toHaveClass(/safe-area-inset-bottom/);

    const layout = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight,
      htmlHeight: getComputedStyle(document.documentElement).height,
    }));
    expect(layout.scrollHeight).toBeLessThanOrEqual(layout.viewportHeight + 2);

    const promptClearance = async () => {
      await page.evaluate(() => {
        window.localStorage.removeItem("fuelpulse:install-prompt-dismissed-at");
        const event = new Event("beforeinstallprompt") as Event & {
          prompt: () => Promise<void>;
        };
        event.prompt = async () => undefined;
        window.dispatchEvent(event);
      });
      const prompt = page.getByTestId("install-prompt");
      await expect(prompt).toBeVisible();
      const promptBox = await prompt.boundingBox();
      const tabBox = await page.getByTestId("bottom-tab-bar").boundingBox();
      const strip = page.getByTestId("cycle-bottom-bar");
      expect(promptBox).toBeTruthy();
      expect(tabBox).toBeTruthy();
      if (promptBox && tabBox) {
        expect(promptBox.y + promptBox.height).toBeLessThanOrEqual(tabBox.y + 1);
      }
      if (await strip.count()) {
        const stripBox = await strip.boundingBox();
        if (promptBox && stripBox) {
          expect(promptBox.y + promptBox.height).toBeLessThanOrEqual(stripBox.y + 1);
        }
      }
      await prompt.getByRole("button", { name: "Dismiss install prompt" }).click();
      await expect(prompt).toHaveCount(0);
    };

    await promptClearance();

    const mapTopBox = await topChrome.boundingBox();

    for (const tab of ["List", "Trends", "Saved"] as const) {
      await page.getByRole("button", { name: tab }).click();
      const panel = page.getByTestId(`${tab.toLowerCase()}-tab-panel`);
      await expect(panel).toBeVisible();
      const panelBox = await panel.boundingBox();
      const tabBox = await tabBar.boundingBox();
      expect(panelBox).toBeTruthy();
      expect(tabBox).toBeTruthy();
      if (panelBox && tabBox) {
        if (tab === "Trends") {
          expect(panelBox.y).toBeLessThanOrEqual(20);
        } else if (mapTopBox) {
          expect(panelBox.y).toBeGreaterThanOrEqual(mapTopBox.y + mapTopBox.height - 1);
        }
        expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(tabBox.y + 1);
      }
      const overflow = await page.evaluate(() => ({
        scrollHeight: document.documentElement.scrollHeight,
        viewportHeight: window.innerHeight,
      }));
      expect(overflow.scrollHeight).toBeLessThanOrEqual(overflow.viewportHeight + 2);
    }
  });
});
