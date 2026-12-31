import type { Price, Station } from "@/lib/db/schema";
import { canonicalAppSearch } from "@/lib/app-url-router-search";
import { parseAppUrlSearch } from "@/lib/url-state";
import { brandLabel, formatStationAddress, formatStationName } from "@/lib/brands";
import { filterLiveFuelPrices } from "@/lib/price-freshness";

export const SITE_ORIGIN = "https://fuelpulse.troypoulter.com";
export const SITE_NAME = "FuelPulse";
export const OG_IMAGE_PATH = "/og-image.png";
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;
export const DEFAULT_LOCALE = "en_AU";

const TRACKING_QUERY_KEYS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "gclid",
  "fbclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "_ga",
  "ref",
]);

export type HeadDescriptor = {
  meta: Array<Record<string, string | boolean | undefined>>;
  links: Array<Record<string, string | undefined>>;
  scripts: Array<Record<string, string | undefined>>;
};

export function absoluteUrl(pathname = "/"): string {
  if (pathname.startsWith("http://") || pathname.startsWith("https://")) {
    return pathname;
  }
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${SITE_ORIGIN}${path}`;
}

export function ogImageUrl(): string {
  return absoluteUrl(OG_IMAGE_PATH);
}

export function stripTrackingSearchParams(
  search: Record<string, unknown> | undefined,
): URLSearchParams {
  const params = new URLSearchParams();
  if (!search) return params;
  for (const [key, raw] of Object.entries(search)) {
    if (TRACKING_QUERY_KEYS.has(key.toLowerCase())) continue;
    if (raw === undefined || raw === null || raw === "") continue;
    params.set(key, String(raw));
  }
  return params;
}

export function canonicalUrl(pathname: string, search?: Record<string, unknown>): string {
  const normalized = search ? canonicalAppSearch(search) : {};
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(normalized)) {
    if (TRACKING_QUERY_KEYS.has(key.toLowerCase())) continue;
    params.set(key, String(value));
  }
  const query = params.toString();
  const path = pathname === "/" ? "/" : pathname.startsWith("/") ? pathname : `/${pathname}`;
  const base = `${SITE_ORIGIN}${path}`;
  return query ? `${base}?${query}` : base;
}

function metaTag(
  entry:
    | { title: string }
    | { name: string; content: string }
    | { property: string; content: string },
): Record<string, string> {
  return entry as Record<string, string>;
}

export function socialMeta(input: {
  title: string;
  description: string;
  canonical: string;
  image?: string;
}): HeadDescriptor["meta"] {
  const image = input.image ?? ogImageUrl();
  return [
    metaTag({ property: "og:type", content: "website" }),
    metaTag({ property: "og:site_name", content: SITE_NAME }),
    metaTag({ property: "og:locale", content: DEFAULT_LOCALE }),
    metaTag({ property: "og:title", content: input.title }),
    metaTag({ property: "og:description", content: input.description }),
    metaTag({ property: "og:url", content: input.canonical }),
    metaTag({ property: "og:image", content: image }),
    metaTag({ property: "og:image:width", content: String(OG_IMAGE_WIDTH) }),
    metaTag({ property: "og:image:height", content: String(OG_IMAGE_HEIGHT) }),
    metaTag({ name: "twitter:card", content: "summary_large_image" }),
    metaTag({ name: "twitter:title", content: input.title }),
    metaTag({ name: "twitter:description", content: input.description }),
    metaTag({ name: "twitter:image", content: image }),
    metaTag({ name: "twitter:creator", content: "@troypoulterr" }),
  ];
}

export function pageHead(input: {
  title: string;
  description: string;
  pathname: string;
  search?: Record<string, unknown>;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}): HeadDescriptor {
  const canonical = canonicalUrl(input.pathname, input.search);
  const scripts: HeadDescriptor["scripts"] = [];
  if (input.jsonLd) {
    const payload = Array.isArray(input.jsonLd)
      ? { "@context": "https://schema.org", "@graph": input.jsonLd }
      : { "@context": "https://schema.org", ...input.jsonLd };
    scripts.push({
      type: "application/ld+json",
      children: JSON.stringify(payload),
    });
  }

  return {
    meta: [
      metaTag({ title: input.title }),
      metaTag({ name: "description", content: input.description }),
      ...socialMeta({
        title: input.title,
        description: input.description,
        canonical,
      }),
    ],
    links: [{ rel: "canonical", href: canonical }],
    scripts,
  };
}

export function homePageHead(stationCount: number): HeadDescriptor {
  const title = `FuelPulse — Live Australian fuel prices (${stationCount.toLocaleString("en-AU")}+ stations)`;
  const description =
    "Compare live petrol, diesel and LPG prices across Australia. Find the cheapest fuel near you with daily-updated station prices, maps and alerts.";
  return pageHead({
    title,
    description,
    pathname: "/",
    jsonLd: [
      {
        "@type": "WebSite",
        name: SITE_NAME,
        url: SITE_ORIGIN,
        inLanguage: "en-AU",
        description,
      },
      {
        "@type": "WebApplication",
        name: SITE_NAME,
        url: SITE_ORIGIN,
        applicationCategory: "UtilityApplication",
        operatingSystem: "Any",
        browserRequirements: "Requires JavaScript",
        offers: { "@type": "Offer", price: "0", priceCurrency: "AUD" },
        description,
      },
    ],
  });
}

export function searchPageHead(search: Record<string, unknown>): HeadDescriptor {
  const parsed = parseAppUrlSearch(search);
  const canonicalSearch = canonicalAppSearch(search);
  const place = parsed.q ?? parsed.area ?? "your area";
  const fuelType = parsed.fuel.toUpperCase();
  const title = `Cheapest ${fuelType} fuel near ${place} | FuelPulse`;
  const description = `Live ${fuelType} petrol prices near ${place}. Filter by radius, fuel type and sort by cheapest pump price updated from official Australian fuel reporting sources.`;
  return pageHead({
    title,
    description,
    pathname: "/search",
    search: canonicalSearch,
  });
}

export function stationNotFoundHead(): HeadDescriptor {
  const head = pageHead({
    title: "Station not found | FuelPulse",
    description: "This fuel station is not listed on FuelPulse.",
    pathname: "/",
  });
  head.meta.push({ name: "robots", content: "noindex, follow" });
  return head;
}

export function pageNotFoundHead(): HeadDescriptor {
  const head = pageHead({
    title: "Page not found | FuelPulse",
    description: "The page you requested is not available on FuelPulse.",
    pathname: "/",
  });
  head.meta.push({ name: "robots", content: "noindex, follow" });
  return head;
}

export function stationPageHead(input: {
  station: Station & { prices: Price[] };
  slug: string;
}): HeadDescriptor {
  const { station, slug } = input;
  const displayName = formatStationName(station.name);
  const displayBrand = brandLabel(station.brand, station.name);
  const address = formatStationAddress(station.address);
  const suburb =
    address
      .split(",")
      .map((part) => part.trim())
      .at(-2) ?? address;
  const state = station.state ?? "AU";
  const livePrices = filterLiveFuelPrices(station.prices);
  const fuelOrder = ["E10", "U91", "P95", "P98", "DL", "PDL", "LPG"];
  const sortedLivePrices = [...livePrices].sort((left, right) => {
    const leftIndex = fuelOrder.indexOf(left.fuelType);
    const rightIndex = fuelOrder.indexOf(right.fuelType);
    return (leftIndex === -1 ? 99 : leftIndex) - (rightIndex === -1 ? 99 : rightIndex);
  });
  const priceSnippet = sortedLivePrices
    .map((price) => `${price.fuelType} ${price.price.toFixed(1)}c`)
    .join(", ");
  const brandSuffix =
    displayBrand && !displayName.toLowerCase().includes(displayBrand.toLowerCase())
      ? ` (${displayBrand})`
      : "";
  const title = `${displayName}${brandSuffix} fuel prices — ${suburb} ${state} | FuelPulse`;
  const description = priceSnippet
    ? `Today's fuel at ${displayName} (${displayBrand}), ${address}: ${priceSnippet}. Updated live on FuelPulse.`
    : `Fuel prices and location for ${displayName} (${displayBrand}) at ${address}. Find directions and live updates on FuelPulse.`;

  const offers = livePrices.map((price) => ({
    "@type": "Offer",
    itemOffered: {
      "@type": "Product",
      name: `${price.fuelType} fuel`,
      category: "Automotive fuel",
    },
    price: (price.price / 100).toFixed(3),
    priceCurrency: "AUD",
    unitText: "per litre",
    priceValidUntil: price.lastUpdatedUTC?.slice(0, 10),
  }));

  const jsonLd: Record<string, unknown> = {
    "@type": "GasStation",
    name: displayName,
    brand: { "@type": "Brand", name: displayBrand },
    address: {
      "@type": "PostalAddress",
      streetAddress: address,
      addressRegion: state,
      addressCountry: "AU",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: station.latitude,
      longitude: station.longitude,
    },
    url: absoluteUrl(`/stations/${slug}`),
  };
  if (offers.length > 0) {
    jsonLd.makesOffer = offers;
  }

  return pageHead({
    title,
    description,
    pathname: `/stations/${slug}`,
    jsonLd,
  });
}

export function analyticsPageHead(): HeadDescriptor {
  const head = pageHead({
    title: "FuelPulse analytics — public traffic dashboard",
    description:
      "Public Plausible analytics for FuelPulse: transparent visitor metrics for the Australian live fuel price finder.",
    pathname: "/analytics",
  });
  head.meta.push({ name: "robots", content: "noindex, follow" });
  return head;
}

export function attributionsPageHead(): HeadDescriptor {
  const head = pageHead({
    title: "Data sources & attribution — FuelPulse",
    description:
      "Licences and attribution for live fuel price data from NSW FuelCheck, WA FuelWatch, Queensland, South Australia, and other official feeds used by FuelPulse.",
    pathname: "/attributions",
  });
  head.meta.push({ name: "robots", content: "noindex, follow" });
  return head;
}

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export type SitemapEntry = { loc: string; lastmod?: string };

export function renderSitemapXml(entries: SitemapEntry[]): string {
  const urls = entries
    .map((entry) => {
      const lastmod = entry.lastmod ? `<lastmod>${escapeXml(entry.lastmod)}</lastmod>` : "";
      return `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    ${lastmod}
    <changefreq>${entry.loc.endsWith("/search") ? "daily" : entry.loc.includes("/stations/") ? "daily" : "weekly"}</changefreq>
    <priority>${entry.loc === SITE_ORIGIN || entry.loc === `${SITE_ORIGIN}/` ? "1.0" : entry.loc.includes("/stations/") ? "0.7" : "0.8"}</priority>
  </url>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;
}

export const ROBOTS_TXT = `User-agent: *
Allow: /
Disallow: /api/

Sitemap: ${SITE_ORIGIN}/sitemap.xml
`;
