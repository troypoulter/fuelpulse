import * as Sentry from "@sentry/tanstackstart-react";
import { createRouter } from "@tanstack/react-router";
import { stringifyAppUrlLocationSearch } from "@/lib/app-url-router-search";
import { routeTree } from "./routeTree.gen";
import { RouteErrorState } from "./components/error-state";

export function getRouter() {
  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultErrorComponent: RouteErrorState,
    stringifySearch: stringifyAppUrlLocationSearch,
  });

  if (!router.isServer) {
    Sentry.addIntegration(
      Sentry.tanstackRouterBrowserTracingIntegration(router),
    );
  }

  return router;
}
