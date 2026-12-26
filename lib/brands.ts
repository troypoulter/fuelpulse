export const BRAND_IDS = [
  "ampol",
  "eg-ampol",
  "bp",
  "shell",
  "coles",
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
  "atlas",
  "independent",
] as const;

export type BrandId = (typeof BRAND_IDS)[number];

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
  if (/\b(coles express|reddy express|coles|reddy)\b/.test(haystack)) return "coles";
  if (/\b(ampol|caltex|foodary)\b/.test(haystack)) return "ampol";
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
  if (/\batlas\b/.test(haystack)) return "atlas";
  return "independent";
}

const BRAND_LABEL: Record<BrandId, string> = {
  ampol: "Ampol",
  "eg-ampol": "EG Ampol",
  bp: "BP",
  shell: "Shell",
  coles: "Coles Express",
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
  atlas: "Atlas",
  independent: "Independent",
};

export function brandLabel(brand: string | null | undefined, name?: string | null): string {
  return BRAND_LABEL[resolveBrandId(brand, name)];
}

function svg(body: string, background: string): string {
  return `<svg viewBox="0 0 32 32" width="16" height="16" aria-hidden="true" focusable="false"><rect width="32" height="32" rx="8" fill="${background}"/>${body}</svg>`;
}

export function brandLogoMarkup(brand: string | null | undefined, name?: string | null): string {
  const id = resolveBrandId(brand, name);
  switch (id) {
    case "ampol":
      return svg(
        `<path d="M16 5.5 26 16 16 26.5 6 16 16 5.5Z" fill="#e10600"/><path d="M16 10 21.5 16 16 22 10.5 16 16 10Z" fill="#fff"/>`,
        "#0b3d91",
      );
    case "eg-ampol":
      return svg(
        `<path d="M16 6 25 16 16 26 7 16 16 6Z" fill="#e10600"/><text x="16" y="19" text-anchor="middle" font-size="8" font-family="Arial,sans-serif" font-weight="700" fill="#fff">EG</text>`,
        "#0b3d91",
      );
    case "bp":
      return svg(
        `<circle cx="16" cy="16" r="9" fill="#fff"/><path d="M16 8.5c2.8 2.2 4.4 4.6 4.4 7.5S18.8 21.3 16 23.5C13.2 21.3 11.6 18.9 11.6 16S13.2 10.7 16 8.5Z" fill="#009a44"/><circle cx="16" cy="16" r="2.2" fill="#ffd100"/>`,
        "#007a33",
      );
    case "shell":
      return svg(
        `<path d="M16 6c5 0 9 4.4 9 10.2 0 2.4-.8 4.4-2.2 6.1L16 26l-6.8-3.7C7.8 20.6 7 18.6 7 16.2 7 10.4 11 6 16 6Z" fill="#fbce07"/><path d="M16 8.2c3.4 0 6.2 3.1 6.2 7.2 0 1.6-.5 3-1.4 4.2L16 22.4l-4.8-2.8c-.9-1.2-1.4-2.6-1.4-4.2 0-4.1 2.8-7.2 6.2-7.2Z" fill="#e31c23"/>`,
        "#dd1d21",
      );
    case "coles":
      return svg(
        `<circle cx="16" cy="16" r="9" fill="#fff"/><path d="M16 9.2c3.8 0 6.8 3 6.8 6.8S19.8 22.8 16 22.8 9.2 19.8 9.2 16 12.2 9.2 16 9.2Zm0 2.4A4.4 4.4 0 1 0 16 20.4 4.4 4.4 0 0 0 16 11.6Z" fill="#e01a22"/>`,
        "#e01a22",
      );
    case "seven-eleven":
      return svg(
        `<rect x="6" y="8" width="20" height="4.2" rx="1" fill="#f47920"/><rect x="6" y="13.9" width="20" height="4.2" rx="1" fill="#fff"/><rect x="6" y="19.8" width="20" height="4.2" rx="1" fill="#007a53"/>`,
        "#007a53",
      );
    case "united":
      return svg(
        `<path d="M9 8h4.2v9.2c0 2.2 1.2 3.4 2.8 3.4s2.8-1.2 2.8-3.4V8H23v9.4c0 4.4-2.8 7.1-7 7.1s-7-2.7-7-7.1V8Z" fill="#fff"/>`,
        "#0057b8",
      );
    case "metro":
      return svg(
        `<path d="M7 23V9h4.2l4.8 8.2L20.8 9H25v14h-3.6v-8.2L17.2 23h-2.4l-4.2-8.2V23H7Z" fill="#fff"/>`,
        "#d71920",
      );
    case "liberty":
      return svg(
        `<path d="M16 6.5 18.4 13H25l-5.3 4 2 6.5L16 19.8 10.3 23.5l2-6.5L7 13h6.6L16 6.5Z" fill="#fff"/>`,
        "#c8102e",
      );
    case "budget":
      return svg(
        `<rect x="8" y="9" width="16" height="14" rx="2" fill="#fff"/><path d="M11 13h10v2H11zm0 4h7v2h-7z" fill="#f15a22"/>`,
        "#f15a22",
      );
    case "speedway":
      return svg(
        `<path d="M7 20.5 16 7l9 13.5h-4.1L16 13.2 11.1 20.5H7Z" fill="#fff"/>`,
        "#e10600",
      );
    case "costco":
      return svg(
        `<rect x="7" y="10" width="18" height="12" rx="2" fill="#fff"/><path d="M10 16h12" stroke="#e31837" stroke-width="2.4"/>`,
        "#005daa",
      );
    case "mobil":
      return svg(
        `<circle cx="16" cy="16" r="8.5" fill="#fff"/><path d="M10 18.5 13.2 12h2.1L16 15.2 16.7 12h2.1L22 18.5h-2.3l-.6-1.8h-2.2l-.6 1.8H10Z" fill="#e31c23"/>`,
        "#003da5",
      );
    case "puma":
      return svg(
        `<path d="M8 20c3.4-1 5.2-3.4 6.2-6.8 1.8 2.2 4.2 3.6 7.8 4.2-2.6 2.8-6.2 4.4-10.2 4.1C10.2 21.3 8.8 20.8 8 20Z" fill="#fff"/>`,
        "#111827",
      );
    case "pearl":
      return svg(
        `<circle cx="16" cy="16" r="7.5" fill="#f8fafc"/><circle cx="13.5" cy="13.5" r="2" fill="#fff"/>`,
        "#0f766e",
      );
    case "vibe":
      return svg(
        `<path d="M8 22 16 8l8 14h-3.4L16 13.4 11.4 22H8Z" fill="#fff"/>`,
        "#7c3aed",
      );
    case "atlas":
      return svg(
        `<circle cx="16" cy="16" r="8" fill="none" stroke="#fff" stroke-width="2"/><path d="M16 8v16M8 16h16" stroke="#fff" stroke-width="2"/>`,
        "#1d4ed8",
      );
    default:
      return svg(
        `<path d="M11 22V12.5A2.5 2.5 0 0 1 13.5 10h5A2.5 2.5 0 0 1 21 12.5V22" fill="none" stroke="#fff" stroke-width="2"/><path d="M10 22h12" stroke="#fff" stroke-width="2"/>`,
        "#475569",
      );
  }
}
