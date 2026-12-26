import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";
import fuelpulse from "./eslint-rules/fuelpulse-invariants.mjs";

export default tseslint.config(
  {
    ignores: [
      ".output/**",
      ".vercel/**",
      ".nitro/**",
      ".tanstack/**",
      "dist/**",
      "node_modules/**",
      "src/routeTree.gen.ts",
      "playwright-report/**",
      "test-results/**",
      "public/sw.js",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: [
      "scripts/**/*.mjs",
      "instrument.server.mjs",
      "eslint-rules/**/*.mjs",
    ],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-hooks/set-state-in-effect": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    files: ["src/**/*.{js,jsx,ts,tsx}", "lib/**/*.{js,ts}"],
    plugins: {
      fuelpulse,
    },
    rules: {
      "fuelpulse/no-fixed-viewport-height": "error",
      "fuelpulse/no-maplibre-style-loaded-gate": "error",
      "fuelpulse/no-good-price-copy": "error",
      "fuelpulse/no-fuelpulse-eslint-disable": "error",
    },
  },
  {
    files: ["tests/**/*.{js,ts,tsx}"],
    plugins: {
      fuelpulse,
    },
    rules: {
      "fuelpulse/no-wait-for-timeout": "error",
      "fuelpulse/no-fuelpulse-eslint-disable": "error",
    },
  },
);
