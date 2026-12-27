import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

export const SW_CACHE_PLACEHOLDER = "__FUELPULSE_SW_CACHE_VERSION__";

const OUTPUT_SW_PATHS = [
  "public/sw.js",
  "dist/client/sw.js",
  ".output/public/sw.js",
  "dist/sw.js",
];

export function stampServiceWorkerCache(): Plugin {
  return {
    name: "fuelpulse-stamp-sw-cache",
    apply: "build",
    generateBundle(_options, bundle) {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      for (const item of Object.values(bundle)) {
        if (item.type !== "asset" || !item.fileName.endsWith("sw.js")) continue;
        if (typeof item.source === "string") {
          item.source = item.source.replaceAll(SW_CACHE_PLACEHOLDER, stamp);
        } else {
          const text = Buffer.from(item.source).toString("utf8");
          item.source = text.replaceAll(SW_CACHE_PLACEHOLDER, stamp);
        }
      }
    },
    closeBundle() {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const root = process.cwd();
      for (const relativePath of OUTPUT_SW_PATHS) {
        const filePath = resolve(root, relativePath);
        if (!existsSync(filePath)) continue;
        const source = readFileSync(filePath, "utf8");
        if (!source.includes(SW_CACHE_PLACEHOLDER)) continue;
        writeFileSync(filePath, source.replaceAll(SW_CACHE_PLACEHOLDER, stamp));
      }
    },
  };
}