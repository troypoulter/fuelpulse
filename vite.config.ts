import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { sentryTanstackStart } from "@sentry/tanstackstart-react/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { workflow } from "workflow/vite";
import { defineConfig, loadEnv } from "vite";
import { stampServiceWorkerCache } from "./vite-plugin-stamp-sw";

const sentryOrg = process.env.SENTRY_ORG;
const sentryProject = process.env.SENTRY_PROJECT;
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;
const sentryRelease = process.env.VERCEL_GIT_COMMIT_SHA;

const sentryUploadConfigured = Boolean(sentryOrg && sentryProject && sentryAuthToken);

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  return {
    envPrefix: ["VITE_", "NEXT_PUBLIC_"],
    define: {
      "import.meta.env.VERCEL_GIT_COMMIT_SHA": JSON.stringify(
        process.env.VERCEL_GIT_COMMIT_SHA ?? "",
      ),
      "import.meta.env.VITE_VERCEL_ENV": JSON.stringify(
        process.env.VERCEL_ENV ?? process.env.VITE_VERCEL_ENV ?? "",
      ),
    },
    server: {
      port: 3000,
    },
    resolve: {
      tsconfigPaths: true,
    },
    optimizeDeps: {
      exclude: ["maplibre-gl"],
    },
    plugins: [
      workflow(),
      tanstackStart(),
      nitro({
        serverAssets: [
          {
            baseName: "og",
            dir: "./assets",
          },
          {
            baseName: "ogbg",
            dir: "./public",
            pattern: "fuel_pulse_og_background.png",
          },
          {
            baseName: "fallback",
            dir: ".",
            pattern: "fuelpulse_example.db",
          },
        ],
        vercel: {
          functions: {
            maxDuration: 300,
          },
        },
      }),
      viteReact(),
      stampServiceWorkerCache(),
      ...(sentryUploadConfigured
        ? sentryTanstackStart({
            org: sentryOrg,
            project: sentryProject,
            authToken: sentryAuthToken ?? env.SENTRY_AUTH_TOKEN,
            ...(sentryRelease ? { release: { name: sentryRelease } } : {}),
            autoInstrument: { middleware: false },
          })
        : []),
    ],
  };
});
