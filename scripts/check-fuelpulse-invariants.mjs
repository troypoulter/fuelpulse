#!/usr/bin/env node
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();

const SRC_GLOBS = ["src", "lib"];
const IGNORE = new Set(["src/routeTree.gen.ts", "public/sw.js"]);

const FIXED_VIEWPORT_CLASS = /(?:^|[\s"'`])((?:[\w-]+:)*)(min-h-screen|h-screen)(?![\w-])/g;
const FIXED_VIEWPORT_VH = /(?<![\w-])100vh(?![\w-])/g;
const IS_STYLE_LOADED = /\.isStyleLoaded\s*\(/;
const MAP_LOADED_GATE = /\bmap\b[\w.[\]?]*\.loaded\s*\(/i;
const WAIT_FOR_TIMEOUT = /\bwaitForTimeout\s*\(/;
const GOOD_PRICE = /good price/i;
const FUELPULSE_ESLINT_DISABLE = /eslint-disable(?:-next-line|-line)?[^\n]*fuelpulse\/[a-z0-9-]+/i;

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".output" || entry.name === "drizzle") {
        continue;
      }
      walk(path, out);
    } else if (/\.(tsx?|jsx?|mjs)$/.test(entry.name)) {
      out.push(path);
    }
  }
  return out;
}

function collectFiles(globs) {
  const files = [];
  for (const part of globs) {
    walk(join(root, part), files);
  }
  return files
    .map((absolute) => relative(root, absolute).replace(/\\/g, "/"))
    .filter((rel) => !IGNORE.has(rel));
}

function report(violations, file, line, rule, message) {
  violations.push({ file, line, rule, message });
}

function scanSourceFile(rel, text, violations) {
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    FIXED_VIEWPORT_CLASS.lastIndex = 0;
    let match = FIXED_VIEWPORT_CLASS.exec(line);
    while (match) {
      const token = match[2];
      report(
        violations,
        rel,
        lineNo,
        "no-fixed-viewport-height",
        token === "min-h-screen"
          ? "Use min-h-dvh instead of min-h-screen."
          : "Use h-dvh instead of h-screen.",
      );
      match = FIXED_VIEWPORT_CLASS.exec(line);
    }

    FIXED_VIEWPORT_VH.lastIndex = 0;
    if (FIXED_VIEWPORT_VH.test(line)) {
      report(violations, rel, lineNo, "no-fixed-viewport-height", "Use 100dvh instead of 100vh.");
    }

    if (IS_STYLE_LOADED.test(line)) {
      report(
        violations,
        rel,
        lineNo,
        "no-maplibre-style-loaded-gate",
        "Do not gate on isStyleLoaded(); wait for style.load / idle.",
      );
    }

    if (MAP_LOADED_GATE.test(line)) {
      report(
        violations,
        rel,
        lineNo,
        "no-maplibre-style-loaded-gate",
        "Do not gate MapLibre work on loaded(); wait for style.load / idle.",
      );
    }

    if (GOOD_PRICE.test(line)) {
      report(violations, rel, lineNo, "no-good-price-copy", 'Do not use "Good price" copy.');
    }

    if (FUELPULSE_ESLINT_DISABLE.test(line)) {
      report(
        violations,
        rel,
        lineNo,
        "no-invariant-disable",
        "Do not eslint-disable fuelpulse invariants; fix the code.",
      );
    }
  }
}

function scanE2eFile(rel, text, violations) {
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (WAIT_FOR_TIMEOUT.test(line)) {
      report(
        violations,
        rel,
        i + 1,
        "no-wait-for-timeout",
        "Do not use waitForTimeout(); use deterministic assertions.",
      );
    }
    if (FUELPULSE_ESLINT_DISABLE.test(line)) {
      report(
        violations,
        rel,
        i + 1,
        "no-invariant-disable",
        "Do not eslint-disable fuelpulse invariants; fix the code.",
      );
    }
  }
}

function main() {
  const violations = [];

  for (const rel of collectFiles(SRC_GLOBS)) {
    const text = readFileSync(join(root, rel), "utf8");
    scanSourceFile(rel, text, violations);
  }

  for (const rel of collectFiles(["tests/e2e"])) {
    if (!rel.endsWith(".spec.ts")) continue;
    const text = readFileSync(join(root, rel), "utf8");
    scanE2eFile(rel, text, violations);
  }

  if (violations.length === 0) {
    return;
  }

  for (const v of violations) {
    console.error(`${v.file}:${v.line} [fuelpulse/${v.rule}] ${v.message}`);
  }
  process.exit(1);
}

main();
