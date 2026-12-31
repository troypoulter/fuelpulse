import { createFileRoute } from "@tanstack/react-router";
import { DATA_SOURCES } from "@/lib/data-attributions";
import { attributionsPageHead } from "@/lib/seo";

export const Route = createFileRoute("/attributions")({
  head: () => attributionsPageHead(),
  component: AttributionsPage,
});

function AttributionsPage() {
  return (
    <section className="container max-w-2xl py-2">
      <h1 className="text-2xl font-semibold tracking-tight">Data sources</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        FuelPulse combines official state and territory fuel price feeds. Each source has its own
        licence or terms; we show the credit required when their prices appear in the app.
      </p>
      <ul className="mt-6 space-y-6">
        {DATA_SOURCES.map((source) => (
          <li
            key={source.id}
            data-testid={`attribution-source-${source.id}`}
            className="rounded-2xl border border-border bg-card p-4"
          >
            <h2 className="text-base font-medium">{source.name}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{source.pageCredit}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              {source.attributionRequired ? "Attribution required" : "Courtesy credit"} ·{" "}
              <a
                href={source.termsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-foreground underline-offset-2 hover:underline"
              >
                Terms &amp; licence
              </a>
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-xs text-muted-foreground">
        FuelPulse is not affiliated with, endorsed by, or sponsored by any government agency or fuel
        retailer.
      </p>
    </section>
  );
}
