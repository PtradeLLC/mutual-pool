// Fonts for apparel artwork. The text is drawn as vector outlines (opentype.js),
// so the print file looks the same on every machine and widths are measured
// exactly. Fonts come from @fontsource packages (SIL Open Font License).
import fs from 'fs';
import path from 'path';
import opentype from 'opentype.js';
import type { ArtHeadlineFont, ArtSubFont } from '../lib/gearArtSpec';

export type FontName = ArtHeadlineFont | ArtSubFont;

const FILES: Record<FontName, string> = {
  ANTON: '@fontsource/anton/files/anton-latin-400-normal.woff',
  BEBAS: '@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff',
  ARCHIVO_BLACK: '@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff',
  OSWALD: '@fontsource/oswald/files/oswald-latin-700-normal.woff',
  MONTSERRAT_BLACK: '@fontsource/montserrat/files/montserrat-latin-900-normal.woff',
  ALFA_SLAB: '@fontsource/alfa-slab-one/files/alfa-slab-one-latin-400-normal.woff',
  INTER: '@fontsource/inter/files/inter-latin-600-normal.woff',
  MONTSERRAT: '@fontsource/montserrat/files/montserrat-latin-600-normal.woff',
};

export interface Face {
  font: opentype.Font;
  /** Cap height, ascender and descender as fractions of the font size. */
  cap: number;
  ascent: number;
  descent: number;
}

const cache = new Map<FontName, Face>();

function resolveFile(rel: string): string {
  const candidates = [path.join(process.cwd(), 'node_modules', rel)];
  try { candidates.push(require.resolve(rel)); } catch { /* not resolvable from here */ }
  const found = candidates.find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } });
  if (!found) throw new Error(`Font file not found: ${rel}`);
  return found;
}

export function face(name: FontName): Face {
  const hit = cache.get(name);
  if (hit) return hit;
  const font = opentype.loadSync(resolveFile(FILES[name]));
  const upm = font.unitsPerEm;
  const os2 = (font.tables as any).os2 || {};
  const capUnits = os2.sCapHeight || (font.charToGlyph('H').getBoundingBox().y2) || upm * 0.7;
  const f: Face = { font, cap: capUnits / upm, ascent: font.ascender / upm, descent: Math.abs(font.descender) / upm };
  cache.set(name, f);
  return f;
}

/** Replaces characters the font can't draw (accents are stripped, others dropped). */
export function drawable(name: FontName, text: string): string {
  const { font } = face(name);
  let out = '';
  for (const ch of text) {
    if (ch === ' ' || font.charToGlyphIndex(ch) > 0) { out += ch; continue; }
    const plain = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (plain && [...plain].every(c => font.charToGlyphIndex(c) > 0)) out += plain;
  }
  return out;
}

/** Width of the text at `size` px, with `tracking` extra space per letter (fraction of the size). */
export function textWidth(name: FontName, text: string, size: number, tracking = 0): number {
  const { font } = face(name);
  const glyphs = font.stringToGlyphs(text);
  const scale = size / font.unitsPerEm;
  let w = 0;
  for (let i = 0; i < glyphs.length; i++) {
    w += (glyphs[i].advanceWidth || 0) * scale;
    if (i < glyphs.length - 1) w += font.getKerningValue(glyphs[i], glyphs[i + 1]) * scale + tracking * size;
  }
  return w;
}

/** SVG path data for the text with its left end at x and baseline at y. */
export function textPath(name: FontName, text: string, x: number, y: number, size: number, tracking = 0): string {
  const { font } = face(name);
  const glyphs = font.stringToGlyphs(text);
  const scale = size / font.unitsPerEm;
  let cx = x;
  let d = '';
  for (let i = 0; i < glyphs.length; i++) {
    d += glyphs[i].getPath(cx, y, size).toPathData(1);
    cx += (glyphs[i].advanceWidth || 0) * scale;
    if (i < glyphs.length - 1) cx += font.getKerningValue(glyphs[i], glyphs[i + 1]) * scale + tracking * size;
  }
  return d;
}
