import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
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
      ],
      vercel: {
        functions: {
          maxDuration: 60,
        },
      },
    }),
    viteReact(),
  ],
});
