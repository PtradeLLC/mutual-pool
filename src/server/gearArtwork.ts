// Print-ready artwork for one Gear Studio print zone: the sponsor text (plus an
// optional QR code) drawn as a transparent PNG at the pixel size of the
// Fourthwall print area. The look follows the Gear Studio preview.
//
// Text needs a font on the machine: the Docker image installs DejaVu Sans
// (see Dockerfile). Without any font the text would render empty.
import sharp from 'sharp';
import type { GearColor, GearDesignZoneConfig } from '../types';
import { sanitizeArtSpec } from '../lib/gearArtSpec';
import { qrPath } from './qrPath';
import { renderBrandFront, renderBrandBack, renderBrandSleeve, brandLogoImage } from './brandApparel';
import { renderDesignPng, PRINT_DPI, type DesignMetrics } from './gearDesigner';
import { resolveIllustration, canIllustrate, composeIllustratedZone } from './gearIllustration';
import { GARMENT_HEX, type ZoneArtSpec } from '../lib/gearArtSpec';

const FONT = "'DejaVu Sans', 'Helvetica Neue', Arial, sans-serif";
const MAX_SIDE = 6000;

const escapeXml = (s: string) => s
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const safeColor = (c: unknown, fallback: string) => (typeof c === 'string' && /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(c) ? c : fallback);

export function isPrintableQrUrl(url: unknown): url is string {
  if (typeof url !== 'string' || url.length > 500) return false;
  try { return new URL(url).protocol === 'https:'; } catch { return false; }
}

// Greedy word wrap to at most `maxChars` per line (long words are split).
export function wrapText(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (word.length > maxChars) {
      if (line) { lines.push(line); line = ''; }
      lines.push(word.slice(0, maxChars));
      word = word.slice(maxChars);
    }
    if (!line) line = word;
    else if (line.length + 1 + word.length <= maxChars) line += ' ' + word;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

const SIZE_SCALE: Record<GearDesignZoneConfig['fontSize'], number> = { xl: 1, lg: 0.82, md: 0.66, sm: 0.5 };
// Average advance width of a bold sans-serif capital, as a fraction of the font size.
const CHAR_W = 0.68;
const SUB_RATIO = 0.42;

interface TextLayout { mainSize: number; main: string[]; subSize: number; sub: string[]; height: number }

const longestWord = (s: string) => s.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0);

function layoutAt(main: string, sub: string, boxW: number, size: number): TextLayout & { splitsWords: boolean } {
  const mainChars = Math.max(1, Math.floor(boxW / (CHAR_W * size)));
  const subSize = Math.max(6, size * SUB_RATIO);
  const subChars = Math.max(1, Math.floor(boxW / (0.6 * subSize)));
  const mainLines = wrapText(main, mainChars);
  const subLines = sub ? wrapText(sub, subChars) : [];
  const height = mainLines.length * size * 1.1 + (subLines.length ? size * 0.25 + subLines.length * subSize * 1.2 : 0);
  const splitsWords = longestWord(main) > mainChars || longestWord(sub) > subChars;
  return { mainSize: size, main: mainLines, subSize, sub: subLines, height, splitsWords };
}

// The largest text that fits (at most 4 + 3 lines, without breaking a word),
// then scaled down for the smaller text styles. A smaller size never needs more
// lines, so it still fits. Words are only broken when nothing else fits.
function layoutText(main: string, sub: string, boxW: number, boxH: number, scale: number): TextLayout | null {
  for (const allowSplit of [false, true]) {
    for (let size = Math.floor(boxH); size >= 8; size = Math.floor(size * 0.93)) {
      const l = layoutAt(main, sub, boxW, size);
      if ((allowSplit || !l.splitsWords) && l.main.length <= 4 && l.sub.length <= 3 && l.height <= boxH) {
        return scale >= 1 ? l : layoutAt(main, sub, boxW, Math.max(8, Math.floor(size * scale)));
      }
    }
  }
  return null;
}

export function zoneArtworkSvg(zone: GearDesignZoneConfig, widthPx: number, heightPx: number): string {
  const W = Math.round(widthPx);
  const H = Math.round(heightPx);
  const pad = Math.round(Math.min(W, H) * 0.06);
  const main = String(zone.sponsorMessage || '').trim().toUpperCase();
  const sub = String(zone.subMessage || '').trim();
  const style = zone.badgeStyle || 'NONE';
  const textColor = style === 'HIGH_VIS_BOX' ? '#020617' : safeColor(zone.textColor, '#000000');
  const parts: string[] = [];

  // Badge background spans the whole print area.
  const radius = Math.round(Math.min(W, H) * 0.06);
  const stroke = Math.max(2, Math.round(Math.min(W, H) * 0.02));
  if (style === 'HIGH_VIS_BOX') parts.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="${radius}" fill="#fbbf24"/>`);
  if (style === 'REFLECTIVE_SHIELD') parts.push(`<rect x="${stroke / 2}" y="${stroke / 2}" width="${W - stroke}" height="${H - stroke}" rx="${radius}" fill="#0f172a" fill-opacity="0.7" stroke="#e2e8f0" stroke-width="${stroke}"/>`);
  if (style === 'OUTLINED') parts.push(`<rect x="${stroke / 2}" y="${stroke / 2}" width="${W - stroke}" height="${H - stroke}" rx="${radius}" fill="none" stroke="${textColor}" stroke-width="${stroke}"/>`);

  let boxX = pad, boxY = pad, boxW = W - pad * 2, boxH = H - pad * 2;
  if (zone.qrCodeEnabled && isPrintableQrUrl(zone.qrCodeUrl)) {
    const position = zone.qrCodePosition || 'NEXT_TO_TEXT';
    const gap = Math.round(pad / 2);
    if (position === 'NEXT_TO_TEXT' && boxW >= boxH) {
      const side = Math.min(boxH, Math.round(boxW * 0.45));
      parts.push(qrPath(zone.qrCodeUrl, boxX, boxY + (boxH - side) / 2, side));
      boxX += side + gap; boxW -= side + gap;
    } else {
      // Tall areas (sleeves) and ABOVE/BELOW put the code above or below the text.
      const side = Math.min(boxW, Math.round(boxH * 0.5));
      const below = position === 'BELOW_TEXT';
      parts.push(qrPath(zone.qrCodeUrl, boxX + (boxW - side) / 2, below ? boxY + boxH - side : boxY, side));
      if (!below) boxY += side + gap;
      boxH -= side + gap;
    }
  }

  if (main && boxW > 0 && boxH > 0) {
    // On tall, narrow areas (sleeves) the text runs along the length, reading
    // bottom to top; across a 3-inch strip it would be too small to read.
    const sideways = boxH > boxW * 1.6;
    const [lw, lh] = sideways ? [boxH, boxW] : [boxW, boxH];
    const layout = layoutText(main, sub, lw, lh, SIZE_SCALE[zone.fontSize] ?? 0.66);
    if (layout) {
      const cx = boxX + boxW / 2;
      const cy = boxY + boxH / 2;
      const lines: string[] = [];
      let y = -layout.height / 2;
      for (const line of layout.main) {
        y += layout.mainSize;
        lines.push(`<text x="0" y="${y.toFixed(1)}" font-family="${FONT}" font-weight="700" font-size="${layout.mainSize}" fill="${textColor}" text-anchor="middle">${escapeXml(line)}</text>`);
        y += layout.mainSize * 0.1;
      }
      if (layout.sub.length) y += layout.mainSize * 0.25;
      for (const line of layout.sub) {
        y += layout.subSize;
        lines.push(`<text x="0" y="${y.toFixed(1)}" font-family="${FONT}" font-weight="400" font-size="${layout.subSize.toFixed(1)}" fill="${textColor}" text-anchor="middle">${escapeXml(line)}</text>`);
        y += layout.subSize * 0.2;
      }
      parts.push(`<g transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)})${sideways ? ' rotate(-90)' : ''}">${lines.join('')}</g>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
}

/**
 * One print zone as an image: the words (from the AI design spec, or the plain
 * Gear Studio settings) and, when the zone has an AI illustration and is big
 * enough, the picture beside or above them. Used for previews and print files,
 * so what's previewed is what's printed. Very large areas are scaled to maxSide.
 */
export async function renderZoneImage(
  zone: GearDesignZoneConfig,
  spec: ZoneArtSpec | null,
  widthPx: number,
  heightPx: number,
  opts: { garment: GearColor; background?: boolean; maxSide?: number },
): Promise<{ png: Buffer; width: number; height: number; metrics: DesignMetrics | null }> {
  const maxSide = opts.maxSide || MAX_SIDE;
  if (zone.brandSleeve && isPrintableQrUrl(zone.qrCodeUrl)) {
    return { ...(await renderBrandSleeve(zone.qrCodeUrl, { ...opts, maxSide, width: widthPx, height: heightPx })), metrics: null };
  }
  if (zone.brandKit) {
    const size = { ...opts, maxSide, width: widthPx, height: heightPx };
    const art = zone.zone === 'BACK_FULL' ? await renderBrandBack(zone.brandKit, size) : await renderBrandFront(zone.brandKit, brandLogoImage(zone.brandKit.logoId), size);
    return { ...art, metrics: null };
  }
  // The words alone, at (w, h) output pixels for a box of (w/scale, h/scale) print pixels.
  const drawWords = async (w: number, h: number, scale: number, background: boolean) => {
    if (spec) {
      const r = await renderDesignPng(zone, spec, w / scale, h / scale, { garment: opts.garment, background, maxSide: Math.max(w, h), dpi: PRINT_DPI });
      return { png: r.png, metrics: r.metrics as DesignMetrics | null };
    }
    let png = await sharp(Buffer.from(zoneArtworkSvg(zone, Math.round(w), Math.round(h))), { density: 72 }).png({ compressionLevel: 9 }).toBuffer();
    if (background) png = await sharp(png).flatten({ background: GARMENT_HEX[opts.garment] || '#121316' }).png().toBuffer();
    return { png, metrics: null };
  };

  const picture = zone.illustrationId && canIllustrate(widthPx, heightPx) ? resolveIllustration(zone.illustrationId) : null;
  if (picture) {
    const scale = Math.min(1, maxSide / Math.max(widthPx, heightPx));
    let metrics: DesignMetrics | null = null;
    const out = await composeIllustratedZone({
      illustration: picture, widthPx, heightPx, maxSide,
      drawText: async (w, h) => { const r = await drawWords(w, h, scale, false); metrics = r.metrics; return r.png; },
    });
    const png = opts.background ? await sharp(out.png).flatten({ background: GARMENT_HEX[opts.garment] || '#121316' }).png().toBuffer() : out.png;
    return { png, width: out.width, height: out.height, metrics };
  }

  const scale = Math.min(1, maxSide / Math.max(widthPx, heightPx));
  const w = Math.max(64, Math.round(widthPx * scale));
  const h = Math.max(64, Math.round(heightPx * scale));
  const r = await drawWords(w, h, scale, Boolean(opts.background));
  return { png: r.png, width: w, height: h, metrics: r.metrics };
}

// Returns the PNG and its final size (very large print areas are scaled down;
// Fourthwall scales the artwork to fit the area either way).
export async function renderZoneArtwork(zone: GearDesignZoneConfig, widthPx: number, heightPx: number, garment?: GearColor): Promise<{ png: Buffer; width: number; height: number }> {
  // A design chosen with the AI art director is drawn from its spec.
  const spec = zone.artDirection && garment ? sanitizeArtSpec(zone.artDirection, zone, garment) : null;
  const r = await renderZoneImage(zone, spec, widthPx, heightPx, { garment: garment || 'BLACK', maxSide: MAX_SIDE });
  return { png: r.png, width: r.width, height: r.height };
}

// "1200 x 1200 px" style sizes from the Gear Studio catalog, used when the
// Fourthwall template doesn't give the print area's size.
export function catalogZonePixels(dimensions: string | undefined): { width: number; height: number } | null {
  const m = /\((\d+)\s*x\s*(\d+)\s*px\)/i.exec(dimensions || '');
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
}
