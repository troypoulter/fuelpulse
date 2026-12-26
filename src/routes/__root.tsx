import type { ReactNode } from "react";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { Navbar } from "@/src/components/navbar";
import { Footer } from "@/src/components/footer";
import { ErrorState } from "@/src/components/error-state";
import { fetchCommitSha, fetchStationCount } from "@/src/server/fuel";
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
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        {
          title: "Fuel Pulse",
        },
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
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap",
        },
      ],
      scripts:
        process.env.NODE_ENV === "production"
          ? [
              {
                defer: true,
                "data-domain": "fuelpulse.troypoulter.com",
                src: "https://plausible.io/js/script.outbound-links.js",
              },
            ]
          : [],
    };
  },
  component: RootComponent,
  errorComponent: RootError,
});

function RootError({ reset }: ErrorComponentProps) {
  return (
    <RootDocument>
      <div className="relative flex min-h-screen flex-col bg-gradient-to-b from-white to-blue-100">
        <div className="fixed inset-y-0 z-[49] h-[64px] w-full">
          <Navbar />
        </div>
        <main className="container relative my-4 h-full flex-1 pt-[64px]">
          <ErrorState reset={reset} />
        </main>
      </div>
    </RootDocument>
  );
}

function RootComponent() {
  const { commitSha } = Route.useLoaderData();

  return (
    <RootDocument>
      <div className="relative flex min-h-screen flex-col bg-gradient-to-b from-white to-blue-50">
        <div className="fixed inset-y-0 z-[49] h-[64px] w-full">
          <Navbar />
        </div>
        <main className="container relative my-4 h-full flex-1 pt-[64px]">
          <Outlet />
        </main>
        <Footer commitSha={commitSha} />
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
