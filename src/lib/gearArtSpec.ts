// The design spec for one apparel print zone, written by the AI art director
// (src/server/gearArtDirector.ts) and drawn by src/server/gearDesigner.ts.
//
// The spec only chooses HOW the advertiser's text looks: template, fonts,
// colors, line breaks, an icon. The words themselves always come from the zone
// (sponsorMessage / subMessage), so the AI can never change what is printed;
// wording suggestions are returned separately for the advertiser to accept.
//
// Shared by the browser and the server: no DOM or Node APIs.

import type { GearColor, GearDesignZoneConfig } from '../types';

export const ART_TEMPLATES = ['BOLD_STACK', 'SAFETY_PANEL', 'EMBLEM', 'BANNER', 'SPLIT_TONE', 'OUTLINE_STAMP'] as const;
export type ArtTemplate = typeof ART_TEMPLATES[number];

export const ART_TEMPLATE_INFO: Record<ArtTemplate, string> = {
  BOLD_STACK: 'Poster-style stacked headline, each line sized to fill the width, with an optional icon and an accent line.',
  SAFETY_PANEL: 'A solid color panel with hazard-stripe bands top and bottom; high visibility.',
  EMBLEM: 'A round badge (or pill on wide areas) with a double ring, icon on top and the headline inside.',
  BANNER: 'The headline knocked out of a solid ribbon band with notched ends; supporting text below.',
  SPLIT_TONE: 'Left-aligned editorial headline with a thick accent bar; first line in the accent color.',
  OUTLINE_STAMP: 'Double outline border like a stamp or label, centered headline, small icons beside the supporting text.',
};

export const ART_HEADLINE_FONTS = ['ANTON', 'BEBAS', 'ARCHIVO_BLACK', 'OSWALD', 'MONTSERRAT_BLACK', 'ALFA_SLAB'] as const;
export type ArtHeadlineFont = typeof ART_HEADLINE_FONTS[number];
export const ART_SUB_FONTS = ['INTER', 'MONTSERRAT', 'OSWALD'] as const;
export type ArtSubFont = typeof ART_SUB_FONTS[number];

export const ART_FONT_INFO: Record<ArtHeadlineFont | ArtSubFont, string> = {
  ANTON: 'Anton: tall, condensed, very heavy. Loud and sporty.',
  BEBAS: 'Bebas Neue: clean condensed capitals. Modern and urban.',
  ARCHIVO_BLACK: 'Archivo Black: wide grotesque, heavy. Confident and corporate.',
  OSWALD: 'Oswald (bold): condensed gothic. Utility and transport.',
  MONTSERRAT_BLACK: 'Montserrat Black: geometric, friendly, heavy. Consumer brands.',
  ALFA_SLAB: 'Alfa Slab One: chunky slab serif. Food, retro, craft.',
  INTER: 'Inter: neutral sans for supporting text.',
  MONTSERRAT: 'Montserrat (semi-bold): geometric sans for supporting text.',
};

export const ART_ICONS = [
  'shield-check', 'bike', 'truck', 'package', 'map-pin', 'zap', 'heart-handshake', 'star', 'coffee', 'wrench',
  'fuel', 'hard-hat', 'siren', 'store', 'utensils', 'smartphone', 'badge-check', 'leaf', 'car', 'rocket',
  'flame', 'thumbs-up', 'trophy', 'sparkles', 'piggy-bank', 'users', 'navigation', 'clock', 'gift', 'pizza',
] as const;
export type ArtIcon = typeof ART_ICONS[number];

export interface ZoneArtSpec {
  version: 1;
  template: ArtTemplate;
  headlineFont: ArtHeadlineFont;
  subFont: ArtSubFont;
  // ink: main text; accent: highlights, rules, rings; panel: filled shapes (panel/banner/emblem).
  colors: { ink: string; accent: string; panel: string };
  // Headline line breaks; must contain exactly the headline's words, in order.
  lines?: string[];
  // Index of the headline line drawn in the accent color.
  accentLine?: number;
  icon?: ArtIcon | null;
  // Leave the supporting text off this zone (e.g. a tiny sleeve). The advertiser sees it in the preview.
  hideSub?: boolean;
}

// Approximate printed garment colors (for contrast checks and previews).
export const GARMENT_HEX: Record<GearColor, string> = {
  BLACK: '#121316',
  NAVY: '#1c2541',
  NEON_LIME: '#c6f432',
  STEALTH_CHARCOAL: '#3b3f45',
  SAFETY_ORANGE: '#ff6a13',
  WHITE: '#ffffff',
};

const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHex = (c: unknown): c is string => typeof c === 'string' && HEX.test(c);

function luminance(hex: string): number {
  const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}

/** WCAG contrast ratio between two #rrggbb colors (1 to 21). */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** Black or white, whichever reads better on the background. */
export const readableOn = (bg: string): string => (contrast('#ffffff', bg) >= contrast('#111111', bg) ? '#ffffff' : '#111111');

/** Templates that put the headline on a filled panel rather than on the garment. */
export const ON_PANEL: Record<ArtTemplate, boolean> = {
  BOLD_STACK: false, SAFETY_PANEL: true, EMBLEM: true, BANNER: true, SPLIT_TONE: false, OUTLINE_STAMP: false,
};

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9&$%@#!?'.,-]/g, '');

/** True when the lines contain exactly the headline's words, in order (case aside). */
export function linesMatch(lines: string[], headline: string): boolean {
  const a = words(lines.join(' ')).map(norm);
  const b = words(headline).map(norm);
  return a.length === b.length && a.every((w, i) => w === b[i]);
}

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

/**
 * Cleans a spec from the AI or the browser: unknown values fall back, line
 * breaks that change the words are dropped, and colors are fixed so the text
 * stays readable on the garment (or on the panel, for panel templates).
 * Returns null when it isn't a spec at all.
 */
export function sanitizeArtSpec(raw: unknown, zone: Pick<GearDesignZoneConfig, 'sponsorMessage'>, garment: GearColor): ZoneArtSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, any>;
  const template = pick(r.template, ART_TEMPLATES, 'BOLD_STACK');
  const garmentHex = GARMENT_HEX[garment] || '#121316';
  const c = (r.colors && typeof r.colors === 'object') ? r.colors : {};
  let ink = isHex(c.ink) ? c.ink.toLowerCase() : readableOn(garmentHex);
  let accent = isHex(c.accent) ? c.accent.toLowerCase() : '#fbbf24';
  let panel = isHex(c.panel) ? c.panel.toLowerCase() : accent;

  if (ON_PANEL[template]) {
    // The panel must stand out from the garment, and the text from the panel.
    if (contrast(panel, garmentHex) < 1.6) panel = readableOn(garmentHex) === '#ffffff' ? '#f5f5f4' : '#111111';
    if (contrast(ink, panel) < 4.5) ink = readableOn(panel);
    if (contrast(accent, panel) < 1.8 && template !== 'SAFETY_PANEL') accent = ink;
  } else {
    if (contrast(ink, garmentHex) < 4.5) ink = readableOn(garmentHex);
    if (contrast(accent, garmentHex) < 3) accent = ink;
  }

  const headline = String(zone.sponsorMessage || '');
  let lines: string[] | undefined;
  if (Array.isArray(r.lines) && r.lines.length >= 1 && r.lines.length <= 5) {
    const ls = r.lines.map((l: unknown) => String(l ?? '').trim()).filter(Boolean).slice(0, 5);
    if (ls.length && linesMatch(ls, headline)) lines = ls.map((l: string) => l.slice(0, 60));
  }
  const accentLine = Number.isInteger(r.accentLine) && r.accentLine >= 0 && r.accentLine < (lines?.length ?? 5) ? r.accentLine : undefined;
  const icon = r.icon === null || r.icon === undefined || r.icon === 'none' ? null : pick(r.icon, ART_ICONS, 'star');

  return {
    version: 1,
    template,
    headlineFont: pick(r.headlineFont, ART_HEADLINE_FONTS, 'ANTON'),
    subFont: pick(r.subFont, ART_SUB_FONTS, 'INTER'),
    colors: { ink, accent, panel },
    ...(lines ? { lines } : {}),
    ...(accentLine !== undefined ? { accentLine } : {}),
    icon,
    ...(r.hideSub === true ? { hideSub: true } : {}),
  };
}
