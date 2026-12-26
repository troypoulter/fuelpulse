export const BRAND_IDS = [
  "ampol",
  "eg-ampol",
  "bp",
  "shell",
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
  return BRAND_LABEL[resolveBrandId(brand, name)];
}

export function brandLogoSrc(brand: string | null | undefined, name?: string | null): string {
  const id = resolveBrandId(brand, name);
  return `/brands/${BRAND_LOGO_FILE[id]}`;
}

export function brandLogoFiles(): string[] {
  return BRAND_IDS.map((id) => `/brands/${BRAND_LOGO_FILE[id]}`);
}
