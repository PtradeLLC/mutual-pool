// Campaign gear for couriers: when a courier enrolls in a brand campaign they
// give a shipping address and sizes; an admin ships the gear and records the
// carrier and tracking number; the courier sees the real status.
//
//   TO_SHIP --(admin: shipped, carrier + tracking)--> SHIPPED --(admin)--> DELIVERED
//
// Addresses are only shown to admins and to the courier who entered them.

export type GearShipStatus = 'TO_SHIP' | 'SHIPPED' | 'DELIVERED';
export const CARRIERS = ['UPS', 'USPS', 'FedEx', 'DHL', 'Other'] as const;
export type Carrier = typeof CARRIERS[number];

export interface GearShipTo { name: string; street: string; city: string; state: string; zipCode: string }
export interface GearSizes { jacketSize: string; shirtSize: string }

export interface CampaignEnrollment {
  id: string;
  campaignId: string;
  userId: string;
  enrolledAt: string;
  shipTo?: GearShipTo;
  sizes?: GearSizes;
  gearStatus?: GearShipStatus;
  carrier?: Carrier;
  trackingNumber?: string;
  shippedAt?: string;
  deliveredAt?: string;
  gearUpdatedBy?: string;
}

const SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'];
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** A US shipping address and sizes from the enrollment form, or a message saying what's missing. */
export function parseGearDetails(body: any, fallbackName: string): { shipTo: GearShipTo; sizes: GearSizes } | { error: string } {
  const a = body?.shipTo || {};
  const shipTo: GearShipTo = {
    name: str(a.name, 80) || str(fallbackName, 80),
    street: str(a.street, 120),
    city: str(a.city, 60),
    state: str(a.state, 30).toUpperCase(),
    zipCode: str(a.zipCode, 10),
  };
  if (!shipTo.name || !shipTo.street || !shipTo.city || !shipTo.state) return { error: 'Enter the name, street, city and state to ship your gear to.' };
  if (!/^\d{5}(-\d{4})?$/.test(shipTo.zipCode)) return { error: 'Enter a 5-digit ZIP code.' };
  const s = body?.sizes || {};
  const jacketSize = str(s.jacketSize, 5).toUpperCase();
  const shirtSize = str(s.shirtSize, 5).toUpperCase();
  if (!SIZES.includes(jacketSize) || !SIZES.includes(shirtSize)) return { error: 'Choose your jacket and shirt sizes.' };
  return { shipTo, sizes: { jacketSize, shirtSize } };
}

export function trackingUrl(carrier?: string, tracking?: string): string | null {
  if (!tracking) return null;
  const t = encodeURIComponent(tracking);
  switch (carrier) {
    case 'UPS': return `https://www.ups.com/track?tracknum=${t}`;
    case 'USPS': return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${t}`;
    case 'FedEx': return `https://www.fedex.com/fedextrack/?trknbr=${t}`;
    case 'DHL': return `https://www.dhl.com/us-en/home/tracking.html?tracking-id=${t}`;
    default: return null;
  }
}

/**
 * An admin's update. Shipped needs a carrier and tracking number; delivered
 * needs it shipped first; TO_SHIP undoes a mistake. Returns a message if not allowed.
 */
export function applyGearUpdate(e: CampaignEnrollment, body: any, adminId: string, now: Date): string | null {
  const status = body?.status;
  const current = e.gearStatus || 'TO_SHIP';
  if (status === 'SHIPPED') {
    const carrier = CARRIERS.find(c => c.toLowerCase() === str(body?.carrier, 10).toLowerCase());
    const tracking = str(body?.trackingNumber, 40).replace(/\s/g, '');
    if (!carrier) return 'Choose the carrier.';
    if (!/^[A-Za-z0-9-]{6,40}$/.test(tracking)) return 'Enter the tracking number (letters and numbers).';
    e.gearStatus = 'SHIPPED';
    e.carrier = carrier;
    e.trackingNumber = tracking;
    e.shippedAt = now.toISOString();
    delete e.deliveredAt;
  } else if (status === 'DELIVERED') {
    if (current !== 'SHIPPED') return 'Mark it shipped first.';
    e.gearStatus = 'DELIVERED';
    e.deliveredAt = now.toISOString();
  } else if (status === 'TO_SHIP') {
    e.gearStatus = 'TO_SHIP';
    delete e.carrier; delete e.trackingNumber; delete e.shippedAt; delete e.deliveredAt;
  } else {
    return 'Choose shipped, delivered or to ship.';
  }
  e.gearUpdatedBy = adminId;
  return null;
}

/** What the courier sees about their own enrollment (no admin fields). */
export function courierEnrollmentView(e: CampaignEnrollment, campaign?: { title: string; brandName: string; dailyPayout: number; status: string }) {
  return {
    id: e.id,
    campaignId: e.campaignId,
    campaignTitle: campaign?.title || '',
    brandName: campaign?.brandName || '',
    dailyRate: campaign?.dailyPayout || 0,
    campaignStatus: campaign?.status || 'completed',
    enrolledAt: e.enrolledAt,
    gearStatus: e.gearStatus || 'TO_SHIP',
    carrier: e.carrier || null,
    trackingNumber: e.trackingNumber || null,
    trackingUrl: trackingUrl(e.carrier, e.trackingNumber),
    shippedAt: e.shippedAt || null,
    deliveredAt: e.deliveredAt || null,
    shipTo: e.shipTo || null,
    sizes: e.sizes || null,
  };
}
