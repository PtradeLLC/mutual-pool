// AI illustrations for sponsor gear (Gear Studio).
//
//   1. The advertiser describes a picture ("a steaming coffee cup in front of
//      our city skyline"). OpenAI's image model draws it on a transparent
//      background, briefed for the garment color so it stays visible on it.
//   2. cleanIllustration() removes any backdrop the model drew anyway and
//      knocks out colors close to the garment color (they would vanish into
//      the fabric). If too much of the art would vanish, the picture is drawn
//      again with a stricter brief.
//   3. composeIllustratedZone() places the picture and the advertiser's exact
//      words (drawn by our own renderer, never by the image model, which can
//      misspell) in one print file: picture on top and text below on tall
//      print areas, side by side on wide ones.
//
// Pictures never contain text, logos or brand marks: the brand's words come
// from the advertiser, and its logo only from the advertiser's own upload.
import sharp from 'sharp';
import type { GearColor } from '../types';
import { GARMENT_HEX } from '../lib/gearArtSpec';

export const ILLUSTRATION_MODEL = () => process.env.GEAR_IMAGE_MODEL || 'gpt-image-2.5-sunburst';
const LONG_SIDE = () => Math.min(2560, Math.max(1024, Number(process.env.GEAR_IMAGE_LONG_SIDE) || 2048));
const TIMEOUT_MS = 150_000;
/** Above this share of the picture vanishing into the garment, it's drawn again. */
export const MAX_CLASH = 0.25;
/** Print areas smaller than this (shorter side, px) are text only. */
export const MIN_ILLUSTRATION_SIDE = 1200;

const STUB = () => process.env.GEAR_ILLUSTRATIONS === 'stub';
export const illustrationsEnabled = () => STUB() || (Boolean(process.env.OPENAI_API_KEY) && process.env.GEAR_ILLUSTRATIONS !== 'off');

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export interface Box { left: number; top: number; width: number; height: number }

/** Where the picture and the text go in a print area. */
export function illustrationLayout(width: number, height: number): { art: Box; text: Box } {
  const W = Math.round(width);
  const H = Math.round(height);
  if (W / H >= 1.15) {
    const artW = Math.round(W * 0.52);
    return { art: { left: 0, top: 0, width: artW, height: H }, text: { left: artW, top: 0, width: W - artW, height: H } };
  }
  const artH = Math.round(H * 0.6);
  return { art: { left: 0, top: 0, width: W, height: artH }, text: { left: 0, top: artH, width: W, height: H - artH } };
}

export const canIllustrate = (width: number, height: number) => Math.min(width, height) >= MIN_ILLUSTRATION_SIDE;

/** An OpenAI size string for the picture's box: its shape, long side ~2048, multiples of 16. */
export function generationSize(boxW: number, boxH: number): string {
  const ratio = Math.min(3, Math.max(1 / 3, boxW / boxH));
  const L = LONG_SIDE();
  let w = ratio >= 1 ? L : L * ratio;
  let h = ratio >= 1 ? L / ratio : L;
  const MIN_PIXELS = 655_360;
  if (w * h < MIN_PIXELS) { const k = Math.sqrt(MIN_PIXELS / (w * h)); w *= k; h *= k; }
  const r16 = (n: number) => Math.max(16, Math.round(n / 16) * 16);
  return `${r16(w)}x${r16(h)}`;
}

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

const GARMENT_NAME: Record<GearColor, string> = {
  BLACK: 'black', NAVY: 'dark navy', STEALTH_CHARCOAL: 'dark charcoal grey', WHITE: 'white', NEON_LIME: 'neon lime green', SAFETY_ORANGE: 'safety orange',
};

/** What colors to use and avoid on each garment, so the picture stays visible. */
export function paletteGuidance(garment: GearColor): string {
  switch (garment) {
    case 'BLACK': case 'NAVY': case 'STEALTH_CHARCOAL':
      return `It prints on a ${GARMENT_NAME[garment]} garment, so use light and bright inks (white, cream, bright colors). No large black or very dark areas; make outlines light or colored, not black.`;
    case 'WHITE':
      return 'It prints on a white garment, so use bold, saturated or dark inks. No large white or very pale areas; make outlines dark.';
    case 'NEON_LIME':
      return 'It prints on a neon lime green garment, so avoid lime, yellow-green and pale yellow. Use black, charcoal, deep blue, white and other strong colors.';
    case 'SAFETY_ORANGE':
      return 'It prints on a bright safety-orange garment, so avoid orange and red-orange. Use black, white, deep blue, yellow and other strong colors.';
    default:
      return '';
  }
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function illustrationPrompt(input: { idea: string; gearName: string; garment: GearColor; strict?: boolean }): string {
  return [
    `Bold, professional print illustration for courier work apparel (${clean(input.gearName, 80)}): ${clean(input.idea, 400)}.`,
    paletteGuidance(input.garment),
    input.strict ? `Important: every part of the picture must stand out clearly against ${GARMENT_NAME[input.garment]} fabric; anything ${GARMENT_NAME[input.garment]} will be invisible.` : '',
    'Limited flat-color palette, clean vector-like shapes, crisp edges and a strong silhouette that reads from several metres away. No photo realism, no fine gradients that band in print.',
    'The subject is isolated and centered on a fully transparent background, with no border, frame, backdrop, mockup or garment shown.',
    'Absolutely no text, letters, numbers, words, logos, brand marks or watermarks anywhere in the image.',
  ].filter(Boolean).join(' ');
}

// ---------------------------------------------------------------------------
// OpenAI
// ---------------------------------------------------------------------------

export class IllustrationError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

export async function openaiImages(prompt: string, size: string, n: number): Promise<Buffer[]> {
  if (STUB()) return Promise.all(Array.from({ length: n }, (_, i) => stubPicture(size, i)));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: ILLUSTRATION_MODEL(), prompt, size, quality: 'high', background: 'transparent', output_format: 'png', n }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) {
      const code = String(j?.error?.code || '');
      if (code === 'moderation_blocked' || /safety|policy/i.test(String(j?.error?.message))) throw new IllustrationError("That description can't be illustrated. Try describing the picture differently.", 400);
      if (r.status === 429) throw new IllustrationError('The illustrator is busy. Please try again in a minute.', 503);
      console.warn(`[gear illustration] OpenAI ${r.status}:`, String(j?.error?.message || '').slice(0, 300));
      throw new IllustrationError(`The illustrator is unavailable right now (${r.status}).`, 503);
    }
    const out = (j?.data || []).map((d: any) => (d?.b64_json ? Buffer.from(d.b64_json, 'base64') : null)).filter(Boolean) as Buffer[];
    if (!out.length) throw new IllustrationError('The illustrator returned no picture. Please try again.');
    return out;
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw new IllustrationError('The illustrator took too long. Please try again.', 504);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tests and offline development: a two-tone badge on a transparent background,
 * with a near-black ring (knocked out on black garments). No network call.
 */
async function stubPicture(size: string, i: number): Promise<Buffer> {
  const [w, h] = size.split('x').map(Number);
  const r = Math.round(Math.min(w, h) * 0.4);
  const fill = ['#f59e0b', '#38bdf8', '#e11d48', '#84cc16'][i % 4];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><circle cx="${w / 2}" cy="${h / 2}" r="${r}" fill="#131416"/><circle cx="${w / 2}" cy="${h / 2}" r="${Math.round(r * 0.8)}" fill="${fill}"/><rect x="${w / 2 - r * 0.3}" y="${h / 2 - r * 0.3}" width="${r * 0.6}" height="${r * 0.6}" fill="#ffffff"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

// ---------------------------------------------------------------------------
// Cleaning: backdrop removal and garment-color knockout
// ---------------------------------------------------------------------------

const hexRgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? h.split('').map(c => c + c).join('') : h.slice(0, 6);
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
};
const dist = (d: Buffer | Uint8Array, i: number, c: [number, number, number]) => Math.hypot(d[i] - c[0], d[i + 1] - c[1], d[i + 2] - c[2]);

/** Colors this close to the garment are removed; up to FADE they fade out. */
const KNOCKOUT = 34;
const FADE = 52;

export interface CleanResult { png: Buffer; width: number; height: number; clash: number; backdropRemoved: boolean }

export async function cleanIllustration(input: Buffer, garment: GearColor): Promise<CleanResult> {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  const px = (x: number, y: number) => (y * W + x) * 4;

  // 1. A backdrop the model drew anyway: an opaque border. Flood-fill it away
  //    from the edges (only pixels close to the border's color).
  let borderOpaque = 0;
  let borderCount = 0;
  const borderPixels: number[] = [];
  for (let x = 0; x < W; x++) { borderPixels.push(px(x, 0), px(x, H - 1)); }
  for (let y = 1; y < H - 1; y++) { borderPixels.push(px(0, y), px(W - 1, y)); }
  const sum = [0, 0, 0];
  for (const i of borderPixels) { borderCount++; if (data[i + 3] > 200) { borderOpaque++; sum[0] += data[i]; sum[1] += data[i + 1]; sum[2] += data[i + 2]; } }
  let backdropRemoved = false;
  if (borderOpaque / borderCount > 0.6) {
    const bg: [number, number, number] = [sum[0] / borderOpaque, sum[1] / borderOpaque, sum[2] / borderOpaque];
    const seen = new Uint8Array(W * H);
    const stack: number[] = [];
    for (const i of borderPixels) { const p = i / 4; if (!seen[p] && data[i + 3] > 0 && dist(data, i, bg) < 40) { seen[p] = 1; stack.push(p); } }
    while (stack.length) {
      const p = stack.pop()!;
      data[p * 4 + 3] = 0;
      const x = p % W;
      const y = (p - x) / W;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx;
        if (seen[q]) continue;
        seen[q] = 1;
        if (data[q * 4 + 3] > 0 && dist(data, q * 4, bg) < 40) stack.push(q);
      }
    }
    backdropRemoved = true;
  }

  // 2. Knock out the garment's own color: it would vanish into the fabric anyway.
  const g = hexRgb(GARMENT_HEX[garment] || '#121316');
  let opaque = 0;
  let knocked = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 16) continue;
    opaque++;
    const d = dist(data, i, g);
    if (d <= KNOCKOUT) { data[i + 3] = 0; knocked++; }
    else if (d < FADE) data[i + 3] = Math.round(a * (d - KNOCKOUT) / (FADE - KNOCKOUT));
  }
  const clash = opaque ? knocked / opaque : 1;

  // 3. Trim to the picture.
  const png = await sharp(data, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
  const trimmed = await sharp(png).trim({ threshold: 1 }).png().toBuffer({ resolveWithObject: true }).catch(() => null);
  const out = trimmed ?? { data: png, info: { width: W, height: H } };
  return { png: out.data, width: out.info.width, height: out.info.height, clash: Math.round(clash * 1000) / 1000, backdropRemoved };
}

// ---------------------------------------------------------------------------
// Generating options
// ---------------------------------------------------------------------------

export interface IllustrationOption { png: Buffer; width: number; height: number; clash: number; prompt: string; redrawn: boolean }

/**
 * Draws `count` pictures for a print area. Any that would mostly vanish into
 * the garment is drawn again once with a stricter brief; the better one is kept.
 */
export async function makeIllustrations(input: { idea: string; gearName: string; garment: GearColor; zoneWidth: number; zoneHeight: number; count?: number }): Promise<IllustrationOption[]> {
  const { art } = illustrationLayout(input.zoneWidth, input.zoneHeight);
  const size = generationSize(art.width, art.height);
  const prompt = illustrationPrompt(input);
  const raw = await openaiImages(prompt, size, Math.min(4, Math.max(1, input.count || 2)));
  const options: IllustrationOption[] = [];
  for (const img of raw) {
    let best: IllustrationOption = { ...(await cleanIllustration(img, input.garment)), prompt, redrawn: false };
    if (best.clash > MAX_CLASH) {
      const strictPrompt = illustrationPrompt({ ...input, strict: true });
      try {
        const [again] = await openaiImages(strictPrompt, size, 1);
        const second = { ...(await cleanIllustration(again, input.garment)), prompt: strictPrompt, redrawn: true };
        if (second.clash < best.clash) best = second;
      } catch (err) {
        console.warn('[gear illustration] redraw failed:', (err as Error)?.message);
      }
    }
    options.push(best);
  }
  return options.sort((a, b) => a.clash - b.clash);
}

/** Smaller, lighter copy to store (WebP keeps transparency). */
export async function storableIllustration(png: Buffer): Promise<{ data: Buffer; width: number; height: number }> {
  const out = await sharp(png).webp({ quality: 92, alphaQuality: 100, effort: 5 }).toBuffer({ resolveWithObject: true });
  return { data: out.data, width: out.info.width, height: out.info.height };
}

// ---------------------------------------------------------------------------
// Composition
// ---------------------------------------------------------------------------

/**
 * One print file: the picture in its box and the text (a transparent PNG drawn
 * by `drawText` for the text box) in the other. Very large areas are scaled to
 * maxSide, like the text-only print files.
 */
export async function composeIllustratedZone(opts: {
  illustration: Buffer;
  widthPx: number;
  heightPx: number;
  maxSide: number;
  drawText: (width: number, height: number) => Promise<Buffer>;
}): Promise<{ png: Buffer; width: number; height: number }> {
  const shrink = Math.min(1, opts.maxSide / Math.max(opts.widthPx, opts.heightPx));
  const W = Math.max(64, Math.round(opts.widthPx * shrink));
  const H = Math.max(64, Math.round(opts.heightPx * shrink));
  const { art, text } = illustrationLayout(W, H);
  const pad = Math.round(Math.min(art.width, art.height) * 0.04);
  const picture = await sharp(opts.illustration)
    .resize({ width: Math.max(16, art.width - 2 * pad), height: Math.max(16, art.height - 2 * pad), fit: 'inside', kernel: 'lanczos3' })
    .png()
    .toBuffer({ resolveWithObject: true });
  const words = await opts.drawText(text.width, text.height);
  const png = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      { input: picture.data, left: art.left + Math.round((art.width - picture.info.width) / 2), top: art.top + Math.round((art.height - picture.info.height) / 2) },
      { input: words, left: text.left, top: text.top },
    ])
    .png({ compressionLevel: 9 })
    .toBuffer();
  return { png, width: W, height: H };
}

// ---------------------------------------------------------------------------
// Looking up stored pictures (set by server.ts, which owns the collection)
// ---------------------------------------------------------------------------

let resolver: ((id: string) => Buffer | null) | null = null;
export function setIllustrationResolver(fn: (id: string) => Buffer | null): void { resolver = fn; }
export function resolveIllustration(id: unknown): Buffer | null {
  if (typeof id !== 'string' || !/^gill_[a-z0-9_]{6,60}$/.test(id) || !resolver) return null;
  return resolver(id);
}
