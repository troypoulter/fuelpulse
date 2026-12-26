import { resolveBrandId, type BrandId } from "./brands";

export type DiscountPresetId = "woolworths" | "motoring" | "flybuys";

export type BrandDiscount = {
  centsPerLitre?: number;
  percent?: number;
};

export type DiscountSettings = {
  enabled: boolean;
  presets: DiscountPresetId[];
  customByBrand: Partial<Record<BrandId, BrandDiscount>>;
};

export const DEFAULT_DISCOUNTS: DiscountSettings = {
  enabled: false,
  presets: [],
  customByBrand: {},
};

export const DISCOUNT_PRESETS: Array<{
  id: DiscountPresetId;
  label: string;
  detail: string;
  centsPerLitre: number;
  brands: BrandId[];
}> = [
  {
    id: "woolworths",
    label: "Everyday Rewards / Woolworths 4c/L",
    detail: "EG Ampol",
    centsPerLitre: 4,
    brands: ["eg-ampol"],
  },
  {
    id: "motoring",
    label: "NRMA / RACV / RACQ / RAA 4c/L",
    detail: "Ampol, EG Ampol, Caltex, Coles Express, Reddy Express",
    centsPerLitre: 4,
    brands: ["ampol", "eg-ampol", "coles", "reddy", "caltex"],
  },
  {
    id: "flybuys",
    label: "Coles / Flybuys 4c/L",
    detail: "Shell, Reddy Express, Coles Express",
    centsPerLitre: 4,
    brands: ["shell", "coles", "reddy"],
  },
];

export function discountForBrand(
  settings: DiscountSettings | null | undefined,
  brand: string,
  name?: string,
): BrandDiscount {
  if (!settings?.enabled) return {};
  const brandId = resolveBrandId(brand, name);
  let cents = 0;
  let percent = 0;

  for (const preset of DISCOUNT_PRESETS) {
    if (settings.presets.includes(preset.id) && preset.brands.includes(brandId)) {
      cents = Math.max(cents, preset.centsPerLitre);
    }
  }

  const custom = settings.customByBrand[brandId];
  if (custom?.centsPerLitre) cents = Math.max(cents, custom.centsPerLitre);
  if (custom?.percent) percent = Math.max(percent, custom.percent);

  return {
    centsPerLitre: cents || undefined,
    percent: percent || undefined,
  };
}

export function applyDiscount(pumpPrice: number, discount: BrandDiscount): number {
  let next = pumpPrice;
  if (discount.percent) {
    next = next * (1 - discount.percent / 100);
  }
  if (discount.centsPerLitre) {
    next -= discount.centsPerLitre;
  }
  return Math.max(0, Math.round(next * 10) / 10);
}

export function netPriceForStation(
  pumpPrice: number,
  settings: DiscountSettings | null | undefined,
  brand: string,
  name?: string,
): { pump: number; net: number; discount: BrandDiscount; saved: number } {
  const discount = discountForBrand(settings, brand, name);
  const net = applyDiscount(pumpPrice, discount);
  return {
    pump: pumpPrice,
    net,
    discount,
    saved: Math.round((pumpPrice - net) * 10) / 10,
  };
}

export function discountsActive(settings: DiscountSettings | null | undefined): boolean {
  if (!settings?.enabled) return false;
  if (settings.presets.length > 0) return true;
  return Object.values(settings.customByBrand).some(
    (row) => Boolean(row?.centsPerLitre || row?.percent),
  );
}

export function formatDiscountBreakdown(discount: BrandDiscount): string | null {
  const parts: string[] = [];
  if (discount.centsPerLitre) parts.push(`${discount.centsPerLitre.toFixed(0)}c/L`);
  if (discount.percent) parts.push(`${discount.percent}%`);
  return parts.length ? parts.join(" + ") : null;
}
