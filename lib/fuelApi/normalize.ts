export const CANONICAL_FUEL_TYPES = [
  "E10",
  "U91",
  "P95",
  "P98",
  "DL",
  "PDL",
  "LPG",
  "E85",
  "B20",
  "EV",
] as const;

export type CanonicalFuelType = (typeof CANONICAL_FUEL_TYPES)[number];

const CANONICAL_SET = new Set<string>(CANONICAL_FUEL_TYPES);

const NSW_TAS_CODES: Record<string, CanonicalFuelType> = {
  E10: "E10",
  U91: "U91",
  P95: "P95",
  P98: "P98",
  DL: "DL",
  PDL: "PDL",
  LPG: "LPG",
  E85: "E85",
  B20: "B20",
  EV: "EV",
};

const VIC_CODES: Record<string, CanonicalFuelType> = {
  E10: "E10",
  U91: "U91",
  P95: "P95",
  P98: "P98",
  DSL: "DL",
  PDSL: "PDL",
  DL: "DL",
  PDL: "PDL",
  LPG: "LPG",
  E85: "E85",
  B20: "B20",
};

const WA_CODES: Record<string, CanonicalFuelType> = {
  ULP: "U91",
  "UNLEADED PETROL": "U91",
  "UNLEADED": "U91",
  PULP: "P95",
  "PREMIUM UNLEADED": "P95",
  "98 RON": "P98",
  "RON 98": "P98",
  DIESEL: "DL",
  "BRAND DIESEL": "PDL",
  "PREMIUM DIESEL": "PDL",
  LPG: "LPG",
  E85: "E85",
  B20: "B20",
  "B20 DIESEL": "B20",
  "BIODIESEL 20": "B20",
};

const WA_PRODUCT_IDS: Record<number, CanonicalFuelType> = {
  1: "U91",
  2: "P95",
  4: "DL",
  5: "LPG",
  6: "P98",
  7: "B20",
  10: "E85",
  11: "PDL",
};

const INFORMED_SOURCES_FUEL_IDS: Record<number, CanonicalFuelType> = {
  2: "U91",
  3: "DL",
  4: "LPG",
  5: "P95",
  6: "P98",
  8: "P98",
  11: "E85",
  12: "E10",
  13: "E85",
  14: "PDL",
  19: "PDL",
  21: "B20",
};

const NAME_ALIASES: Record<string, CanonicalFuelType> = {
  ...NSW_TAS_CODES,
  ...VIC_CODES,
  ...WA_CODES,
  E10: "E10",
  "ETHANOL 94": "E10",
  "ETHANOL 10": "E10",
  "UNLEADED 91": "U91",
  "PREMIUM 95": "P95",
  "PREMIUM UNLEADED 95": "P95",
  "PREMIUM 98": "P98",
  "PREMIUM UNLEADED 98": "P98",
  "DIESEL": "DL",
  "PREMIUM DIESEL": "PDL",
  "BRAND DIESEL": "PDL",
  LPG: "LPG",
  AUTOGAS: "LPG",
  E85: "E85",
  B20: "B20",
  EV: "EV",
};

function cleanCode(value: string): string {
  return value.trim().toUpperCase().replaceAll("_", " ").replaceAll("-", " ");
}

export function isCanonicalFuelType(value: string): value is CanonicalFuelType {
  return CANONICAL_SET.has(value);
}

export function normalizeFuelType(
  raw: string | number,
  source?: "nsw" | "tas" | "wa" | "vic" | "qld" | "sa" | "nt",
): CanonicalFuelType | null {
  if (typeof raw === "number" || /^\d+$/.test(String(raw).trim())) {
    const id = Number(raw);
    if (source === "wa") {
      return WA_PRODUCT_IDS[id] ?? null;
    }
    return INFORMED_SOURCES_FUEL_IDS[id] ?? WA_PRODUCT_IDS[id] ?? null;
  }

  const code = cleanCode(String(raw));
  if (!code) {
    return null;
  }

  if (source === "vic") {
    return VIC_CODES[code] ?? NAME_ALIASES[code] ?? null;
  }
  if (source === "wa") {
    return WA_CODES[code] ?? NAME_ALIASES[code] ?? null;
  }
  if (source === "nsw" || source === "tas") {
    return NSW_TAS_CODES[code] ?? NAME_ALIASES[code] ?? null;
  }

  return NAME_ALIASES[code] ?? (isCanonicalFuelType(code) ? code : null);
}

export function normalizeWaProductId(productId: number): CanonicalFuelType | null {
  return WA_PRODUCT_IDS[productId] ?? null;
}

export function informedSourcesPriceToCents(rawPrice: number): number | null {
  if (!Number.isFinite(rawPrice) || rawPrice <= 0 || rawPrice >= 9999) {
    return null;
  }
  return Math.round((rawPrice / 10) * 10) / 10;
}

export function centsPrice(rawPrice: number): number | null {
  if (!Number.isFinite(rawPrice) || rawPrice <= 0) {
    return null;
  }
  return rawPrice;
}

export function namespacedStationCode(
  state: string,
  externalId: string,
): string {
  const normalizedState = state.trim().toUpperCase();
  if (normalizedState === "NSW" || normalizedState === "ACT") {
    return externalId;
  }
  return `${normalizedState}:${externalId}`;
}
