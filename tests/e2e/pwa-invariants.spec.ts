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
});
