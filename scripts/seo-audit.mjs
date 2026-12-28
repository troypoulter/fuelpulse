#!/usr/bin/env node
/**
 * Deterministic SSR HTML SEO audit for FuelPulse (run against local prod server).
 * Usage: node scripts/seo-audit.mjs [baseUrl]
 */
const base = (process.argv[2] ?? "http://127.0.0.1:3456").replace(/\/$/, "");

const routes = ["/", "/search", "/stations/1", "/sitemap.xml", "/robots.txt"];

function stripHtmlComments(text) {
  let out = text;
  for (let i = 0; i < 8; i += 1) {
    const next = out.replace(/<!--[\s\S]*?-->/g, "");
    if (next === out) break;
    out = next;
  }
  return out;
}

function pick(html, re) {
  const m = html.match(re);
  return m ? m[1].trim() : null;
}

function pickAll(html, re) {
  const out = [];
  let m;
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  while ((m = g.exec(html)) !== null) {
    out.push(m[1]?.trim() ?? m[0]);
  }
  return out;
}

function metaContent(html, key, attr = "name") {
  const re = new RegExp(
    `<meta[^>]+${attr}=["']${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]+content=["']([^"']*)["']`,
    "i",
  );
  let v = pick(html, re);
  if (!v) {
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']*)["'][^>]+${attr}=["']${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`,
      "i",
    );
    v = pick(html, re2);
  }
  return v;
}

function auditHtml(path, html) {
  const title = pick(html, /<title[^>]*>([^<]*)<\/title>/i);
  const description = metaContent(html, "description");
  const canonical =
    pick(html, /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ??
    pick(html, /<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i);
  const h1s = pickAll(html, /<h1[^>]*>([\s\S]*?)<\/h1>/gi)
    .map((text) => stripHtmlComments(text).replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const lang = pick(html, /<html[^>]+lang=["']([^"']+)["']/i);
  const jsonLd = pickAll(
    html,
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );
  const og = {
    type: metaContent(html, "og:type", "property"),
    site_name: metaContent(html, "og:site_name", "property"),
    title: metaContent(html, "og:title", "property"),
    description: metaContent(html, "og:description", "property"),
    url: metaContent(html, "og:url", "property"),
    image: metaContent(html, "og:image", "property"),
    locale: metaContent(html, "og:locale", "property"),
    imageWidth: metaContent(html, "og:image:width", "property"),
    imageHeight: metaContent(html, "og:image:height", "property"),
  };
  const twitter = {
    card: metaContent(html, "twitter:card"),
    title: metaContent(html, "twitter:title"),
    description: metaContent(html, "twitter:description"),
    image: metaContent(html, "twitter:image"),
  };
  const robotsMeta = metaContent(html, "robots");
  const noindex = /noindex/i.test(robotsMeta ?? "");
  const imgsMissingAlt = (html.match(/<img(?![^>]*\balt=)[^>]*>/gi) ?? []).length;
  const landmarks = {
    main: /<main[\s>]/i.test(html),
    nav: /<nav[\s>]/i.test(html),
    footer: /<footer[\s>]/i.test(html),
  };

  const scoreParts = [
    title ? 1 : 0,
    description ? 1 : 0,
    canonical ? 1 : 0,
    og.title && og.description && og.image ? 1 : 0,
    twitter.card && twitter.title ? 1 : 0,
    jsonLd.length > 0 ? 1 : 0,
    h1s.length === 1 ? 1 : 0,
    lang === "en-AU" ? 1 : 0,
    !noindex ? 1 : 0,
  ];
  const score = Math.round((scoreParts.reduce((a, b) => a + b, 0) / scoreParts.length) * 100);

  return {
    path,
    score,
    title,
    description: description?.slice(0, 120) ?? null,
    canonical,
    lang,
    h1Count: h1s.length,
    h1Sample: h1s[0] ?? null,
    jsonLdCount: jsonLd.length,
    og,
    twitter,
    noindex,
    imgsMissingAlt,
    landmarks,
  };
}

async function headStatus(url) {
  try {
    const res = await fetch(url, { method: "HEAD", redirect: "follow" });
    return res.status;
  } catch {
    return 0;
  }
}

async function fetchText(path) {
  const res = await fetch(`${base}${path}`, {
    headers: { Accept: "text/html,application/xml,text/plain,*/*" },
  });
  const text = await res.text();
  return { status: res.status, text, contentType: res.headers.get("content-type") };
}

async function main() {
  const results = [];
  for (const path of routes) {
    const { status, text, contentType } = await fetchText(path);
    if (path.endsWith(".xml") || path.endsWith(".txt")) {
      results.push({
        path,
        httpStatus: status,
        contentType,
        valid: path.includes("sitemap")
          ? text.includes("<urlset") && text.includes("<loc>")
          : text.toLowerCase().includes("user-agent"),
        bodyPreview: text.slice(0, 200),
      });
      continue;
    }
    results.push({ ...auditHtml(path, text), httpStatus: status });
  }

  const ogImageUrl = results.find((r) => r.og?.image)?.og?.image ?? `${base}/og-image.png`;
  const ogImageStatus = await headStatus(ogImageUrl);
  const staticOgStatus = await headStatus(`${base}/og-image.png`);

  const summary = {
    base,
    auditedAt: new Date().toISOString(),
    routes: results,
    ogImageUrl,
    ogImageHttpStatus: ogImageStatus,
    staticOgImageHttpStatus: staticOgStatus,
  };

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
