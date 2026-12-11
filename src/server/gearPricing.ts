// Gear Studio pricing. Sponsors pay MutualPool's price per unit; MutualPool
// pays Fourthwall's cost when it places the order. The two are kept apart:
// Fourthwall's cost never reaches the sponsor's browser.
//
//   cost per unit  = Admin > Fourthwall setup "Our cost / unit" for the gear,
//                    else ESTIMATED_UNIT_COST_USD below.
//   sponsor price  = Admin > Fourthwall setup "Sponsor price / unit" if set,
//                    else cost x (1 + GEAR_MARKUP), rounded up to whole dollars.
//
// Shipping and fulfillment are charged by Fourthwall per order, so the order
// screen compares Fourthwall's full price with what the sponsor pays.
import type { FourthwallGearSetup, GearDesignOrder, GearProductType } from '../types';

/** 50% on top of Fourthwall's cost unless an admin sets a price. */
export const GEAR_MARKUP = 0.5;

/** Rough Fourthwall cost per unit before a product is chosen in Fourthwall setup. */
export const ESTIMATED_UNIT_COST_USD: Record<GearProductType, number> = {
  WINDBREAKER: 38,
  HOODIE: 34,
  DELIVERY_BAG: 48,
  FLEET_POLO: 22,
  COURIER_CAP: 16,
};

const cents = (n: number) => Math.round(n * 100) / 100;
const positive = (n: unknown): number | null => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? cents(n) : null);

export function gearUnitCost(type: GearProductType, setup?: Pick<FourthwallGearSetup, 'unitCostUsd'> | null): number {
  return positive(setup?.unitCostUsd) ?? ESTIMATED_UNIT_COST_USD[type] ?? 0;
}

export function markedUpPrice(costUsd: number): number {
  return Math.ceil(cents(costUsd * (1 + GEAR_MARKUP)));
}

export function gearUnitPrice(type: GearProductType, setup?: Pick<FourthwallGearSetup, 'unitCostUsd' | 'sponsorPriceUsd'> | null): number {
  return positive(setup?.sponsorPriceUsd) ?? markedUpPrice(gearUnitCost(type, setup));
}

/** Sponsor price per unit for every gear type (what Gear Studio shows). */
export function gearPrices(types: GearProductType[], setups: FourthwallGearSetup[]): Record<string, number> {
  return Object.fromEntries(types.map(t => [t, gearUnitPrice(t, setups.find(s => s.id === t))]));
}

/**
 * Fourthwall's cost per unit from a product template: the dearest available
 * size of the colors in use (bigger sizes cost more), or null if Fourthwall
 * gave no prices.
 */
export function templateUnitCost(
  template: { colorVariants?: Array<{ color: { name: string }; available: boolean; sizeVariants: Array<{ available: boolean; price?: { value?: number; amount?: number } | null }> }> },
  colorNames?: string[],
): number | null {
  const wanted = colorNames?.length ? new Set(colorNames) : null;
  let max = 0;
  for (const cv of template.colorVariants || []) {
    if (!cv.available || (wanted && !wanted.has(cv.color.name))) continue;
    for (const sv of cv.sizeVariants || []) {
      const p = Number(sv.price?.value ?? sv.price?.amount ?? 0);
      if (sv.available && Number.isFinite(p) && p > max) max = p;
    }
  }
  return max > 0 ? cents(max) : null;
}

/** What the sponsor pays for `units` of a design against Fourthwall's price for the order. */
export function orderMargin(design: Pick<GearDesignOrder, 'unitCostUsd'>, units: number, fourthwallTotalUsd: number) {
  const sponsorTotalUsd = cents((Number(design.unitCostUsd) || 0) * units);
  const marginUsd = cents(sponsorTotalUsd - fourthwallTotalUsd);
  return {
    sponsorUnitUsd: cents(Number(design.unitCostUsd) || 0),
    sponsorTotalUsd,
    marginUsd,
    marginPct: sponsorTotalUsd > 0 ? Math.round((marginUsd / sponsorTotalUsd) * 1000) / 10 : 0,
  };
}

/** Admin input for a price: a positive amount up to $1,000, null/'' to clear, undefined = unchanged. */
export function parsePriceInput(v: unknown): number | null | undefined | 'invalid' {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 1000) return 'invalid';
  return cents(n);
}
