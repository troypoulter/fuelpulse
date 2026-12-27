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

/** TanStack Router search options shared by `/` and `/search`. */
export const appUrlRouteSearchConfig = {
  validateSearch: parseAppUrlSearch,
  search: {
    middlewares: [stripAppUrlDefaults],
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
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(serializeAppUrlSearch(state))) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}