/** Parse `/stations/:slug` id segment; rejects `12abc`, `12.3`, empty. */
export function parseStationSlugParam(slug: string): number | null {
  const trimmed = slug.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const id = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return id;
}

export function hasSameOriginReferrer(): boolean {
  if (typeof document === "undefined" || !document.referrer) return false;
  try {
    return new URL(document.referrer).origin === window.location.origin;
  } catch {
    return false;
  }
}

/** Cold-open `/stations/:id`: make browser Back land on the parent search URL. */
export function seedStationPageHistory(parentHref: string): void {
  if (typeof window === "undefined") return;
  if (hasSameOriginReferrer()) return;
  if (window.history.length > 1) return;
  const current = `${window.location.pathname}${window.location.search}`;
  if (current === parentHref) return;
  window.history.replaceState(window.history.state, "", parentHref);
  window.history.pushState(window.history.state, "", current);
}