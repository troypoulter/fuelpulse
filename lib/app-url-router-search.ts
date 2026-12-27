import {
  stripSearchParams,
  type SearchMiddleware,
} from "@tanstack/react-router";
import {
  DEFAULT_APP_URL_STATE,
  parseAppUrlSearch,
  serializeAppUrlSearch,
  type AppUrlState,
} from "./url-state";

const stripAppUrlDefaults: SearchMiddleware<AppUrlState> =
  stripSearchParams(DEFAULT_APP_URL_STATE);

/** Drops unknown keys and normalises aliases to canonical param names. */
const normalizeAppUrlSearch: SearchMiddleware<AppUrlState> = ({ search, next }) => {
  const parsed = parseAppUrlSearch(search);
  const canonical = appUrlStateToNavigateSearch(parsed);
  return next(canonical as unknown as AppUrlState);
};

/** Validated search for the router (canonical keys only; drops invalid viewport). */
export function validateAppUrlSearch(
  search: Record<string, unknown>,
): AppUrlState {
  const parsed = parseAppUrlSearch(search);
  return parseAppUrlSearch(
    appUrlStateToNavigateSearch(parsed) as Record<string, unknown>,
  );
}

/** TanStack Router search options shared by `/`, `/search`, and `/stations/$slug`. */
export const appUrlRouteSearchConfig = {
  validateSearch: validateAppUrlSearch,
  search: {
    middlewares: [normalizeAppUrlSearch, stripAppUrlDefaults],
  },
};

export function stringifyAppUrlLocationSearch(
  search: Record<string, unknown>,
): string {
  const state = parseAppUrlSearch(search);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(serializeAppUrlSearch(state))) {
    if (value !== undefined) params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function appUrlStateToNavigateSearch(
  state: AppUrlState,
  options?: { preserveViewport?: boolean },
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(serializeAppUrlSearch(state))) {
    if (value !== undefined) out[key] = value;
  }
  if (
    options?.preserveViewport &&
    state.lat !== undefined &&
    state.lng !== undefined
  ) {
    out.lat = state.lat;
    out.lng = state.lng;
    if (state.z !== undefined) out.z = state.z;
  }
  return out;
}

export function canonicalAppSearch(
  search: Record<string, unknown>,
): Record<string, string | number> {
  return appUrlStateToNavigateSearch(parseAppUrlSearch(search));
}

export function shareUrlForPath(
  pathname: string,
  search: Record<string, unknown>,
): string {
  if (typeof window === "undefined") return pathname;
  const qs = stringifyAppUrlLocationSearch(search);
  return `${window.location.origin}${pathname}${qs}`;
}