import { createFileRoute } from "@tanstack/react-router";
import { listActiveStationsForSitemap } from "@/lib/db/queries";
import { absoluteUrl, renderSitemapXml, type SitemapEntry } from "@/lib/seo";

const CACHE_CONTROL = "public, max-age=3600, s-maxage=86400";

let cached:
  | {
      body: string;
      expiresAt: number;
    }
  | undefined;

async function buildSitemapBody(): Promise<string> {
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return cached.body;
  }

  const stationRows = await listActiveStationsForSitemap();
  const isoDay = new Date().toISOString().slice(0, 10);
  const entries: SitemapEntry[] = [
    { loc: absoluteUrl("/"), lastmod: isoDay },
    { loc: absoluteUrl("/search"), lastmod: isoDay },
  ];

  for (const row of stationRows) {
    entries.push({
      loc: absoluteUrl(`/stations/${row.id}`),
      lastmod: row.createdAt?.slice(0, 10) ?? isoDay,
    });
  }

  const body = renderSitemapXml(entries);
  cached = { body, expiresAt: now + 86_400_000 };
  return body;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const body = await buildSitemapBody();
        return new Response(body, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": CACHE_CONTROL,
          },
        });
      },
    },
  },
});