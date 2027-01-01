// Which apparel advertisers can choose (shared by the client and the server).
//
// Gear is offered only if Fourthwall can make it WITH MutualPool's sleeve:
// "Advertise with us", the QR code and both logos are printed on every garment,
// so the product needs a printed (not embroidered) left sleeve area.
//
// Once an admin has chosen a Fourthwall product for a gear type, that product
// decides. Until then the list below is used: it was checked against
// Fourthwall's own catalog on 2027-01-01. At that time Fourthwall had no
// jacket, backpack or cap with room for the sleeve print, so those are left out.
import type { FourthwallGearSetup, GearCatalogItem, GearColor, GearProductType } from '../types';

export const CHECKED_FOURTHWALL_GEAR: Partial<Record<GearProductType, GearColor[]>> = {
  HOODIE: ['BLACK', 'NAVY', 'STEALTH_CHARCOAL'],
  FLEET_POLO: ['NAVY', 'BLACK', 'WHITE'],
};

export type GearAvailability = Partial<Record<GearProductType, GearColor[]>>;

/** Why this product can't carry MutualPool's sleeve print, or null. */
export function sleevePrintProblem(setup: Pick<FourthwallGearSetup, 'zoneRegions' | 'regions' | 'templateName'>): string | null {
  const key = setup.zoneRegions.LEFT_SLEEVE;
  if (!key) return `"${setup.templateName}" has no left sleeve print area chosen, so "Advertise with us" and the logos can't be printed.`;
  const region = setup.regions.find(r => r.region === key);
  if (!/sleeve|wrist|\barm/i.test(`${key.replace(/[_-]/g, ' ')} ${region?.name || ''}`)) return `The left sleeve print on "${setup.templateName}" points at "${region?.name || key}", which isn't a sleeve.`;
  if (/EMBROIDER/i.test(region?.method || '')) return `The sleeve of "${setup.templateName}" is embroidered. The QR code and logos need a printed (DTG or DTF) sleeve.`;
  return null;
}

/** Why a gear type isn't offered to advertisers, or null when it is. */
export function gearOfferProblem(item: GearCatalogItem, setup: FourthwallGearSetup | null | undefined): string | null {
  if (!setup) return CHECKED_FOURTHWALL_GEAR[item.type]?.length ? null : 'Fourthwall had no product for this with a printed left sleeve when last checked. Choose one here if that changes.';
  return sleevePrintProblem(setup) || (item.availableColors.some(c => setup.colorMap[c]) ? null : `None of our colors are matched to a color of "${setup.templateName}".`);
}

/** Every gear type and color advertisers can choose. */
export function gearAvailability(catalog: GearCatalogItem[], setups: FourthwallGearSetup[]): GearAvailability {
  const out: GearAvailability = {};
  for (const item of catalog) {
    const setup = setups.find(s => s.id === item.type);
    if (gearOfferProblem(item, setup)) continue;
    out[item.type] = item.availableColors.filter(c => (setup ? setup.colorMap[c] : CHECKED_FOURTHWALL_GEAR[item.type]!.includes(c)));
  }
  return out;
}
