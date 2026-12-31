import type { ReactNode } from "react";
import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
  rootRouteId,
  useRouterState,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AppNotFoundPage } from "@/src/components/app-not-found";
import { ErrorState } from "@/src/components/error-state";
import { pageNotFoundHead } from "@/lib/seo";
import { InstallPrompt } from "@/src/components/install-prompt";
import { OfflineBanner } from "@/src/components/offline-banner";
import { fetchCommitSha } from "@/src/server/fuel";
import { usesMapShellLayout } from "@/lib/map-shell";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import { appSearch } from "@/lib/url-state";
import appCss from "@/src/styles.css?url";

export const Route = createRootRoute({
  loader: async () => {
    try {
      const commitSha = await fetchCommitSha();
      return { commitSha: commitSha || "local" };
    } catch {
      // Offline navigations replay the shell without a live server-fn round trip.
      return { commitSha: "local" };
    }
  },
  head: ({ matches }) => {
    const base = {
      meta: [
        { charSet: "utf-8" },
        {
          name: "viewport",
          content: "width=device-width, initial-scale=1, viewport-fit=cover",
        },
        { name: "mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        {
          name: "apple-mobile-web-app-status-bar-style",
          content: "black-translucent",
        },
        { name: "theme-color", content: "#fafafa" },
        { name: "apple-mobile-web-app-title", content: "FuelPulse" },
        { name: "application-name", content: "FuelPulse" },
      ],
      links: [
        { rel: "stylesheet", href: appCss },
        { rel: "icon", href: "/favicon.ico" },
        { rel: "manifest", href: "/manifest.webmanifest" },
        {
          rel: "apple-touch-icon",
          sizes: "180x180",
          href: "/apple-touch-icon.png",
        },
      ],
      scripts: [{ children: THEME_BOOT_SCRIPT }],
    };
    const unmatchedUrl = matches.some((match) => match._notFound && match.routeId === rootRouteId);
    if (unmatchedUrl) {
      const notFound = pageNotFoundHead();
      return {
        meta: [...base.meta, ...notFound.meta],
        links: [...base.links, ...notFound.links],
        scripts: [...base.scripts, ...notFound.scripts],
      };
    }
    return base;
  },
  component: RootComponent,
  errorComponent: RootError,
  notFoundComponent: AppNotFoundPage,
});

function RootError({ reset }: ErrorComponentProps) {
  return (
    <RootDocument>
      <SimplePageMain>
        <Link
          to="/"
          search={appSearch()}
          className="mb-4 inline-flex min-h-11 items-center text-sm font-medium"
        >
          <ArrowLeft className="mr-1 h-4 w-4" />
          Back to map
        </Link>
        <ErrorState reset={reset} />
      </SimplePageMain>
    </RootDocument>
  );
}

function RootComponent() {
  const { commitSha } = Route.useLoaderData();
  const { pathname, mapFirst } = useRouterState({
    select: (state) => ({
      pathname: state.location.pathname,
      mapFirst: usesMapShellLayout(state.location.pathname, state.matches),
    }),
  });
  const analyticsPage = pathname === "/analytics";
  const attributionsPage = pathname === "/attributions";
  const simpleSubpage = analyticsPage || attributionsPage;

  return (
    <RootDocument>
      <div
        className={
          mapFirst
            ? "fixed inset-0 h-dvh overflow-hidden overscroll-none bg-background text-foreground"
            : "relative flex min-h-dvh flex-col bg-background text-foreground"
        }
      >
        {simpleSubpage ? (
          <SimplePageMain>
            <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <Link
                to="/"
                search={appSearch()}
                className="inline-flex min-h-11 items-center text-sm font-medium"
              >
                <ArrowLeft className="mr-1 h-4 w-4" />
                Back to map
              </Link>
              {analyticsPage ? (
                <Link
                  to="/attributions"
                  className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-2 hover:underline"
                >
                  Data sources
                </Link>
              ) : (
                <Link
                  to="/analytics"
                  className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-2 hover:underline"
                >
                  Analytics
                </Link>
              )}
            </div>
            <Outlet />
            <p className="mt-8 text-center text-[11px] text-muted-foreground">
              Build {commitSha.slice(0, 7)}
            </p>
          </SimplePageMain>
        ) : (
          <main
            className={
              mapFirst ? "relative h-dvh overflow-hidden" : "container relative my-4 h-full flex-1"
            }
          >
            <Outlet />
          </main>
        )}
        <div
          className="pointer-events-none fixed inset-x-0 z-60 flex flex-col items-center gap-2 px-3"
          style={{
            top: mapFirst
              ? "max(7.45rem, calc(env(safe-area-inset-top) + 6.95rem))"
              : "max(4.25rem, calc(env(safe-area-inset-top) + 3.75rem))",
          }}
        >
          <OfflineBanner />
          {mapFirst || simpleSubpage ? null : <InstallPrompt />}
        </div>
        {mapFirst ? (
          <div
            className="pointer-events-none fixed inset-x-0 z-55 flex justify-center px-3"
            style={{
              bottom: "calc(var(--fuel-bottom-chrome, 5.75rem) + 0.5rem)",
            }}
          >
            <InstallPrompt />
          </div>
        ) : null}
      </div>
    </RootDocument>
  );
}

function SimplePageMain({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <main className="container relative mx-auto max-w-4xl flex-1 px-4 py-6 pt-[max(1rem,env(safe-area-inset-top))]">
      {children}
    </main>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en-AU">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
