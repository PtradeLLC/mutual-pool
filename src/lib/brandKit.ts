// What a brand gives us to put on courier apparel: its logo and name on the
// front, its message and contact details on the back. Used by the Partner Promo
// Apparel page and, again, by the server, which never trusts the browser's copy.

export interface BrandKit {
  brandName: string;
  /** Small line in the coloured banner ("Today we deliver"). */
  messageTop: string;
  /** The big words below it ("Tomorrow we win"). */
  messageMain: string;
  websiteUrl: string;
  phone: string;
  location: string;
  /** #RRGGBB, used for the banner, circles and accents. */
  brandColor: string;
  logoId?: string;
  /** Print the logo on a white panel (for dark logos on black fabric). */
  logoPanel?: boolean;
}

export const BRAND_LIMITS = { brandName: 40, messageTop: 32, messageMain: 48, websiteUrl: 200, phone: 24, location: 60 } as const;
export const DEFAULT_BRAND_COLOR = '#FACC15';
export const BRAND_LOGO_ID = /^blogo_[a-f0-9]{32}$/;
export const MAX_LOGO_BYTES = 5 * 1024 * 1024;

/** A made-up brand: the example shown until a visitor enters their own. */
export const SAMPLE_BRAND_KIT: BrandKit = {
  brandName: 'Sunrise Donuts',
  messageTop: 'Today we deliver',
  messageMain: 'Tomorrow we win',
  websiteUrl: 'https://example.com',
  phone: '(555) 010-0199',
  location: '12 Main Street, New York',
  brandColor: DEFAULT_BRAND_COLOR,
};

const line = (v: unknown, max: number) => (typeof v === 'string'
  ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim()
  : '');

/** "brand.com" -> "https://brand.com"; '' when it isn't a web address. */
export function normalizeWebsite(raw: unknown): string {
  const s = line(raw, BRAND_LIMITS.websiteUrl);
  if (!s) return '';
  const rest = s.replace(/^https?:\/\//i, '');
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(rest)) return '';
  try {
    const u = new URL(`https://${rest}`);
    if (u.username || u.password || !/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(u.hostname)) return '';
    const out = u.pathname === '/' && !u.search && !u.hash ? u.origin : u.toString();
    return out.length <= BRAND_LIMITS.websiteUrl ? out : '';
  } catch { return ''; }
}

/** The number as typed when it looks like a phone number, otherwise ''. */
export function normalizePhone(raw: unknown): string {
  const s = line(raw, BRAND_LIMITS.phone);
  const digits = s.replace(/\D/g, '').length;
  return /^[+\d][\d\s().x-]*$|^\([\d\s().x-]+$/i.test(s) && digits >= 7 && digits <= 15 ? s : '';
}

/** "https://www.brand.com/menu" -> "brand.com": what people read under the code. */
export function websiteLabel(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

/** The kit with only known, printable values; null without a brand name. */
export function cleanBrandKit(raw: unknown): BrandKit | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const brandName = line(r.brandName, BRAND_LIMITS.brandName);
  if (!brandName) return null;
  const color = typeof r.brandColor === 'string' && /^#[0-9a-f]{6}$/i.test(r.brandColor) ? r.brandColor.toUpperCase() : DEFAULT_BRAND_COLOR;
  return {
    brandName,
    messageTop: line(r.messageTop, BRAND_LIMITS.messageTop),
    messageMain: line(r.messageMain, BRAND_LIMITS.messageMain),
    websiteUrl: normalizeWebsite(r.websiteUrl),
    phone: normalizePhone(r.phone),
    location: line(r.location, BRAND_LIMITS.location),
    brandColor: color,
    ...(typeof r.logoId === 'string' && BRAND_LOGO_ID.test(r.logoId) ? { logoId: r.logoId } : {}),
    ...(r.logoPanel === true ? { logoPanel: true } : {}),
  };
}

/** Whether anything would be printed on the back. */
export const hasBackPrint = (k: BrandKit) => Boolean(k.messageTop || k.messageMain || k.websiteUrl || k.phone || k.location);
