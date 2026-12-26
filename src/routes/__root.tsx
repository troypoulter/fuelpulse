import type { ReactNode } from "react";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  useRouterState,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { Navbar } from "@/src/components/navbar";
import { Footer } from "@/src/components/footer";
import { ErrorState } from "@/src/components/error-state";
import { InstallPrompt } from "@/src/components/install-prompt";
import { OfflineBanner } from "@/src/components/offline-banner";
import { fetchCommitSha, fetchStationCount } from "@/src/server/fuel";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import appCss from "@/src/styles.css?url";

export const Route = createRootRoute({
  loader: async () => {
    const [stationCount, commitSha] = await Promise.all([
      fetchStationCount(),
      fetchCommitSha(),
    ]);
    return { stationCount, commitSha };
  },
  head: ({ loaderData }) => {
    const stationCount = loaderData?.stationCount ?? 0;
    const ogImage = `https://fuelpulse.troypoulter.com/api/og?stationsCount=${stationCount}`;

    return {
      meta: [
        { charSet: "utf-8" },
        {
          name: "viewport",
          content: "width=device-width, initial-scale=1, viewport-fit=cover",
        },
        { name: "theme-color", content: "#fafafa" },
        { name: "mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
        { name: "apple-mobile-web-app-title", content: "Fuel Pulse" },
        { name: "application-name", content: "Fuel Pulse" },
        { title: "Fuel Pulse" },
        {
          name: "description",
          content:
            "Effortlessly locate the most economical fuel prices near you. Streamlined. User-Friendly. Constantly Updated.",
        },
        {
          name: "keywords",
          content:
            "fuel, petrol, gas, diesel, prices, australia, TanStack Start, React, Tailwind CSS, TypeScript, shadcn",
        },
        { property: "og:type", content: "website" },
        { property: "og:locale", content: "en_AU" },
        { property: "og:url", content: "https://fuelpulse.troypoulter.com" },
        { property: "og:title", content: "Fuel Pulse" },
        {
          property: "og:description",
          content:
            "Effortlessly locate the most economical fuel prices near you. Streamlined. User-Friendly. Constantly Updated.",
        },
        { property: "og:site_name", content: "Fuel Pulse" },
        { property: "og:image", content: ogImage },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: "Fuel Pulse" },
        {
          name: "twitter:description",
          content:
            "Effortlessly locate the most economical fuel prices near you. Streamlined. User-Friendly. Constantly Updated.",
        },
        { name: "twitter:image", content: ogImage },
        { name: "twitter:creator", content: "@troypoulterr" },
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
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap",
        },
      ],
      scripts: [
        { children: THEME_BOOT_SCRIPT },
        ...(process.env.NODE_ENV === "production"
          ? [
              {
                defer: true,
                "data-domain": "fuelpulse.troypoulter.com",
                src: "https://plausible.io/js/script.outbound-links.js",
              },
            ]
          : []),
      ],
    };
  },
  component: RootComponent,
  errorComponent: RootError,
});

function RootError({ reset }: ErrorComponentProps) {
  return (
    <RootDocument>
      <div className="relative flex min-h-dvh flex-col bg-background">
        <div className="fixed inset-x-0 top-0 z-[49] w-full pt-[env(safe-area-inset-top)]">
          <div className="h-[56px] w-full">
            <Navbar />
          </div>
        </div>
        <main className="container relative my-4 h-full flex-1 pt-[calc(56px+env(safe-area-inset-top))]">
          <ErrorState reset={reset} />
        </main>
        <div className="pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-3 top-[max(4.25rem,calc(env(safe-area-inset-top)+3.75rem))]">
          <OfflineBanner />
          <InstallPrompt />
        </div>
      </div>
    </RootDocument>
  );
}

function RootComponent() {
  const { commitSha } = Route.useLoaderData();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const mapFirst = pathname === "/" || pathname === "/search";

  return (
    <RootDocument>
      <div
        className={
          mapFirst
            ? "fixed inset-0 h-dvh overflow-hidden overscroll-none bg-background text-foreground"
            : "relative flex min-h-dvh flex-col bg-background text-foreground"
        }
      >
        {mapFirst ? null : (
          <div className="fixed inset-x-0 top-0 z-[49] w-full pt-[env(safe-area-inset-top)]">
            <div className="h-[56px] w-full">
              <Navbar />
            </div>
          </div>
        )}
        <main
          className={
            mapFirst
              ? "relative h-dvh overflow-hidden"
              : "container relative my-4 h-full flex-1 pt-[calc(56px+env(safe-area-inset-top))]"
          }
        >
          <Outlet />
        </main>
        {mapFirst ? null : <Footer commitSha={commitSha} />}
        <div
          className="pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-3"
          style={{
            top: mapFirst
              ? "max(7.45rem, calc(env(safe-area-inset-top) + 6.95rem))"
              : "max(4.25rem, calc(env(safe-area-inset-top) + 3.75rem))",
          }}
        >
          <OfflineBanner />
          {mapFirst ? null : <InstallPrompt />}
        </div>
        {mapFirst ? (
          <div
            className="pointer-events-none fixed inset-x-0 z-[55] flex justify-center px-3"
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

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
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
