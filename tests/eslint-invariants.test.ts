import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { describe, it } from "vitest";
import plugin from "../eslint-rules/fuelpulse-invariants.mjs";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  plugins: {
    fuelpulse: plugin,
    "react-hooks": {
      rules: {
        "exhaustive-deps": {
          create: () => ({}),
        },
      },
    },
  },
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: {
      ecmaFeatures: { jsx: true },
      ecmaVersion: "latest",
      sourceType: "module",
    },
  },
});

tester.run(
  "fuelpulse/no-fixed-viewport-height",
  plugin.rules["no-fixed-viewport-height"],
  {
    valid: [
      'const className = "h-dvh min-h-dvh";',
      'const height = "100dvh";',
      'const nested = "calc(100dvh - 280px)";',
      {
        code: 'export function Screen() { return <div className="min-h-dvh h-dvh" />; }',
        filename: "src/routes/__root.tsx",
      },
    ],
    invalid: [
      {
        code: 'const className = "h-screen";',
        errors: [{ messageId: "hScreen" }],
      },
      {
        code: 'const className = "relative flex min-h-screen flex-col";',
        errors: [{ messageId: "minHScreen" }],
      },
      {
        code: 'const className = "md:h-screen";',
        errors: [{ messageId: "hScreen" }],
      },
      {
        code: "const style = { height: \"100vh\" };",
        errors: [{ messageId: "vh" }],
      },
      {
        code: "const className = `min-h-screen ${extra}`;",
        errors: [{ messageId: "minHScreen" }],
      },
      {
        code: 'export function Screen() { return <div className="h-screen" />; }',
        filename: "src/components/shell.tsx",
        errors: [{ messageId: "hScreen" }],
      },
    ],
  },
);

tester.run(
  "fuelpulse/no-maplibre-style-loaded-gate",
  plugin.rules["no-maplibre-style-loaded-gate"],
  {
    valid: [
      'map.once("style.load", onStyleLoad);',
      "map.on('idle', onIdle);",
      "source.loaded();",
      "queue.loaded();",
    ],
    invalid: [
      {
        code: "if (map.isStyleLoaded()) installOverlays(map);",
        errors: [{ messageId: "isStyleLoaded" }],
      },
      {
        code: "if (mapRef.current?.isStyleLoaded()) ready = true;",
        errors: [{ messageId: "isStyleLoaded" }],
      },
      {
        code: 'if (map["isStyleLoaded"]()) installOverlays(map);',
        errors: [{ messageId: "isStyleLoaded" }],
      },
      {
        code: "if (map.loaded()) installOverlays(map);",
        errors: [{ messageId: "loaded" }],
      },
      {
        code: "if (mapRef.current.loaded()) ready = true;",
        errors: [{ messageId: "loaded" }],
      },
    ],
  },
);

tester.run("fuelpulse/no-wait-for-timeout", plugin.rules["no-wait-for-timeout"], {
  valid: [
    'await expect(page.getByTestId("station-map")).toBeVisible();',
    "await expect.poll(async () => camera.zoom).toBeGreaterThan(10);",
    "await page.waitForSelector('.maplibregl-canvas');",
  ],
  invalid: [
    {
      code: "await page.waitForTimeout(500);",
      errors: [{ messageId: "waitForTimeout" }],
    },
    {
      code: "await waitForTimeout(400);",
      errors: [{ messageId: "waitForTimeout" }],
    },
    {
      code: "await page?.waitForTimeout(250);",
      errors: [{ messageId: "waitForTimeout" }],
    },
  ],
});

tester.run("fuelpulse/no-good-price-copy", plugin.rules["no-good-price-copy"], {
  valid: [
    'const label = "Rising";',
    'const hint = "Fill soon";',
    {
      code: 'export function Badge() { return <span>Near low</span>; }',
      filename: "src/components/price-verdict.tsx",
    },
  ],
  invalid: [
    {
      code: 'const label = "Good price";',
      errors: [{ messageId: "goodPrice" }],
    },
    {
      code: "const label = `Good price nearby`;",
      errors: [{ messageId: "goodPrice" }],
    },
    {
      code: 'export function Badge() { return <span>Good price</span>; }',
      filename: "src/components/price-verdict.tsx",
      errors: [{ messageId: "goodPrice" }],
    },
  ],
});

tester.run(
  "fuelpulse/no-fuelpulse-eslint-disable",
  plugin.rules["no-fuelpulse-eslint-disable"],
  {
    valid: [
      "await expect(page.getByTestId('station-map')).toBeVisible();",
      "// eslint-disable-next-line react-hooks/exhaustive-deps",
    ],
    invalid: [
      {
        code: "await page.waitForTimeout(500); // eslint-disable-line fuelpulse/no-wait-for-timeout",
        errors: [{ messageId: "disable" }],
      },
      {
        code: "/* eslint-disable fuelpulse/no-fixed-viewport-height */\nconst x = 1;",
        errors: [{ messageId: "disable" }],
      },
    ],
  },
);
