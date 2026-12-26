const FIXED_VIEWPORT_CLASS = /(?:^|[\s"'`])((?:[\w-]+:)*)(min-h-screen|h-screen)(?![\w-])/g;
const FIXED_VIEWPORT_VH = /(?<![\w-])100vh(?![\w-])/g;

function collectStringNodes(node, visit) {
  if (!node || typeof node !== "object") return;

  if (node.type === "Literal" && typeof node.value === "string") {
    visit(node, node.value);
    return;
  }

  if (node.type === "TemplateLiteral") {
    for (const quasi of node.quasis) {
      visit(quasi, quasi.value.cooked ?? quasi.value.raw ?? "");
    }
  }
}

function reportFixedViewport(context, node, value) {
  FIXED_VIEWPORT_CLASS.lastIndex = 0;
  FIXED_VIEWPORT_VH.lastIndex = 0;

  let match = FIXED_VIEWPORT_CLASS.exec(value);
  while (match) {
    const token = match[2];
    context.report({
      node,
      messageId: token === "min-h-screen" ? "minHScreen" : "hScreen",
    });
    match = FIXED_VIEWPORT_CLASS.exec(value);
  }

  if (FIXED_VIEWPORT_VH.test(value)) {
    context.report({
      node,
      messageId: "vh",
    });
  }
}

function memberPropertyName(node) {
  if (!node || node.type !== "MemberExpression") return null;
  if (!node.computed && node.property.type === "Identifier") {
    return node.property.name;
  }
  if (node.computed && node.property.type === "Literal") {
    return String(node.property.value);
  }
  return null;
}

function objectLooksLikeMap(node) {
  if (!node) return false;
  if (node.type === "Identifier") {
    return /map/i.test(node.name);
  }
  if (node.type === "MemberExpression") {
    const property = memberPropertyName(node);
    if (property && /map/i.test(property)) return true;
    return objectLooksLikeMap(node.object);
  }
  if (node.type === "ChainExpression") {
    return objectLooksLikeMap(node.expression);
  }
  return false;
}

const noFixedViewportHeight = {
  meta: {
    type: /** @type {const} */ ("problem"),
    docs: {
      description:
        "Disallow h-screen, min-h-screen, and 100vh so mobile browser chrome cannot trap scroll or leave bottom gaps.",
    },
    schema: [],
    messages: {
      hScreen:
        "Use h-dvh instead of h-screen so mobile browser chrome does not cause scroll traps or bottom gaps.",
      minHScreen:
        "Use min-h-dvh instead of min-h-screen so mobile browser chrome does not cause scroll traps or bottom gaps.",
      vh: "Use 100dvh instead of 100vh so mobile browser chrome does not cause scroll traps or bottom gaps.",
    },
  },
  create(context) {
    return {
      Literal(node) {
        collectStringNodes(node, (target, value) => {
          reportFixedViewport(context, target, value);
        });
      },
      TemplateLiteral(node) {
        collectStringNodes(node, (target, value) => {
          reportFixedViewport(context, target, value);
        });
      },
    };
  },
};

const noMaplibreStyleLoadedGate = {
  meta: {
    type: /** @type {const} */ ("problem"),
    docs: {
      description:
        "Disallow MapLibre isStyleLoaded() and loaded() gates that race style reloads.",
    },
    schema: [],
    messages: {
      isStyleLoaded:
        "Do not gate MapLibre work on isStyleLoaded(); wait for style.load / idle events instead.",
      loaded:
        "Do not gate MapLibre work on loaded(); wait for style.load / idle events instead.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee =
          node.callee.type === "ChainExpression"
            ? node.callee.expression
            : node.callee;
        if (callee.type !== "MemberExpression") return;

        const property = memberPropertyName(callee);
        if (property === "isStyleLoaded") {
          context.report({ node, messageId: "isStyleLoaded" });
          return;
        }

        if (property === "loaded" && objectLooksLikeMap(callee.object)) {
          context.report({ node, messageId: "loaded" });
        }
      },
    };
  },
};

const noWaitForTimeout = {
  meta: {
    type: /** @type {const} */ ("problem"),
    docs: {
      description:
        "Disallow Playwright waitForTimeout in favour of deterministic assertions.",
    },
    schema: [],
    messages: {
      waitForTimeout:
        "Do not use waitForTimeout(); wait for a deterministic assertion or locator instead.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee =
          node.callee.type === "ChainExpression"
            ? node.callee.expression
            : node.callee;

        if (callee.type === "Identifier" && callee.name === "waitForTimeout") {
          context.report({ node, messageId: "waitForTimeout" });
          return;
        }

        if (
          callee.type === "MemberExpression" &&
          memberPropertyName(callee) === "waitForTimeout"
        ) {
          context.report({ node, messageId: "waitForTimeout" });
        }
      },
    };
  },
};

const noGoodPriceCopy = {
  meta: {
    type: /** @type {const} */ ("problem"),
    docs: {
      description:
        "Disallow the retired “Good price” verdict so rebound cycles cannot be labelled as a bargain.",
    },
    schema: [],
    messages: {
      goodPrice:
        "Do not use “Good price” copy; rising rebounds must stay honest (Rising / Fill soon).",
    },
  },
  create(context) {
    return {
      Literal(node) {
        collectStringNodes(node, (target, value) => {
          if (/good price/i.test(value)) {
            context.report({ node: target, messageId: "goodPrice" });
          }
        });
      },
      TemplateLiteral(node) {
        collectStringNodes(node, (target, value) => {
          if (/good price/i.test(value)) {
            context.report({ node: target, messageId: "goodPrice" });
          }
        });
      },
      JSXText(node) {
        if (/good price/i.test(node.value)) {
          context.report({ node, messageId: "goodPrice" });
        }
      },
    };
  },
};

const noFuelpulseEslintDisable = {
  meta: {
    type: /** @type {const} */ ("problem"),
    docs: {
      description:
        "Disallow eslint-disable comments for fuelpulse/* invariant rules.",
    },
    schema: [],
    messages: {
      disable:
        "Do not disable {{rule}} — fix the underlying invariant instead of exempting it.",
    },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const value = comment.value;
          if (!/eslint-disable(?:-next-line|-line)?/.test(value)) continue;
          const match = value.match(/fuelpulse\/[a-z0-9-]+/g);
          if (!match) continue;
          for (const rule of match) {
            context.report({
              loc: comment.loc,
              messageId: "disable",
              data: { rule },
            });
          }
        }
      },
    };
  },
};

const plugin = {
  meta: {
    name: "fuelpulse",
    version: "1.1.0",
  },
  rules: {
    "no-fixed-viewport-height": noFixedViewportHeight,
    "no-maplibre-style-loaded-gate": noMaplibreStyleLoadedGate,
    "no-wait-for-timeout": noWaitForTimeout,
    "no-good-price-copy": noGoodPriceCopy,
    "no-fuelpulse-eslint-disable": noFuelpulseEslintDisable,
  },
};

export default plugin;
export {
  noFixedViewportHeight,
  noMaplibreStyleLoadedGate,
  noWaitForTimeout,
  noGoodPriceCopy,
  noFuelpulseEslintDisable,
};
