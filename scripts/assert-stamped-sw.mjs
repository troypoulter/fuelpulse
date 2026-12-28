import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const PLACEHOLDER = "__FUELPULSE_SW_CACHE_VERSION__";
const paths = [".output/public/sw.js", "public/sw.js"];

let failed = false;
for (const relative of paths) {
  const filePath = resolve(process.cwd(), relative);
  if (!existsSync(filePath)) {
    console.warn(`skip missing ${relative}`);
    continue;
  }
  const source = readFileSync(filePath, "utf8");
  if (source.includes(PLACEHOLDER)) {
    console.error(`Service worker still contains placeholder: ${relative}`);
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}

console.log("Service worker cache version is stamped.");
