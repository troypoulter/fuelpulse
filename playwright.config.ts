import { defineConfig, devices } from "@playwright/test";

const previewBaseURL = process.env.PLAYWRIGHT_BASE_URL;
const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: isCI ? 2 : 1,
  forbidOnly: isCI,
  retries: 0,
  timeout: 30_000,
  use: {
    baseURL: previewBaseURL ?? "http://localhost:3000",
    actionTimeout: 10_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    serviceWorkers: "block",
    ...(bypassSecret
      ? {
          extraHTTPHeaders: {
            "x-vercel-protection-bypass": bypassSecret,
            "x-vercel-set-bypass-cookie": "true",
          },
        }
      : {}),
  },
  webServer: previewBaseURL
    ? undefined
    : {
        command: isCI
          ? "node .output/server/index.mjs"
          : "node scripts/refresh-example-db.mjs && npx vite dev --host localhost --port 3000",
        url: "http://localhost:3000",
        reuseExistingServer: !isCI,
        timeout: isCI ? 60_000 : 120_000,
        env: {
          SKIP_ENV_VALIDATION: "true",
          DATABASE_URL: "file:./fuelpulse_e2e.db",
          DATABASE_AUTH_TOKEN: "notarealtoken",
          HOST: "localhost",
          PORT: "3000",
        },
      },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
