// Draws one apparel print zone from an art-direction spec (src/lib/gearArtSpec.ts)
// as an SVG with every letter as a vector outline, then as a PNG.
//
// Each template is a column of blocks (icon, headline, rule, supporting text)
// whose heights are proportional to the column's width, so the whole design
// scales to the largest size that fits the print area. Tall, narrow areas
// (sleeves) are drawn sideways, reading bottom to top.
import crypto from 'crypto';
import sharp from 'sharp';
import QRCode from 'qrcode';
import type { GearColor, GearDesignZoneConfig } from '../types';
import { GARMENT_HEX, contrast, readableOn, type ZoneArtSpec } from '../lib/gearArtSpec';
import { face, textPath, textWidth, drawable, type FontName } from './gearFonts';
import { GEAR_ICON_DATA } from './gearIcons';

/** Print resolution of the catalog's print areas (e.g. 4" = 1200 px). */
export const PRINT_DPI = 300;
const MAX_SIDE = 6000;

export interface DesignMetrics {
  /** Smallest headline capital letter height, in inches at print size. */
  headlineCapIn: number;
  /** Supporting text capital height in inches (0 when there is none). */
  subCapIn: number;
  sideways: boolean;
  warnings: string[];
}

const f1 = (n: number) => (Math.round(n * 10) / 10).toString();
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);

// ---------------------------------------------------------------------------
// Blocks: heights per unit of column width; draw(x, y, w) returns SVG.
// ---------------------------------------------------------------------------

interface Block { h: number; draw: (x: number, y: number, w: number) => string }

interface HeadlineOpts {
  font: FontName;
  lines: string[];
  ink: string;
  accent: string;
  accentLine?: number;
  /** justify: each line fills the width (poster stack); uniform: one size. */
  mode: 'justify' | 'uniform';
  align: 'center' | 'left';
  /** Width the text may use, as a fraction of the column (rest is margin). */
  fill?: number;
  tracking?: number;
}

/** The headline block plus its smallest font size per unit width. */
function headlineBlock(o: HeadlineOpts): { block: Block; minSize: number } {
  const { cap } = face(o.font);
  const fill = o.fill ?? 1;
  const tracking = o.tracking ?? 0;
  const unit = o.lines.map(l => Math.max(1e-6, textWidth(o.font, l, 1, tracking)));
  let sizes = o.mode === 'uniform' ? unit.map(() => fill / Math.max(...unit)) : unit.map(u => fill / u);
  const min = Math.min(...sizes);
  sizes = sizes.map(s => Math.min(s, min * 1.55));
  const gap = cap * min * 0.32;
  const h = sizes.reduce((a, s) => a + s * cap, 0) + gap * (sizes.length - 1);
  return {
    minSize: min,
    block: {
      h,
      draw: (x, y, w) => {
        let cy = y;
        let out = '';
        o.lines.forEach((line, i) => {
          const size = sizes[i] * w;
          const lw = unit[i] * size;
          const lx = o.align === 'center' ? x + (w - lw) / 2 : x;
          cy += cap * size;
          const color = i === o.accentLine ? o.accent : o.ink;
          out += `<path d="${textPath(o.font, line, lx, cy, size, tracking)}" fill="${color}"/>`;
          cy += gap * w;
        });
        return out;
      },
    },
  };
}

/** Supporting text: tracked capitals, one or two lines, sized from the headline. */
function subBlock(font: FontName, text: string, color: string, headMin: number, align: 'center' | 'left', maxFill = 1): { block: Block; size: number } | null {
  if (!text) return null;
  const tracking = 0.12;
  const { cap } = face(font);
  const want = headMin * 0.3;
  let lines = [text];
  let unit = [textWidth(font, text, 1, tracking)];
  if (maxFill / unit[0] < want * 0.6 && words(text).length > 1) {
    lines = balance(text, 2, font, tracking);
    unit = lines.map(l => textWidth(font, l, 1, tracking));
  }
  const size = Math.min(want, maxFill / Math.max(...unit));
  const gap = cap * size * 0.7;
  const h = lines.length * cap * size + gap * (lines.length - 1);
  return {
    size,
    block: {
      h,
      draw: (x, y, w) => {
        let cy = y;
        let out = '';
        lines.forEach((line, i) => {
          const s = size * w;
          const lw = unit[i] * s;
          cy += cap * s;
          out += `<path d="${textPath(font, line, align === 'center' ? x + (w - lw) / 2 : x, cy, s, tracking)}" fill="${color}"/>`;
          cy += gap * w;
        });
        return out;
      },
    },
  };
}

export function iconSvg(name: string, x: number, y: number, size: number, color: string): string {
  const data = GEAR_ICON_DATA[name];
  if (!data) return '';
  const k = size / 24;
  const children = data.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([a, v]) => `${a}="${esc(String(v))}"`).join(' ')}/>`).join('');
  return `<g transform="translate(${f1(x)} ${f1(y)}) scale(${k.toFixed(4)})" fill="none" stroke="${color}" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">${children}</g>`;
}

function iconBlock(name: string | null | undefined, color: string, size: number, align: 'center' | 'left'): Block | null {
  if (!name || !GEAR_ICON_DATA[name]) return null;
  return { h: size, draw: (x, y, w) => iconSvg(name, align === 'center' ? x + (w - size * w) / 2 : x, y, size * w, color) };
}

function ruleBlock(color: string, thick: number, width: number, align: 'center' | 'left'): Block {
  return { h: thick, draw: (x, y, w) => `<rect x="${f1(align === 'center' ? x + (w - width * w) / 2 : x)}" y="${f1(y)}" width="${f1(width * w)}" height="${f1(thick * w)}" rx="${f1(thick * w / 2)}" fill="${color}"/>` };
}

/** Stacks blocks in a box at the largest width that fits; returns SVG and the width used. */
function compose(blocks: Array<Block | null>, gap: number, box: { x: number; y: number; w: number; h: number }, align: 'center' | 'left' = 'center'): { svg: string; w: number; spans: Map<Block, { y: number; h: number }> } {
  const list = blocks.filter((b): b is Block => Boolean(b));
  const k = list.reduce((a, b) => a + b.h, 0) + gap * Math.max(0, list.length - 1);
  const w = Math.min(box.w, box.h / Math.max(k, 1e-6));
  let y = box.y + (box.h - k * w) / 2;
  const x = align === 'left' ? box.x : box.x + (box.w - w) / 2;
  let svg = '';
  const spans = new Map<Block, { y: number; h: number }>();
  for (const b of list) {
    svg += b.draw(x, y, w);
    spans.set(b, { y, h: b.h * w });
    y += (b.h + gap) * w;
  }
  return { svg, w, spans };
}

// ---------------------------------------------------------------------------
// Line breaks
// ---------------------------------------------------------------------------

/** Splits text into n lines of similar width (exhaustive for short texts). */
export function balance(text: string, n: number, font: FontName, tracking = 0): string[] {
  const ws = words(text);
  if (n <= 1 || ws.length <= 1) return [ws.join(' ')];
  n = Math.min(n, ws.length);
  const width = (a: number, b: number) => textWidth(font, ws.slice(a, b).join(' '), 1, tracking);
  let best: number[] | null = null;
  let bestScore = Infinity;
  const cuts: number[] = [];
  const walk = (start: number, left: number) => {
    if (left === 1) {
      const bounds = [0, ...cuts, ws.length];
      const widths = bounds.slice(1).map((b, i) => width(bounds[i], b));
      const score = Math.max(...widths) - Math.min(...widths) * 0.5;
      if (score < bestScore) { bestScore = score; best = [...cuts]; }
      return;
    }
    for (let c = start + 1; c <= ws.length - left + 1; c++) {
      cuts.push(c);
      walk(c, left - 1);
      cuts.pop();
    }
  };
  if (ws.length <= 12) walk(0, n);
  const bounds = [0, ...(best || Array.from({ length: n - 1 }, (_, i) => Math.round(((i + 1) * ws.length) / n))), ws.length];
  return bounds.slice(1).map((b, i) => ws.slice(bounds[i], b).join(' ')).filter(Boolean);
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

interface Ctx {
  spec: ZoneArtSpec;
  headline: string;
  sub: string;
  garment: string;
  box: { x: number; y: number; w: number; h: number };
  uid: string;
}

interface Drawn { svg: string; headCapPx: number; subCapPx: number; headTop?: number; headH?: number }

type Layout = (lines: string[], c: Ctx) => Drawn;

/** A column (icon, headline, rule, sub) laid out in a box. */
function column(lines: string[], c: Ctx, o: {
  ink: string; accent: string; iconColor: string; subColor: string; mode: 'justify' | 'uniform'; align: 'center' | 'left';
  rule?: boolean; fill?: number; box: Ctx['box']; tracking?: number;
}): Drawn {
  const s = c.spec;
  const head = headlineBlock({ font: s.headlineFont, lines, ink: o.ink, accent: o.accent, accentLine: s.accentLine, mode: o.mode, align: o.align, fill: o.fill, tracking: o.tracking });
  const cap = face(s.headlineFont).cap;
  const capUnit = cap * head.minSize;
  const sub = subBlock(s.subFont, c.sub, o.subColor, head.minSize, o.align, o.fill ?? 1);
  // In a long thin strip (a sleeve) every bit of height goes to the words.
  const strip = o.box.w / o.box.h > 3.2;
  const blocks = [
    strip ? null : iconBlock(s.icon, o.iconColor, capUnit * 1.5, o.align),
    head.block,
    o.rule && !strip ? ruleBlock(o.accent, capUnit * 0.09, 0.28, o.align) : null,
    sub?.block ?? null,
  ];
  const { svg, w, spans } = compose(blocks, capUnit * (strip ? 0.25 : 0.38), o.box, o.align);
  const span = spans.get(head.block);
  return { svg, headCapPx: capUnit * w, subCapPx: sub ? face(s.subFont).cap * sub.size * w : 0, headTop: span?.y, headH: span?.h };
}

const inset = (b: Ctx['box'], dx: number, dy: number) => ({ x: b.x + dx, y: b.y + dy, w: Math.max(1, b.w - 2 * dx), h: Math.max(1, b.h - 2 * dy) });
const onGarment = (color: string, garment: string) => (contrast(color, garment) >= 3 ? color : readableOn(garment));

const LAYOUTS: Record<ZoneArtSpec['template'], Layout> = {
  BOLD_STACK: (lines, c) => {
    const { ink, accent } = c.spec.colors;
    return column(lines, c, { ink, accent, iconColor: accent, subColor: ink, mode: 'justify', align: 'center', rule: true, box: c.box });
  },

  SPLIT_TONE: (lines, c) => {
    const { ink, accent } = c.spec.colors;
    const spec = { ...c.spec, accentLine: c.spec.accentLine ?? 0 };
    const barW = Math.min(c.box.w, c.box.h) * 0.035;
    const inner = { x: c.box.x + barW * 2.2, y: c.box.y, w: c.box.w - barW * 2.2, h: c.box.h };
    const d = column(lines, { ...c, spec }, { ink, accent, iconColor: accent, subColor: ink, mode: 'uniform', align: 'left', box: inner });
    // Accent bar beside the headline, as tall as the headline.
    const bar = `<rect x="${f1(c.box.x)}" y="${f1(d.headTop ?? c.box.y)}" width="${f1(barW)}" height="${f1(d.headH ?? c.box.h)}" rx="${f1(barW / 2)}" fill="${accent}"/>`;
    return { ...d, svg: bar + d.svg };
  },

  SAFETY_PANEL: (lines, c) => {
    const { ink, accent, panel } = c.spec.colors;
    const b = c.box;
    const r = Math.min(b.w, b.h) * 0.06;
    const band = b.h * 0.1;
    const stripeColor = contrast(ink, panel) >= 3 ? ink : readableOn(panel);
    const stripes = (y: number) => {
      const sw = band * 0.75;
      let d = '';
      for (let x = b.x - band * 2; x < b.x + b.w + band; x += sw * 2) d += `M${f1(x)} ${f1(y + band)}L${f1(x + band)} ${f1(y)}L${f1(x + band + sw)} ${f1(y)}L${f1(x + sw)} ${f1(y + band)}Z`;
      return `<path d="${d}" fill="${stripeColor}"/>`;
    };
    const clip = `clip_${c.uid}`;
    const bg = `<defs><clipPath id="${clip}"><rect x="${f1(b.x)}" y="${f1(b.y)}" width="${f1(b.w)}" height="${f1(b.h)}" rx="${f1(r)}"/></clipPath></defs>`
      + `<rect x="${f1(b.x)}" y="${f1(b.y)}" width="${f1(b.w)}" height="${f1(b.h)}" rx="${f1(r)}" fill="${panel}"/>`
      + `<g clip-path="url(#${clip})">${stripes(b.y)}${stripes(b.y + b.h - band)}</g>`;
    const iconColor = contrast(accent, panel) >= 3 ? accent : ink;
    const inner = inset({ x: b.x, y: b.y + band, w: b.w, h: b.h - band * 2 }, b.w * 0.08, (b.h - band * 2) * 0.1);
    const d = column(lines, c, { ink, accent: contrast(accent, panel) >= 3 ? accent : ink, iconColor, subColor: ink, mode: 'justify', align: 'center', box: inner });
    return { ...d, svg: bg + d.svg };
  },

  EMBLEM: (lines, c) => {
    const { ink, accent, panel } = c.spec.colors;
    const b = c.box;
    const ringColor = contrast(accent, panel) >= 1.8 ? accent : ink;
    const iconColor = contrast(accent, panel) >= 3 ? accent : ink;
    const ratio = b.w / b.h;
    let shape: string;
    let inner: Ctx['box'];
    if (ratio > 0.75 && ratio < 1.35) {
      const D = Math.min(b.w, b.h);
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const t1 = D * 0.028, t2 = D * 0.01;
      shape = `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(D / 2)}" fill="${panel}"/>`
        + `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(D / 2 - t1 * 1.6)}" fill="none" stroke="${ringColor}" stroke-width="${f1(t1)}"/>`
        + `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(D / 2 - t1 * 3.4)}" fill="none" stroke="${ringColor}" stroke-width="${f1(t2)}"/>`;
      const side = D * 0.56;
      inner = { x: cx - side / 2, y: cy - side / 2, w: side, h: side };
    } else {
      const h = Math.min(b.h, b.w / 2.2);
      const w = b.w;
      const y = b.y + (b.h - h) / 2;
      const t1 = h * 0.045, t2 = h * 0.018;
      shape = `<rect x="${f1(b.x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(h / 2)}" fill="${panel}"/>`
        + `<rect x="${f1(b.x + t1 * 1.6)}" y="${f1(y + t1 * 1.6)}" width="${f1(w - t1 * 3.2)}" height="${f1(h - t1 * 3.2)}" rx="${f1(h / 2 - t1 * 1.6)}" fill="none" stroke="${ringColor}" stroke-width="${f1(t1)}"/>`
        + `<rect x="${f1(b.x + t1 * 3.6)}" y="${f1(y + t1 * 3.6)}" width="${f1(w - t1 * 7.2)}" height="${f1(h - t1 * 7.2)}" rx="${f1(h / 2 - t1 * 3.6)}" fill="none" stroke="${ringColor}" stroke-width="${f1(t2)}"/>`;
      inner = inset({ x: b.x, y, w, h }, h * 0.5, h * 0.15);
    }
    const d = column(lines, c, { ink, accent: iconColor, iconColor, subColor: ink, mode: 'uniform', align: 'center', box: inner });
    return { ...d, svg: shape + d.svg };
  },

  BANNER: (lines, c) => {
    const { ink, accent, panel } = c.spec.colors;
    const s = c.spec;
    const cap = face(s.headlineFont).cap;
    const unit = lines.map(l => Math.max(1e-6, textWidth(s.headlineFont, l, 1)));
    const size = 0.72 / Math.max(...unit);
    const bandH = cap * size * 1.9;
    const gapB = bandH * 0.14;
    const textOn = contrast(ink, panel) >= 4.5 ? ink : readableOn(panel);
    const bandBlock: Block = {
      h: lines.length * bandH + (lines.length - 1) * gapB,
      draw: (x, y, w) => {
        let out = '';
        lines.forEach((line, i) => {
          const by = y + i * (bandH + gapB) * w;
          const bh = bandH * w;
          const n = bh * 0.32;
          out += `<path d="M${f1(x)} ${f1(by)}H${f1(x + w)}L${f1(x + w - n)} ${f1(by + bh / 2)}L${f1(x + w)} ${f1(by + bh)}H${f1(x)}L${f1(x + n)} ${f1(by + bh / 2)}Z" fill="${panel}"/>`;
          const s2 = size * w;
          const lw = unit[i] * s2;
          out += `<path d="${textPath(s.headlineFont, line, x + (w - lw) / 2, by + (bh + cap * s2) / 2, s2)}" fill="${textOn}"/>`;
        });
        return out;
      },
    };
    const sideColor = onGarment(accent, c.garment);
    const subColor = onGarment(contrast(panel, c.garment) >= 3 ? panel : accent, c.garment);
    const sub = subBlock(s.subFont, c.sub, subColor, size, 'center', 0.9);
    const capUnit = cap * size;
    const { svg, w } = compose([iconBlock(s.icon, sideColor, capUnit * 1.6, 'center'), bandBlock, sub?.block ?? null], capUnit * 0.45, c.box);
    return { svg, headCapPx: capUnit * w, subCapPx: sub ? face(s.subFont).cap * sub.size * w : 0 };
  },

  OUTLINE_STAMP: (lines, c) => {
    const { ink, accent } = c.spec.colors;
    const b = c.box;
    const m = Math.min(b.w, b.h);
    const t1 = m * 0.022, t2 = m * 0.008;
    const r = m * 0.05;
    const frame = `<rect x="${f1(b.x + t1 / 2)}" y="${f1(b.y + t1 / 2)}" width="${f1(b.w - t1)}" height="${f1(b.h - t1)}" rx="${f1(r)}" fill="none" stroke="${ink}" stroke-width="${f1(t1)}"/>`
      + `<rect x="${f1(b.x + t1 * 2.4)}" y="${f1(b.y + t1 * 2.4)}" width="${f1(b.w - t1 * 4.8)}" height="${f1(b.h - t1 * 4.8)}" rx="${f1(Math.max(0, r - t1 * 2))}" fill="none" stroke="${accent}" stroke-width="${f1(t2)}"/>`;
    const inner = inset(b, m * 0.12, m * 0.12);
    const d = column(lines, c, { ink, accent, iconColor: accent, subColor: accent, mode: 'uniform', align: 'center', rule: true, box: inner, tracking: 0.03 });
    return { ...d, svg: frame + d.svg };
  },
};

// ---------------------------------------------------------------------------
// Zone
// ---------------------------------------------------------------------------

function qrSvg(url: string, x: number, y: number, side: number): string {
  const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const n = qr.modules.size;
  const quiet = 2;
  const cell = side / (n + quiet * 2);
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.modules.get(r, c)) d += `M${f1(x + (c + quiet) * cell)} ${f1(y + (r + quiet) * cell)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`;
    }
  }
  return `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(side)}" height="${f1(side)}" rx="${f1(cell)}" fill="#ffffff"/><path d="${d}" fill="#000000"/>`;
}

const isHttps = (u: unknown): u is string => {
  if (typeof u !== 'string' || u.length > 500) return false;
  try { return new URL(u).protocol === 'https:'; } catch { return false; }
};

/**
 * Chooses headline line breaks: the split that gives the largest letters, or
 * the spec's own breaks when they are nearly as large (an art director's
 * choice is kept unless it makes the words clearly harder to read).
 */
function chooseLines(spec: ZoneArtSpec, headline: string, c: Ctx, layout: Layout): { lines: string[]; drawn: Drawn } {
  const n = words(headline).length;
  let best: { lines: string[]; drawn: Drawn } | null = null;
  for (let k = 1; k <= Math.min(4, n); k++) {
    const lines = balance(headline, k, spec.headlineFont);
    const drawn = layout(lines, c);
    if (!best || drawn.headCapPx > best.drawn.headCapPx * 1.04) best = { lines, drawn };
  }
  if (spec.lines?.length) {
    const lines = spec.lines.map(l => drawable(spec.headlineFont, l.toUpperCase())).filter(Boolean);
    const drawn = layout(lines, c);
    if (!best || drawn.headCapPx >= best.drawn.headCapPx * 0.8) return { lines, drawn };
  }
  return best!;
}

/**
 * The zone's artwork as SVG. `background` fills the area with the garment color
 * (for previews); print files are transparent.
 */
export function designZoneSvg(zone: GearDesignZoneConfig, spec: ZoneArtSpec, widthPx: number, heightPx: number, opts: { garment: GearColor; background?: boolean; dpi?: number }): { svg: string; metrics: DesignMetrics } {
  const W = Math.round(widthPx);
  const H = Math.round(heightPx);
  const dpi = opts.dpi || PRINT_DPI;
  const garment = GARMENT_HEX[opts.garment] || '#121316';
  const pad = Math.round(Math.min(W, H) * 0.04);
  const parts: string[] = [];
  if (opts.background) parts.push(`<rect width="${W}" height="${H}" fill="${garment}"/>`);

  let box = { x: pad, y: pad, w: W - pad * 2, h: H - pad * 2 };
  if (zone.qrCodeEnabled && isHttps(zone.qrCodeUrl)) {
    const gap = pad;
    const position = zone.qrCodePosition || 'NEXT_TO_TEXT';
    if (position === 'NEXT_TO_TEXT' && box.w >= box.h) {
      const side = Math.min(box.h, Math.round(box.w * 0.4));
      parts.push(qrSvg(zone.qrCodeUrl, box.x, box.y + (box.h - side) / 2, side));
      box = { x: box.x + side + gap, y: box.y, w: box.w - side - gap, h: box.h };
    } else {
      const side = Math.min(box.w, Math.round(box.h * 0.45));
      const below = position === 'BELOW_TEXT';
      parts.push(qrSvg(zone.qrCodeUrl, box.x + (box.w - side) / 2, below ? box.y + box.h - side : box.y, side));
      box = { x: box.x, y: below ? box.y : box.y + side + gap, w: box.w, h: box.h - side - gap };
    }
  }

  const headline = drawable(spec.headlineFont, String(zone.sponsorMessage || '').trim().toUpperCase());
  const sub = spec.hideSub ? '' : drawable(spec.subFont, String(zone.subMessage || '').trim().toUpperCase());
  const warnings: string[] = [];
  let headCapPx = 0, subCapPx = 0;
  const sideways = box.h > box.w * 1.6;

  if (headline && box.w > 4 && box.h > 4) {
    const local = sideways ? { x: 0, y: 0, w: box.h, h: box.w } : box;
    const c: Ctx = { spec, headline, sub, garment, box: local, uid: crypto.randomBytes(4).toString('hex') };
    const { drawn } = chooseLines(spec, headline, c, LAYOUTS[spec.template]);
    headCapPx = drawn.headCapPx;
    subCapPx = drawn.subCapPx;
    parts.push(sideways ? `<g transform="translate(${f1(box.x)} ${f1(box.y + box.h)}) rotate(-90)">${drawn.svg}</g>` : drawn.svg);
  }

  const headIn = headCapPx / dpi;
  const subIn = subCapPx / dpi;
  if (headline && headIn < 0.4) warnings.push(`The headline letters are only ${headIn.toFixed(2)}" tall here; hard to read from a few steps away. Use fewer words.`);
  if (sub && subIn > 0 && subIn < 0.15) warnings.push(`The supporting text is only ${subIn.toFixed(2)}" tall; it won't be readable on the street. Shorten it or leave it off this area.`);

  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`,
    metrics: { headlineCapIn: Math.round(headIn * 100) / 100, subCapIn: Math.round(subIn * 100) / 100, sideways, warnings },
  };
}

/** PNG of the zone. Very large areas are scaled down (Fourthwall scales to fit). */
export async function renderDesignPng(zone: GearDesignZoneConfig, spec: ZoneArtSpec, widthPx: number, heightPx: number, opts: { garment: GearColor; background?: boolean; dpi?: number; maxSide?: number }): Promise<{ png: Buffer; width: number; height: number; metrics: DesignMetrics }> {
  const shrink = Math.min(1, (opts.maxSide || MAX_SIDE) / Math.max(widthPx, heightPx));
  const w = Math.max(32, Math.round(widthPx * shrink));
  const h = Math.max(32, Math.round(heightPx * shrink));
  // Metrics are measured at full print size (the drawing scales with it).
  const { svg, metrics } = designZoneSvg(zone, spec, w, h, { ...opts, dpi: (opts.dpi || PRINT_DPI) * shrink });
  const png = await sharp(Buffer.from(svg), { density: 72 }).png({ compressionLevel: 9 }).toBuffer();
  return { png, width: w, height: h, metrics };
}
