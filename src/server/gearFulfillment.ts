// Gear Studio -> Fourthwall: which Fourthwall product each gear type is printed
// on, the product created for an approved design, the order for it, and
// Fourthwall's order updates. HTTP calls go through FourthwallApi
// (src/server/fourthwallClient.ts); this file holds the rules.
import type { FourthwallGearSetup, GearCatalogItem, GearColor, GearDesignOrder, GearPrintZone } from '../types';
import {
  FOURTHWALL_EXTERNAL_SOURCE, FourthwallApiError, moneyValue,
  type FourthwallApi, type FwAddress, type FwExternalOrder, type FwExternalOrderRequest, type FwOrder, type FwProduct, type FwTemplateDetail,
} from './fourthwallClient';
import { sleevePrintProblem } from '../lib/gearOffer';
import { catalogZonePixels, renderZoneArtwork } from './gearArtwork';

// ---------------------------------------------------------------------------
// Setup: gear type -> Fourthwall product template, print areas and colors.

const ZONE_HINTS: Record<GearPrintZone, string[]> = {
  FRONT_CHEST: ['front', 'chest'],
  FRONT_FLAP: ['front'],
  CROWN: ['front', 'crown'],
  BACK_FULL: ['back'],
  LEFT_SLEEVE: ['left sleeve', 'sleeve left', 'left'],
  RIGHT_SLEEVE: ['right sleeve', 'sleeve right', 'right'],
};

// Matched by name only: a near-enough hex can still be the wrong color (navy
// vs. dark grey), and a wrong guess is worse than leaving it for the admin.
const COLOR_HINTS: Record<GearColor, string[]> = {
  BLACK: ['black'],
  NAVY: ['navy'],
  NEON_LIME: ['safety green', 'neon', 'lime', 'volt'],
  STEALTH_CHARCOAL: ['charcoal', 'dark grey', 'dark gray', 'graphite'],
  SAFETY_ORANGE: ['safety orange', 'orange'],
  WHITE: ['white'],
};

const regionKey = (a: { regionId?: string | null; name: string }) => (a.regionId || a.name);

// Best guess from the template; an admin can change any of it afterwards.
export function suggestSetup(item: GearCatalogItem, template: FwTemplateDetail): Omit<FourthwallGearSetup, 'updatedAt' | 'updatedBy'> {
  // Fourthwall can list one print area twice under different names (e.g.
  // "Back" and "Back Large" are both back_large_dtf); keep the first.
  const seen = new Set<string>();
  const areas = (template.customizableAreas || [])
    .filter(a => a.available !== false && a.supportsBackendRendering !== false)
    .filter(a => (seen.has(regionKey(a)) ? false : (seen.add(regionKey(a)), true)));
  const used = new Set<string>();
  const zoneRegions: Partial<Record<GearPrintZone, string>> = {};
  for (const z of item.supportedZones) {
    for (const hint of ZONE_HINTS[z.zone] || []) {
      const hit = areas.find(a => !used.has(regionKey(a)) && `${a.regionId || ''} ${a.name}`.toLowerCase().replace(/[_-]/g, ' ').includes(hint));
      if (hit) { zoneRegions[z.zone] = regionKey(hit); used.add(regionKey(hit)); break; }
    }
  }
  const colors = (template.colorVariants || []).filter(c => c.available);
  const colorMap: Partial<Record<GearColor, string>> = {};
  for (const c of item.availableColors) {
    const pick = COLOR_HINTS[c].map(w => colors.find(cv => cv.color.name.toLowerCase().includes(w))).find(Boolean);
    if (pick) colorMap[c] = pick.color.name;
  }
  const regionSizes: FourthwallGearSetup['regionSizes'] = {};
  for (const a of areas) {
    if (a.dimensions?.pixelsWidth && a.dimensions?.pixelsHeight) regionSizes[regionKey(a)] = { width: a.dimensions.pixelsWidth, height: a.dimensions.pixelsHeight };
  }
  return {
    id: item.type,
    templateId: template.productId,
    templateName: template.name,
    templateBrand: template.brand,
    minimumOrder: template.minimumOrdersNumber ?? undefined,
    regions: areas.map(a => ({ region: regionKey(a), name: a.name, ...(a.productionMethod ? { method: a.productionMethod } : {}) })),
    templateColors: colors.map(c => c.color.name),
    zoneRegions,
    regionSizes,
    colorMap,
  };
}

// Admin overrides are only accepted when they name something the template has.
export function applySetupOverrides(
  setup: Omit<FourthwallGearSetup, 'updatedAt' | 'updatedBy'>,
  overrides: { zoneRegions?: Record<string, unknown>; colorMap?: Record<string, unknown> },
  item: GearCatalogItem,
): string | null {
  const regionNames = new Set(setup.regions.map(r => r.region));
  for (const [zone, region] of Object.entries(overrides.zoneRegions || {})) {
    if (!item.supportedZones.some(z => z.zone === zone)) return `${item.name} has no ${zone} print zone.`;
    if (region === '' || region === null) { delete setup.zoneRegions[zone as GearPrintZone]; continue; }
    if (typeof region !== 'string' || !regionNames.has(region)) return `The Fourthwall product has no print area "${String(region)}".`;
    setup.zoneRegions[zone as GearPrintZone] = region;
  }
  for (const [color, name] of Object.entries(overrides.colorMap || {})) {
    if (!item.availableColors.includes(color as GearColor)) return `${item.name} doesn't come in ${color}.`;
    if (name === '' || name === null) { delete setup.colorMap[color as GearColor]; continue; }
    if (typeof name !== 'string' || !setup.templateColors.includes(name)) return `The Fourthwall product doesn't come in "${String(name)}".`;
    setup.colorMap[color as GearColor] = name;
  }
  const regionsUsed = Object.values(setup.zoneRegions);
  if (new Set(regionsUsed).size !== regionsUsed.length) return 'Two print zones point at the same Fourthwall print area.';
  return null;
}

// ---------------------------------------------------------------------------
// Product: render each print zone and create a hidden Fourthwall product.

export const activeZones = (design: GearDesignOrder) =>
  Object.values(design.zones || {}).filter(z => z && z.active && String(z.sponsorMessage || '').trim());

// Why this design can't be made yet, or null.
export function productProblem(design: GearDesignOrder, item: GearCatalogItem | undefined, setup: FourthwallGearSetup | undefined): string | null {
  if (!item) return 'Unknown gear type.';
  if (!setup) return `Choose the Fourthwall product for "${item.name}" first (Admin > Fourthwall setup).`;
  if (!setup.colorMap[design.baseColor]) return `The Fourthwall product for "${item.name}" has no color set for ${design.baseColor}. Pick one in Fourthwall setup.`;
  // Every garment carries "Advertise with us", the QR code and our logos.
  const sleeve = sleevePrintProblem(setup);
  if (sleeve) return `${sleeve} Choose another product or print area in Fourthwall setup.`;
  const zones = activeZones(design);
  if (zones.length === 0) return 'The design has no text in any print zone.';
  const missing = zones.filter(z => !setup.zoneRegions[z.zone]);
  if (missing.length) return `The Fourthwall product for "${item.name}" has no print area for: ${missing.map(z => z.label || z.zone).join(', ')}. Map it in Fourthwall setup or turn that zone off.`;
  // Embroidery can't reproduce a scannable QR code.
  const embroideredQr = zones.filter(z => z.qrCodeEnabled && /EMBROIDER/i.test(setup.regions.find(r => r.region === setup.zoneRegions[z.zone])?.method || ''));
  if (embroideredQr.length) return `${embroideredQr.map(z => z.label || z.zone).join(', ')} has a QR code, but that print area on "${setup.templateName}" is embroidered. Turn the QR code off or choose a printed (DTG/DTF) product.`;
  return null;
}

export async function createProductForDesign(api: FourthwallApi, design: GearDesignOrder, item: GearCatalogItem, setup: FourthwallGearSetup) {
  const regions: Array<{ region: string; imageId: string; placementStrategy: 'AUTO' }> = [];
  for (const zone of activeZones(design)) {
    const region = setup.zoneRegions[zone.zone]!;
    const catalogZone = item.supportedZones.find(z => z.zone === zone.zone);
    const px = setup.regionSizes[region] || catalogZonePixels(catalogZone?.dimensions) || { width: 1800, height: 1800 };
    // Small areas are described at 150 dpi; draw the sleeve and brand artwork
    // at twice that so the logos and the QR code stay sharp.
    const scale = (zone.brandSleeve || zone.brandKit) && Math.min(px.width, px.height) < 900 ? 2 : 1;
    const art = await renderZoneArtwork(zone, px.width * scale, px.height * scale, design.baseColor);
    const imageId = await api.uploadImage(art.png, `${design.id}_${zone.zone.toLowerCase()}.png`, art.width, art.height);
    regions.push({ region, imageId, placementStrategy: 'AUTO' });
  }
  const colorName = setup.colorMap[design.baseColor]!;
  const created = await api.createDesignProduct({
    productTemplateId: setup.templateId,
    name: `${design.sponsorBrand} ${item.name}`.slice(0, 120),
    description: `MutualPool sponsor gear for ${design.sponsorBrand} (design ${design.id}). Not for public sale.`,
    regions,
    colors: [colorName],
  });
  const mockups = created.images.filter(i => !i.color || i.color === colorName).map(i => i.url).filter(u => /^https:\/\//.test(u)).slice(0, 4);
  return { productId: created.productId, colorName, mockups };
}

// ---------------------------------------------------------------------------
// Order: sizes -> product variants, then one external order per design.

export function sizesForColor(product: FwProduct, colorName: string): Array<{ size: string; variantId: string }> {
  return (product.variants || [])
    .filter(v => (v.attributes?.color?.name || '') === colorName || !v.attributes?.color)
    .map(v => ({ size: v.attributes?.size?.name || 'One size', variantId: v.id }));
}

export function orderItems(product: FwProduct, colorName: string, sizes: Record<string, unknown>): { items: Array<{ variantId: string; quantity: number }>; units: number } | { error: string } {
  const available = sizesForColor(product, colorName);
  const items: Array<{ variantId: string; quantity: number }> = [];
  for (const [size, raw] of Object.entries(sizes || {})) {
    const qty = Number(raw);
    if (!Number.isInteger(qty) || qty < 0 || qty > 5000) return { error: `Enter a whole number of units for size ${size}.` };
    if (qty === 0) continue;
    const v = available.find(a => a.size === size);
    if (!v) return { error: `Size ${size} isn't available in ${colorName}.` };
    items.push({ variantId: v.variantId, quantity: qty });
  }
  const units = items.reduce((s, i) => s + i.quantity, 0);
  if (units === 0) return { error: 'Enter at least one unit.' };
  if (units > 5000) return { error: 'An order can have at most 5,000 units.' };
  return { items, units };
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function parseShipTo(raw: any): FwAddress | { error: string } {
  const a: FwAddress = {
    firstName: text(raw?.firstName, 60),
    lastName: text(raw?.lastName, 60),
    address1: text(raw?.address1, 120),
    address2: text(raw?.address2, 120) || undefined,
    city: text(raw?.city, 80),
    state: text(raw?.state, 40) || undefined,
    zip: text(raw?.zip, 20),
    country: text(raw?.country, 2).toUpperCase() || 'US',
    phone: text(raw?.phone, 30) || undefined,
  };
  const missing = (['firstName', 'lastName', 'address1', 'city', 'zip'] as const).filter(k => !a[k]);
  if (missing.length) return { error: `Shipping address is missing: ${missing.join(', ')}.` };
  if (!/^[A-Z]{2}$/.test(a.country)) return { error: 'Country must be a two-letter code, e.g. US.' };
  if (a.country === 'US' && !a.state) return { error: 'Enter the state.' };
  return a;
}

export function externalOrderRequest(design: GearDesignOrder, items: Array<{ variantId: string; quantity: number }>, shipTo: FwAddress): FwExternalOrderRequest {
  return {
    externalOrderId: design.id,
    externalSource: FOURTHWALL_EXTERNAL_SOURCE,
    items,
    shippingAddress: shipTo,
    billingAddress: shipTo,
    metadata: { mutualpoolDesignId: design.id, sponsorBrand: design.sponsorBrand.slice(0, 100), campaignId: String(design.campaignId || '') },
  };
}

export function recordOrder(design: GearDesignOrder, order: FwExternalOrder) {
  design.fourthwallOrderId = order.orderId;
  design.fourthwallOrderNumber = order.friendlyId || order.orderId;
  design.fourthwallOrderCostUsd = moneyValue(order.costs?.totalCreatorCost) || design.fourthwallOrderCostUsd;
  design.fourthwallOrderPlacing = false;
  design.fourthwallError = undefined;
  applyOrderStatus(design, order.status, order.updatedAt);
}

export type PlaceOrderResult =
  | { ok: true; order: FwExternalOrder; alreadyPlaced: boolean }
  | { ok: false; unclear: boolean; message: string; status: number };

// Places the order at most once. Before sending, the caller has saved
// fourthwallOrderPlacing = true. If the answer is lost (timeout, crash), the
// next attempt asks Fourthwall first: the order id is the design id, and
// Fourthwall refuses a duplicate, so the gear can't be bought twice.
export async function placeOrderOnce(api: FourthwallApi, design: GearDesignOrder, req: FwExternalOrderRequest): Promise<PlaceOrderResult> {
  try {
    const existing = await api.getExternalOrder(FOURTHWALL_EXTERNAL_SOURCE, design.id);
    if (existing) return { ok: true, order: existing, alreadyPlaced: true };
  } catch (err) {
    return { ok: false, unclear: true, status: 502, message: `Couldn't check Fourthwall for an earlier order: ${(err as Error).message}` };
  }
  try {
    const order = await api.createExternalOrder(req);
    return { ok: true, order, alreadyPlaced: false };
  } catch (err) {
    const e = err instanceof FourthwallApiError ? err : new FourthwallApiError((err as Error)?.message || 'Unknown error', 0, undefined, true);
    if (e.unclear || e.code === 'EXTERNAL_ORDER_DUPLICATE') {
      const existing = await api.getExternalOrder(FOURTHWALL_EXTERNAL_SOURCE, design.id).catch(() => undefined);
      if (existing) return { ok: true, order: existing, alreadyPlaced: e.code === 'EXTERNAL_ORDER_DUPLICATE' };
      if (e.unclear) return { ok: false, unclear: true, status: 502, message: `Fourthwall didn't confirm the order (${e.message}). It may or may not have been placed; try again in a minute and the app will check first.` };
    }
    if (e.code === 'EXTERNAL_ORDER_NO_PAYMENT_METHOD' || e.status === 402) {
      return { ok: false, unclear: false, status: 402, message: 'Fourthwall has no payment method for this shop. Add one in Fourthwall (Settings > Billing), then place the order again.' };
    }
    return { ok: false, unclear: false, status: e.status >= 400 && e.status < 500 ? 400 : 502, message: e.message };
  }
}

// Fourthwall's validation errors, in words an admin can act on.
export function explainOrderProblem(e: { code?: string; message?: string }): string {
  if (e.code === 'INSUFFICIENT_BALANCE' || e.code === 'EXTERNAL_ORDER_NO_PAYMENT_METHOD' || /payment method/i.test(e.message || '')) {
    return 'Fourthwall has no payment method for this shop. Add one in Fourthwall (Settings > Billing), then check the price again.';
  }
  if (e.code === 'EXTERNAL_ORDER_COUNTRY_NOT_SUPPORTED') return 'Fourthwall does not ship to that country.';
  return e.message || e.code || 'Fourthwall would not accept this order.';
}

// ---------------------------------------------------------------------------
// Order status from Fourthwall (webhook or a manual refresh).

const STAGE: Record<string, { stage: NonNullable<GearDesignOrder['fourthwallProductionStage']>; status: GearDesignOrder['status'] }> = {
  CONFIRMED: { stage: 'SUBMITTED', status: 'DISPATCHED_TO_FOURTHWALL' },
  PARTIALLY_IN_PRODUCTION: { stage: 'IN_PRODUCTION', status: 'PRINTING' },
  IN_PRODUCTION: { stage: 'IN_PRODUCTION', status: 'PRINTING' },
  PARTIALLY_SHIPPED: { stage: 'IN_PRODUCTION', status: 'PRINTING' },
  SHIPPED: { stage: 'FULFILLED', status: 'COMPLETED' },
  PARTIALLY_DELIVERED: { stage: 'FULFILLED', status: 'COMPLETED' },
  DELIVERED: { stage: 'FULFILLED', status: 'COMPLETED' },
  COMPLETED: { stage: 'FULFILLED', status: 'COMPLETED' },
  CANCELLED: { stage: 'CANCELLED', status: 'CANCELLED' },
};

// Returns false when the update is older than what we already have (Fourthwall
// doesn't promise to deliver events in order).
export function applyOrderStatus(design: GearDesignOrder, status: string | undefined, updatedAt?: string): boolean {
  if (!status) return false;
  if (updatedAt && design.fourthwallOrderUpdatedAt && Date.parse(updatedAt) < Date.parse(design.fourthwallOrderUpdatedAt)) return false;
  design.fourthwallOrderStatus = status;
  if (updatedAt) design.fourthwallOrderUpdatedAt = updatedAt;
  const m = STAGE[status];
  if (m) { design.fourthwallProductionStage = m.stage; design.status = m.status; }
  design.updatedAt = new Date().toISOString();
  return true;
}

export function orderFromWebhook(payload: any): FwOrder | null {
  if (!payload || (payload.type !== 'ORDER_PLACED' && payload.type !== 'ORDER_UPDATED')) return null;
  const order = payload.type === 'ORDER_UPDATED' ? payload.data?.order : payload.data;
  if (!order || typeof order.id !== 'string' || typeof order.status !== 'string') return null;
  return { id: order.id, friendlyId: typeof order.friendlyId === 'string' ? order.friendlyId : undefined, status: order.status, updatedAt: typeof order.updatedAt === 'string' ? order.updatedAt : undefined, metadata: order.metadata };
}

export function findDesignForOrder(designs: GearDesignOrder[], order: FwOrder): GearDesignOrder | undefined {
  const byMeta = typeof order.metadata?.mutualpoolDesignId === 'string' ? order.metadata.mutualpoolDesignId : undefined;
  return designs.find(d => d.fourthwallOrderId && d.fourthwallOrderId === order.id)
    || designs.find(d => order.friendlyId && d.fourthwallOrderNumber === order.friendlyId)
    || (byMeta ? designs.find(d => d.id === byMeta && (d.fourthwallOrderPlacing || !d.fourthwallOrderId)) : undefined);
}
