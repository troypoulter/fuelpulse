import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { analyticsPageHead } from "@/lib/seo";
import { readPrefs } from "@/lib/prefs";
import { resolveTheme, cycleTheme, applyTheme } from "@/lib/theme";
import { Moon, Sun } from "lucide-react";

export const Route = createFileRoute("/analytics")({
  head: () => analyticsPageHead(),
  component: AnalyticsPage,
});

function AnalyticsPage() {
  const [iframeTheme, setIframeTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const preference = readPrefs().theme ?? "system";
    setIframeTheme(resolveTheme(preference));
  }, []);

  const plausibleSrc = `https://plausible.io/share/fuelpulse.troypoulter.com?auth=T-fgU_neEo-PRSSDsWtRh&embed=true&theme=${iframeTheme}&background=transparent`;

  return (
    <section className="container grid items-center gap-4 py-2">
      <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col items-start gap-2">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tighter sm:text-3xl md:text-5xl lg:text-6xl">
            You see what I see.
          </h1>
          <p className="text-lg text-muted-foreground sm:text-xl">
            Transparency is a core principle which I highly prioritise. Visit the{" "}
            <a
              href="https://www.troypoulter.com/analytics/"
              className="font-medium text-primary underline underline-offset-4"
              target="_blank"
              rel="noreferrer"
            >
              Analytics
            </a>{" "}
            page on my website to learn more.
          </p>
        </div>
        <button
          type="button"
          className="fuel-focus-ring inline-flex h-11 shrink-0 items-center gap-2 rounded-full border border-border px-4 text-sm font-medium"
          aria-label="Toggle colour theme"
          onClick={() => {
            cycleTheme();
            setIframeTheme(resolveTheme(readPrefs().theme ?? "system"));
            applyTheme(readPrefs().theme ?? "system");
          }}
        >
          {iframeTheme === "dark" ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          )}
          Theme
        </button>
      </div>
      <iframe
        title="FuelPulse public analytics dashboard"
        src={plausibleSrc}
        width="100%"
        height="1800px"
        id="plausible-embed"
        loading="lazy"
        style={{ display: "block", position: "relative", colorScheme: "normal" }}
        frameBorder={0}
      />
    </section>
  );
}
