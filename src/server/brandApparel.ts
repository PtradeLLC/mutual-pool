// Artwork for a brand's courier apparel (Partner Promo Apparel page):
//   front   the brand's logo and name
//   back    the brand's message, then circles: website QR code, phone, location
//   sleeve  "Advertise with us", the MutualPool QR code, and the MutualPool and
//           Chris Bitoye Ventures logos (the same on every garment)
// The page's preview and the print file both come from here.
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import type { GearColor } from '../types';
import { GARMENT_HEX } from '../lib/gearArtSpec';
import { websiteLabel, type BrandKit } from '../lib/brandKit';
import { face, drawable, textWidth, textPath, type FontName } from './gearFonts';
import { balance, iconSvg } from './gearDesigner';
import { qrPath } from './qrPath';

export interface BrandArt { png: Buffer; width: number; height: number }
export interface BrandArtOptions { garment: GearColor; maxSide?: number; width?: number; height?: number; background?: boolean }
interface Raster { input: Buffer; left: number; top: number }

// Print areas of the hoodie (300 dpi), used when the caller gives no size.
export const BRAND_FRONT_PX = { width: 3000, height: 3000 };
export const BRAND_BACK_PX = { width: 3600, height: 4500 };
export const BRAND_SLEEVE_PX = { width: 900, height: 3000 };

let resolveLogo: (id: string) => Buffer | null = () => null;
/** How a saved logo's picture is found (set by server.ts). */
export function setBrandLogoResolver(fn: (id: string) => Buffer | null): void { resolveLogo = fn; }
export const brandLogoImage = (id: string | undefined): Buffer | null => (id ? resolveLogo(id) : null);

const assets = new Map<string, Buffer>();
function asset(name: string): Buffer {
  const hit = assets.get(name);
  if (hit) return hit;
  const file = ['dist', 'public'].map(d => path.join(process.cwd(), d, 'brand-apparel', name)).find(p => fs.existsSync(p));
  if (!file) throw new Error(`Missing picture: brand-apparel/${name}`);
  const data = fs.readFileSync(file);
  assets.set(name, data);
  return data;
}

// --- colours -------------------------------------------------------------
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const inkFor = (background: string) => (contrast(background, '#FFFFFF') >= contrast(background, '#0B0D12') ? '#FFFFFF' : '#0B0D12');
/** The colour, moved towards white (or black on light fabric) until it shows up on the fabric. */
function visible(color: string, fabric: string): string {
  const target = luminance(fabric) < 0.4 ? 255 : 0;
  let c = color;
  for (let i = 1; i <= 10 && contrast(c, fabric) < 3.5; i++) {
    c = `#${rgb(color).map(v => Math.round(v + ((target - v) * i) / 10).toString(16).padStart(2, '0')).join('')}`;
  }
  return c;
}

// --- text ----------------------------------------------------------------
interface Fitted { lines: string[]; size: number; height: number; width: number }
/** The largest text that fits the box in at most maxLines lines. */
function fit(font: FontName, raw: string, boxW: number, boxH: number, maxLines: number, tracking = 0, gap = 0.16): Fitted | null {
  const text = drawable(font, raw).replace(/\s+/g, ' ').trim();
  if (!text || boxW <= 0 || boxH <= 0) return null;
  const { cap } = face(font);
  let best: Fitted | null = null;
  for (let n = 1; n <= Math.min(maxLines, text.split(' ').length); n++) {
    const lines = balance(text, n, font, tracking);
    const widest = Math.max(...lines.map(l => textWidth(font, l, 1, tracking)));
    const size = Math.min(boxW / widest, boxH / (lines.length * cap + (lines.length - 1) * gap));
    if (!best || size > best.size * 1.02) best = { lines, size, height: size * (lines.length * cap + (lines.length - 1) * gap), width: widest * size };
  }
  return best;
}
function drawFitted(font: FontName, f: Fitted, cx: number, top: number, color: string | ((i: number) => string), tracking = 0, gap = 0.16): string {
  const { cap } = face(font);
  return f.lines.map((l, i) => {
    const w = textWidth(font, l, f.size, tracking);
    const y = top + f.size * ((i + 1) * cap + i * gap);
    return `<path d="${textPath(font, l, cx - w / 2, y, f.size, tracking)}" fill="${typeof color === 'string' ? color : color(i)}"/>`;
  }).join('');
}

/** Whether every character of the text can be printed (the fonts cover Latin letters). */
export const isPrintable = (text: string) => {
  const t = text.replace(/\s+/g, '');
  return [...drawable('ANTON', t.toUpperCase())].length >= [...t].length;
};

async function finish(svg: string, rasters: Raster[], W: number, H: number, opts: BrandArtOptions): Promise<BrandArt> {
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${svg}</svg>`;
  let out = sharp(Buffer.from(doc), { density: 72, unlimited: true }).composite(rasters);
  // flatten() would run before composite() in one pipeline.
  if (opts.background) out = sharp(await out.png().toBuffer()).flatten({ background: GARMENT_HEX[opts.garment] || '#121316' });
  return { png: await out.png({ compressionLevel: 9 }).toBuffer(), width: W, height: H };
}

function canvas(size: { width: number; height: number }, opts: BrandArtOptions) {
  const w = opts.width || size.width;
  const h = opts.height || size.height;
  const k = Math.min(1, (opts.maxSide || 6000) / Math.max(w, h));
  return { W: Math.max(64, Math.round(w * k)), H: Math.max(64, Math.round(h * k)) };
}

async function placeLogo(logo: Buffer, box: { x: number; y: number; w: number; h: number }): Promise<Raster & { w: number; h: number }> {
  const { data, info } = await sharp(logo).resize({ width: Math.max(1, Math.round(box.w)), height: Math.max(1, Math.round(box.h)), fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
  return { input: data, left: Math.round(box.x + (box.w - info.width) / 2), top: Math.round(box.y + (box.h - info.height) / 2), w: info.width, h: info.height };
}

// --- front: logo and brand name -------------------------------------------
export async function renderBrandFront(kit: BrandKit, logo: Buffer | null, opts: BrandArtOptions): Promise<BrandArt> {
  const { W, H } = canvas(BRAND_FRONT_PX, opts);
  const fabric = GARMENT_HEX[opts.garment] || '#121316';
  const ink = inkFor(fabric);
  const accent = visible(kit.brandColor, fabric);
  const pad = Math.min(W, H) * 0.03;
  const boxW = W - pad * 2;
  const boxH = H - pad * 2;
  const font: FontName = 'MONTSERRAT_BLACK';
  const name = fit(font, kit.brandName.toUpperCase(), boxW, boxH * (logo ? 0.32 : 0.6), W > H * 1.5 && logo ? 1 : 2);
  const nameH = name?.height || 0;
  let svg = '';
  const rasters: Raster[] = [];
  let top = pad + (boxH - nameH) / 2;
  if (logo) {
    const gap = boxH * 0.06;
    const space = boxH - nameH - (name ? gap : 0);
    const inner = kit.logoPanel ? 0.84 : 1;
    const placed = await placeLogo(logo, { x: pad + (boxW * (1 - inner)) / 2, y: 0, w: boxW * inner, h: space * inner });
    const m = kit.logoPanel ? Math.min(space, boxW) * 0.08 : 0;
    const total = placed.h + m * 2 + (name ? gap : 0) + nameH;
    const y0 = pad + (boxH - total) / 2;
    placed.top = Math.round(y0 + m);
    if (kit.logoPanel) svg += `<rect x="${placed.left - m}" y="${y0}" width="${placed.w + m * 2}" height="${placed.h + m * 2}" rx="${m}" fill="#FFFFFF"/>`;
    rasters.push({ input: placed.input, left: placed.left, top: placed.top });
    top = y0 + placed.h + m * 2 + gap;
  }
  // Like the reference design: first line in white, second in the brand's colour.
  if (name) svg += drawFitted(font, name, W / 2, top, i => (i === 0 ? ink : accent));
  return finish(svg, rasters, W, H, opts);
}

// --- back: message and contact circles --------------------------------------
export async function renderBrandBack(kit: BrandKit, opts: BrandArtOptions): Promise<BrandArt> {
  const { W, H } = canvas(BRAND_BACK_PX, opts);
  const fabric = GARMENT_HEX[opts.garment] || '#121316';
  const ink = inkFor(fabric);
  const accent = visible(kit.brandColor, fabric);
  const u = Math.min(W, H * 0.8); // the layout's unit: the width of a 4:5 area
  const pad = u * 0.02;
  const cx = W / 2;
  const boxW = W - pad * 2;
  const gap = u * 0.045;
  const top = kit.messageMain ? kit.messageTop : '';
  const main = kit.messageMain || kit.messageTop;

  // The QR code goes in the middle, where a shoulder strap is least likely to cover it.
  const circles = [
    kit.phone && { kind: 'phone' as const, head: 'CALL US', text: kit.phone },
    kit.websiteUrl && { kind: 'web' as const, head: 'SCAN TO VISIT', text: websiteLabel(kit.websiteUrl) },
    kit.location && { kind: 'map-pin' as const, head: 'FIND US', text: kit.location },
  ].filter((c): c is { kind: 'web' | 'phone' | 'map-pin'; head: string; text: string } => Boolean(c));

  const bannerH = top ? u * 0.14 : 0;
  const D = circles.length ? u * 0.285 : 0;
  const headH = u * 0.03;
  const valueH = u * 0.075;
  const circlesH = circles.length ? D + u * 0.03 + headH + u * 0.022 + valueH : 0;
  const markH = u * 0.075;
  const fixed = bannerH + circlesH + markH + gap * ((top ? 0.6 : 0) + (circles.length ? 1 : 0) + 1);
  const message = fit('ANTON', main.toUpperCase(), boxW, H - pad * 2 - fixed, 4, 0, 0.14);
  let y = pad + Math.max(0, (H - pad * 2 - fixed - (message?.height || 0)) / 2);

  let svg = '';
  if (top) {
    const notch = bannerH * 0.32;
    const l = pad;
    const r = W - pad;
    svg += `<path d="M${l} ${y}H${r}L${r - notch} ${y + bannerH / 2}L${r} ${y + bannerH}H${l}L${l + notch} ${y + bannerH / 2}Z" fill="${kit.brandColor}"/>`;
    const t = fit('ANTON', top.toUpperCase(), boxW - notch * 3.4, bannerH * 0.56, 1, 0.02);
    if (t) svg += drawFitted('ANTON', t, cx, y + (bannerH - t.height) / 2, inkFor(kit.brandColor), 0.02);
    y += bannerH + gap * 0.6;
  }
  if (message) {
    svg += drawFitted('ANTON', message, cx, y, ink, 0, 0.14);
    y += message.height;
  }
  if (circles.length) {
    y += gap;
    const col = Math.min(boxW / circles.length, u * 0.42);
    circles.forEach((c, i) => {
      const x = cx + (i - (circles.length - 1) / 2) * col;
      const cy = y + D / 2;
      if (c.kind === 'web') {
        // The code sits wholly inside the white circle, so it scans like any other.
        const side = D * 0.63;
        svg += `<circle cx="${x}" cy="${cy}" r="${D / 2}" fill="#FFFFFF"/><circle cx="${x}" cy="${cy}" r="${D / 2 - D * 0.02}" fill="none" stroke="${kit.brandColor}" stroke-width="${D * 0.03}"/>`;
        svg += `<g shape-rendering="crispEdges">${qrPath(kit.websiteUrl, x - side / 2, cy - side / 2, side, 1)}</g>`;
      } else {
        svg += `<circle cx="${x}" cy="${cy}" r="${D / 2 - D * 0.02}" fill="none" stroke="${ink}" stroke-width="${D * 0.03}"/>`;
        svg += iconSvg(c.kind, x - D * 0.25, cy - D * 0.25, D * 0.5, accent);
      }
      let ty = y + D + u * 0.03;
      const head = fit('MONTSERRAT_BLACK', c.head, col * 0.9, headH, 1, 0.04);
      if (head) svg += drawFitted('MONTSERRAT_BLACK', head, x, ty, accent, 0.04);
      ty += headH + u * 0.022;
      const value = fit('OSWALD', c.text.toUpperCase(), col * 0.92, valueH, c.kind === 'map-pin' ? 2 : 1, 0.01, 0.3);
      if (value) {
        // Short values would otherwise print much larger than their neighbours.
        const capped = Math.min(value.size, u * 0.05);
        svg += drawFitted('OSWALD', { ...value, size: capped }, x, ty, ink, 0.01, 0.3);
      }
    });
    y += circlesH;
  }
  // The small MutualPool mark.
  y += gap;
  const word = fit('MONTSERRAT_BLACK', 'MUTUALPOOL', u * 0.3, markH * 0.44, 1, 0.04)!;
  const tile = Math.round(markH);
  const markW = tile + markH * 0.25 + word.width;
  const left = Math.round(cx - markW / 2);
  svg += drawFitted('MONTSERRAT_BLACK', word, left + tile + markH * 0.25 + word.width / 2, y + (markH - word.height) / 2, ink, 0.04);
  const logo = await sharp(asset('logo_mutualpool.webp')).resize(tile, tile, { fit: 'inside' }).png().toBuffer();
  return finish(svg, [{ input: logo, left, top: Math.round(y) }], W, H, opts);
}

// --- sleeve: the same on every garment -----------------------------------------
export async function renderBrandSleeve(qrUrl: string, opts: BrandArtOptions): Promise<BrandArt> {
  const { W, H } = canvas(BRAND_SLEEVE_PX, opts);
  const fabric = GARMENT_HEX[opts.garment] || '#121316';
  const ink = inkFor(fabric);
  const yellow = luminance(fabric) < 0.4 ? '#FACC15' : '#0B0D12';
  const font: FontName = 'MONTSERRAT_BLACK';
  const tall = H > W * 1.9;
  // Drawn on a fixed grid, then scaled to fit the print area.
  const [gw, gh] = tall ? [900, 3000] : [1000, 1000];
  const k = Math.min(W / gw, H / gh);
  const ox = (W - gw * k) / 2;
  const oy = (H - gh * k) / 2;
  let g = '';
  let qr: { x: number; y: number; side: number };
  let tiles: Array<{ name: string; x: number; y: number; side: number }>;
  const code = (x: number, y: number, side: number) => `<rect x="${x}" y="${y}" width="${side}" height="${side}" rx="${side * 0.05}" fill="#FFFFFF"/><g shape-rendering="crispEdges">${qrPath(qrUrl, x + side * 0.03, y + side * 0.03, side * 0.94, 2)}</g>`;
  if (tall) {
    // Reads from the shoulder down to the cuff, as in the reference photo.
    const a = fit(font, 'ADVERTISE', 1330, 320, 1, -0.01)!;
    const b = fit(font, 'WITH US', 1330, a.height * 1.12, 1, -0.01)!;
    const lineGap = 62;
    const block = a.height + lineGap + b.height;
    g += iconSvg('megaphone', 275, 30, 350, yellow);
    g += `<g transform="translate(${450 + block / 2} 430) rotate(90)">${drawFitted(font, a, a.width / 2, 0, ink, -0.01)}${drawFitted(font, b, b.width / 2, a.height + lineGap, yellow, -0.01)}</g>`;
    qr = { x: 120, y: 1830, side: 660 };
    const site = fit(font, 'THEMUTUALPOOL.COM', 660, 52, 1, 0.01)!;
    g += drawFitted(font, site, 450, 2522, ink, 0.01);
    tiles = [{ name: 'logo_mutualpool.webp', x: 30, y: 2580, side: 405 }, { name: 'logo_cbv.webp', x: 465, y: 2580, side: 405 }];
  } else {
    const a = fit(font, 'ADVERTISE', 960, 130, 1, -0.01)!;
    const b = fit(font, 'WITH US', 960, 130, 1, -0.01)!;
    g += drawFitted(font, a, 500, 20, ink, -0.01) + drawFitted(font, b, 500, 20 + a.height + 35, yellow, -0.01);
    const y = 20 + a.height + 35 + b.height + 50;
    const side = Math.min(630, 980 - y - 60);
    const t = (side - 30) / 2;
    const x = 500 - (side + 30 + t) / 2;
    qr = { x, y, side };
    const site = fit(font, 'THEMUTUALPOOL.COM', side + 30 + t, 40, 1, 0.01)!;
    g += drawFitted(font, site, 500, y + side + 22, ink, 0.01);
    tiles = [{ name: 'logo_mutualpool.webp', x: x + side + 30, y, side: t }, { name: 'logo_cbv.webp', x: x + side + 30, y: y + t + 30, side: t }];
  }
  g += code(qr.x, qr.y, qr.side);
  const rasters: Raster[] = [];
  for (const t of tiles) {
    const side = Math.max(1, Math.round(t.side * k));
    rasters.push({ input: await sharp(asset(t.name)).resize(side, side, { fit: 'inside' }).png().toBuffer(), left: Math.round(ox + t.x * k), top: Math.round(oy + t.y * k) });
  }
  return finish(`<g transform="translate(${ox} ${oy}) scale(${k})">${g}</g>`, rasters, W, H, opts);
}
