export const BRAND_IDS = [
  "ampol",
  "eg-ampol",
  "bp",
  "shell",
  "otr",
  "coles",
  "reddy",
  "seven-eleven",
  "united",
  "metro",
  "liberty",
  "budget",
  "speedway",
  "costco",
  "mobil",
  "puma",
  "pearl",
  "vibe",
  "caltex",
  "enhance",
  "westside",
  "woolworths",
  "everyday",
  "independent",
] as const;

export type BrandId = (typeof BRAND_IDS)[number];

const BRAND_LOGO_FILE: Record<BrandId, string> = {
  ampol: "ampol.svg",
  "eg-ampol": "eg-ampol.svg",
  bp: "bp.svg",
  shell: "shell.svg",
  otr: "otr.svg",
  coles: "coles.svg",
  reddy: "reddy.png",
  "seven-eleven": "seven-eleven.svg",
  united: "united.png",
  metro: "metro.png",
  liberty: "liberty.png",
  budget: "budget.png",
  speedway: "speedway.png",
  costco: "costco.png",
  mobil: "mobil.svg",
  puma: "puma.svg",
  pearl: "pearl.png",
  vibe: "vibe.svg",
  caltex: "caltex.svg",
  enhance: "enhance.png",
  westside: "westside.png",
  woolworths: "woolworths.svg",
  everyday: "everyday.svg",
  independent: "independent.svg",
};

export function normalizeBrandName(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveBrandId(brand: string | null | undefined, name?: string | null): BrandId {
  const haystack = `${normalizeBrandName(brand)} ${normalizeBrandName(name)}`.trim();
  if (!haystack) return "independent";

  if (/\beg\b.*\bampol\b|\bampol\b.*\beg\b/.test(haystack)) return "eg-ampol";
  if (/\b(7 eleven|7eleven|seven eleven)\b/.test(haystack)) return "seven-eleven";
  if (/\breddy\b/.test(haystack)) return "reddy";
  if (/\bcoles\b/.test(haystack)) return "coles";
  if (/\bcaltex\b/.test(haystack)) return "caltex";
  if (/\b(ampol|foodary)\b/.test(haystack)) return "ampol";
  if (/\bbp\b/.test(haystack)) return "bp";
  // OTR sites are often still tagged with leftover Shell naming.
  if (/\botr\b|\bon the run\b/.test(haystack)) return "otr";
  if (/\bshell\b/.test(haystack)) return "shell";
  if (/\bunited\b/.test(haystack)) return "united";
  if (/\bmetro\b/.test(haystack)) return "metro";
  if (/\bliberty\b/.test(haystack)) return "liberty";
  if (/\bbudget\b/.test(haystack)) return "budget";
  if (/\bspeedway\b/.test(haystack)) return "speedway";
  if (/\bcostco\b/.test(haystack)) return "costco";
  if (/\bmobil\b/.test(haystack)) return "mobil";
  if (/\bpuma\b/.test(haystack)) return "puma";
  if (/\bpearl\b/.test(haystack)) return "pearl";
  if (/\bvibe\b/.test(haystack)) return "vibe";
  if (/\benhance\b/.test(haystack)) return "enhance";
  if (/\bwestside\b/.test(haystack)) return "westside";
  if (/\beveryday\b/.test(haystack)) return "everyday";
  if (/\bwoolworths\b/.test(haystack)) return "woolworths";
  return "independent";
}

const BRAND_LABEL: Record<BrandId, string> = {
  ampol: "Ampol",
  "eg-ampol": "EG Ampol",
  bp: "BP",
  shell: "Shell",
  otr: "OTR",
  coles: "Coles Express",
  reddy: "Reddy Express",
  "seven-eleven": "7-Eleven",
  united: "United",
  metro: "Metro",
  liberty: "Liberty",
  budget: "Budget",
  speedway: "Speedway",
  costco: "Costco",
  mobil: "Mobil",
  puma: "Puma",
  pearl: "Pearl Energy",
  vibe: "Vibe",
  caltex: "Caltex",
  enhance: "Enhance",
  westside: "Westside",
  woolworths: "Woolworths",
  everyday: "Everyday",
  independent: "Independent",
};

export function brandLabel(brand: string | null | undefined, name?: string | null): string {
  const id = resolveBrandId(brand, name);
  if (id !== "independent") return BRAND_LABEL[id];
  const raw = (brand ?? "").trim();
  if (raw && normalizeBrandName(raw) !== "independent") return raw;
  return "Independent";
}

export function brandLogoSrc(brand: string | null | undefined, name?: string | null): string {
  const id = resolveBrandId(brand, name);
  return `/brands/${BRAND_LOGO_FILE[id]}`;
}

export function brandLogoFiles(): string[] {
  return BRAND_IDS.map((id) => `/brands/${BRAND_LOGO_FILE[id]}`);
}

const STATION_NAME_ACRONYMS = new Set([
  "BP",
  "OTR",
  "EG",
  "NSW",
  "ACT",
  "WA",
  "TAS",
  "SA",
  "QLD",
  "VIC",
  "NT",
  "CBD",
  "LPG",
  "EV",
  "E10",
  "ULP",
  "PULP",
  "HQ",
  "USA",
  "24/7",
]);

const STATION_NAME_SMALL_WORDS = new Set(["and", "of", "the", "at", "on"]);

function lettersOf(value: string): string {
  return value.replace(/[^A-Za-z]/g, "");
}

function isAllCapsLetters(value: string): boolean {
  const letters = lettersOf(value);
  return letters.length > 0 && letters === letters.toUpperCase() && /[A-Z]/.test(letters);
}

function isShoutyToken(token: string): boolean {
  const letters = lettersOf(token);
  return letters.length > 1 && letters === letters.toUpperCase();
}

function formatStationToken(token: string, index: number): string {
  if (!token) return token;
  const upper = token.toUpperCase();
  if (STATION_NAME_ACRONYMS.has(upper)) return upper;
  if (/^M\d+$/i.test(token)) return upper;
  if (/^7-?ELEVEN$/i.test(token)) return "7-Eleven";
  if (/^\d/.test(token) && /[A-Za-z]/.test(token) === false) return token;

  const lower = token.toLowerCase();
  if (index > 0 && STATION_NAME_SMALL_WORDS.has(lower)) return lower;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function formatNameParts(value: string, rewriteToken: (token: string, index: number) => string): string {
  return value
    .split(/(\s+|\/)/)
    .map((part, index) => {
      if (/^\s+$/.test(part) || part === "/") return part;
      if (part.includes("-")) {
        return part
          .split("-")
          .map((piece, pieceIndex) => rewriteToken(piece, index + pieceIndex))
          .join("-");
      }
      return rewriteToken(part, index);
    })
    .join("");
}

export function formatStationName(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim().replace(/\s+/g, " ");
  if (!trimmed) return "";

  if (isAllCapsLetters(trimmed)) {
    return formatNameParts(trimmed, formatStationToken);
  }

  return formatNameParts(trimmed, (token, index) =>
    isShoutyToken(token) ? formatStationToken(token, index) : token,
  );
}

const ADDRESS_PRESERVED = new Set([
  ...STATION_NAME_ACRONYMS,
  "CNR",
]);

function formatAddressToken(token: string): string {
  if (!token) return token;
  const comma = token.endsWith(",") ? "," : "";
  const core = comma ? token.slice(0, -1) : token;
  if (!core) return token;

  const upper = core.toUpperCase();
  if (ADDRESS_PRESERVED.has(upper) || upper === "CNR") {
    return `${upper === "CNR" ? "Cnr" : upper}${comma}`;
  }
  if (/^[MA]\d+$/i.test(core)) return `${upper}${comma}`;
  if (/^\d+[A-Z]?$/i.test(core) && /[A-Za-z]/.test(core) === false) return `${core}${comma}`;
  if (/^\d{4}$/.test(core)) return `${core}${comma}`;
  if (/^\d/.test(core) && /[A-Za-z]/.test(core) === false) return `${core}${comma}`;

  if (!isShoutyToken(core) && !isAllCapsLetters(core)) return token;

  if (core.includes("-")) {
    return `${core
      .split("-")
      .map((piece) => formatAddressToken(piece))
      .join("-")}${comma}`;
  }

  const lower = core.toLowerCase();
  return `${lower.charAt(0).toUpperCase()}${lower.slice(1)}${comma}`;
}

export function formatStationAddress(address: string | null | undefined): string {
  const trimmed = (address ?? "").trim().replace(/\s+/g, " ");
  if (!trimmed) return "";
  return trimmed
    .split(/(\s+)/)
    .map((part) => (/^\s+$/.test(part) ? part : formatAddressToken(part)))
    .join("");
}
