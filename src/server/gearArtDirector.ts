// AI art direction for sponsor apparel (Gear Studio).
//
//   1. An LLM (OpenAI; then Gemini or Groq as fallbacks) acts as the art director: for the
//      advertiser's exact words it proposes several design specs (template,
//      fonts, colors, line breaks, icon) and, separately, optional wording
//      suggestions. Without either key, built-in presets are used.
//   2. Every spec is cleaned (src/lib/gearArtSpec.ts) and drawn at print
//      proportions on the garment color (src/server/gearDesigner.ts).
//   3. A vision model looks at the rendered previews and scores them; designs
//      with letters too small to read at print size lose points. The best
//      three, in different styles, go back to the advertiser to choose from.
//
// The AI never changes the printed words: suggestions are only applied when
// the advertiser accepts them in Gear Studio.
import crypto from 'crypto';
import sharp from 'sharp';
import { GoogleGenAI, Type } from '@google/genai';
import Groq from 'groq-sdk';
import type { GearColor, GearDesignZoneConfig } from '../types';
import {
  ART_TEMPLATES, ART_TEMPLATE_INFO, ART_HEADLINE_FONTS, ART_SUB_FONTS, ART_FONT_INFO, ART_ICONS, GARMENT_HEX,
  sanitizeArtSpec, type ZoneArtSpec, type ArtIcon,
} from '../lib/gearArtSpec';
import { type DesignMetrics } from './gearDesigner';
import { renderZoneImage } from './gearArtwork';
import { noteAiFailure } from './alerts';

const TEXT_MODEL = () => process.env.GEAR_AI_MODEL || process.env.HERO_TEXT_MODEL || 'gemini-3.7-flash';
const GROQ_MODEL = () => process.env.GEAR_GROQ_MODEL || process.env.HERO_GROQ_MODEL || 'openai/gpt-oss-120b';
const OPENAI_MODEL = () => process.env.GEAR_OPENAI_MODEL || 'gpt-5.5';
const TIMEOUT_MS = 90_000;
const PREVIEW_SIDE = 560;

export interface ArtBrief {
  gearName: string;
  baseColor: GearColor;
  sponsorBrand: string;
  campaignTitle?: string;
  /** What the advertiser told the AI about the brand and the look they want. */
  notes?: string;
  zones: Array<{ zone: GearDesignZoneConfig; widthPx: number; heightPx: number; maxCharacters?: number }>;
}

export interface ArtVariant {
  id: string;
  name: string;
  rationale: string;
  specs: Record<string, ZoneArtSpec>;
  /** JPEG data URLs of each zone on the garment color. */
  previews: Record<string, string>;
  metrics: Record<string, DesignMetrics>;
  score: number | null;
  critique?: string;
}

export interface CopySuggestion { zone: string; headline?: string; sub?: string; why: string }

export interface ArtResult {
  provider: Provider;
  variants: ArtVariant[];
  suggestions: CopySuggestion[];
  notes: string[];
}

interface Candidate {
  name: string;
  rationale: string;
  template: string;
  headlineFont: string;
  subFont: string;
  ink: string;
  accent: string;
  panel: string;
  icon: string | null;
  zones: Array<{ zone: string; lines?: string[]; accentLine?: number; hideSub?: boolean }>;
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

function briefPrompt(b: ArtBrief, count: number): string {
  const garment = GARMENT_HEX[b.baseColor];
  const zones = b.zones.map(z => {
    const inches = `${(z.widthPx / 300).toFixed(1)}" x ${(z.heightPx / 300).toFixed(1)}"`;
    return `- zone "${z.zone.zone}" (${z.zone.label}, ${inches}${z.heightPx > z.widthPx * 1.6 ? ', tall strip: text runs sideways along it' : ''}${z.zone.qrCodeEnabled ? ', includes a QR code' : ''})\n  headline: "${clean(z.zone.sponsorMessage, 120)}"\n  supporting text: "${clean(z.zone.subMessage, 160)}"`;
  }).join('\n');
  return `You are a senior apparel graphic designer. Design sponsor artwork printed (DTG) on ${b.gearName} worn by delivery couriers in the street. People see it for a second or two from 2 to 5 metres away, often on a moving bike, so it must be bold, simple, high-contrast and instantly readable, while looking like a polished brand piece rather than a plain label.

Sponsor: ${clean(b.sponsorBrand, 80)}${b.campaignTitle ? `\nCampaign: ${clean(b.campaignTitle, 120)}` : ''}${b.notes ? `\nWhat the advertiser says about the brand and the look they want: ${clean(b.notes, 600)}` : ''}
Garment color: ${b.baseColor} (${garment}). The artwork sits on this color.

Print areas:
${zones}

HARD RULES
- Never change, add, drop or reorder words. For each zone, "lines" splits that zone's headline into 1 to 4 lines using exactly its words in order (you may change only the line breaks). Aim for lines of similar visual width; short punchy words can stand alone.
- Choose only from these options.
  Templates: ${ART_TEMPLATES.map(t => `${t} (${ART_TEMPLATE_INFO[t]})`).join('; ')}
  Headline fonts: ${ART_HEADLINE_FONTS.map(f => `${f} (${ART_FONT_INFO[f]})`).join('; ')}
  Supporting fonts: ${ART_SUB_FONTS.join(', ')}
  Icons (or null for none): ${ART_ICONS.join(', ')}
- Colors are #rrggbb. "ink" is the main text color, "accent" highlights one headline line, rules and icons, "panel" fills the shape in SAFETY_PANEL, EMBLEM and BANNER (ink must read on the panel there). On other templates ink and accent sit directly on the ${garment} garment and must contrast strongly with it. Use 2 or 3 colors in total, matched to the brand's likely colors when known.
- accentLine: index of the headline line to color with the accent (or -1 for none).
- On a tall strip (sleeve) the text runs sideways along the strip: keep its headline on 1 line, or 2 at most.
- hideSub: true only when a zone is so small that its supporting text could not be read; prefer keeping it.
- Use one consistent style across all zones of a variant (same template, fonts and colors); only line breaks differ per zone.

Make ${count} clearly different variants: different templates and moods (e.g. bold and sporty, clean and premium, retro, high-visibility safety). Give each a short name and a one-sentence rationale an advertiser would understand.

Also suggest better wording where it would really help (optional, at most one per zone): a shorter, punchier headline (${b.zones.map(z => `${z.zone.zone} max ${z.maxCharacters || 40} characters`).join(', ')}) and/or supporting text, with one sentence on why. A suggested headline must keep the sponsor or brand name whenever the current headline contains it (the sponsor is paying to be seen). Do not invent claims, prices, guarantees or facts not in the brief. These are only suggestions; the advertiser decides.`;
}

function responseSchema(): any {
  return {
    type: Type.OBJECT,
    properties: {
      variants: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            rationale: { type: Type.STRING },
            template: { type: Type.STRING, enum: [...ART_TEMPLATES] },
            headlineFont: { type: Type.STRING, enum: [...ART_HEADLINE_FONTS] },
            subFont: { type: Type.STRING, enum: [...ART_SUB_FONTS] },
            ink: { type: Type.STRING },
            accent: { type: Type.STRING },
            panel: { type: Type.STRING },
            icon: { type: Type.STRING, nullable: true, enum: [...ART_ICONS] },
            zones: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  zone: { type: Type.STRING },
                  lines: { type: Type.ARRAY, items: { type: Type.STRING } },
                  accentLine: { type: Type.INTEGER },
                  hideSub: { type: Type.BOOLEAN },
                },
                required: ['zone', 'lines'],
              },
            },
          },
          required: ['name', 'rationale', 'template', 'headlineFont', 'subFont', 'ink', 'accent', 'panel', 'zones'],
        },
      },
      suggestions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: { zone: { type: Type.STRING }, headline: { type: Type.STRING }, sub: { type: Type.STRING }, why: { type: Type.STRING } },
          required: ['zone', 'why'],
        },
      },
    },
    required: ['variants'],
  };
}

const JSON_SHAPE = `Reply with one JSON object and nothing else, in this shape:
{"variants":[{"name":"","rationale":"","template":"","headlineFont":"","subFont":"","ink":"#ffffff","accent":"#fbbf24","panel":"#fbbf24","icon":null,"zones":[{"zone":"","lines":[""],"accentLine":0,"hideSub":false}]}],"suggestions":[{"zone":"","headline":"","sub":"","why":""}]}`;

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------

let geminiClient: GoogleGenAI | null = null;
const gemini = () => (geminiClient ||= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { timeout: TIMEOUT_MS } }));
let groqClient: Groq | null = null;
const groq = () => (groqClient ||= new Groq({ apiKey: process.env.GROQ_API_KEY, timeout: TIMEOUT_MS }));

function parseJson(text: string | undefined): any {
  const s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('The model did not return JSON.');
  return JSON.parse(s.slice(start, end + 1));
}

type Provider = 'openai' | 'gemini' | 'groq' | 'presets';
const HAS_KEY: Record<Exclude<Provider, 'presets'>, () => boolean> = {
  openai: () => Boolean(process.env.OPENAI_API_KEY),
  gemini: () => Boolean(process.env.GEMINI_API_KEY),
  groq: () => Boolean(process.env.GROQ_API_KEY),
};

/** Providers to try in order: GEAR_AI_PROVIDER first if set, then OpenAI, Gemini, Groq. */
function providerOrder(): Array<Exclude<Provider, 'presets'>> {
  const forced = (process.env.GEAR_AI_PROVIDER || '').toLowerCase();
  if (forced === 'presets' || forced === 'stub') return [];
  const all: Array<Exclude<Provider, 'presets'>> = ['openai', 'gemini', 'groq'];
  const first = all.find(p => p === forced);
  return [...(first ? [first] : []), ...all.filter(p => p !== first)].filter(p => HAS_KEY[p]());
}

async function openaiChat(content: any, json: boolean): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: OPENAI_MODEL(), messages: [{ role: 'user', content }], ...(json ? { response_format: { type: 'json_object' } } : {}) }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(String(j?.error?.message || `OpenAI ${r.status}`)), { status: r.status });
    return String(j?.choices?.[0]?.message?.content || '');
  } finally {
    clearTimeout(timer);
  }
}

async function proposeWithOpenAI(b: ArtBrief, count: number): Promise<any> {
  return parseJson(await openaiChat(`${briefPrompt(b, count)}\n\n${JSON_SHAPE}`, true));
}

async function proposeWithGemini(b: ArtBrief, count: number): Promise<any> {
  const r = await gemini().models.generateContent({
    model: TEXT_MODEL(),
    contents: briefPrompt(b, count),
    config: { responseMimeType: 'application/json', responseSchema: responseSchema(), temperature: 0.9 },
  });
  return parseJson(r.text);
}

async function proposeWithGroq(b: ArtBrief, count: number): Promise<any> {
  const r = await groq().chat.completions.create({
    model: GROQ_MODEL(),
    messages: [{ role: 'user', content: `${briefPrompt(b, count)}\n\n${JSON_SHAPE}` }],
    response_format: { type: 'json_object' },
    temperature: 0.8,
    max_tokens: 4000,
  });
  return parseJson(r.choices?.[0]?.message?.content || '');
}

// ---------------------------------------------------------------------------
// Presets (no AI available, or to top up a short answer)
// ---------------------------------------------------------------------------

const ICON_HINTS: Array<[RegExp, ArtIcon]> = [
  [/safe|secur|protect|insur|guard/i, 'shield-check'],
  [/food|eat|meal|kitchen|restaurant|burger|taco/i, 'utensils'],
  [/pizza/i, 'pizza'],
  [/coffee|cafe|espresso|latte/i, 'coffee'],
  [/bike|cycl|ride|rider/i, 'bike'],
  [/deliver|courier|parcel|package|ship/i, 'package'],
  [/truck|freight|logistic|fleet/i, 'truck'],
  [/car|auto|drive|vehicle/i, 'car'],
  [/fuel|gas|charg|ev\b/i, 'fuel'],
  [/repair|tire|tyre|mechanic|service/i, 'wrench'],
  [/save|saving|money|bank|pool|fund/i, 'piggy-bank'],
  [/fast|speed|quick|power|energy/i, 'zap'],
  [/local|near|map|city|town/i, 'map-pin'],
  [/communit|together|member|team/i, 'users'],
  [/app|phone|mobile|download/i, 'smartphone'],
  [/green|eco|plant|organic/i, 'leaf'],
];

export function guessIcon(text: string): ArtIcon {
  return ICON_HINTS.find(([re]) => re.test(text))?.[1] || 'star';
}

export function presetCandidates(b: ArtBrief): Candidate[] {
  const light = ['NEON_LIME', 'WHITE', 'SAFETY_ORANGE'].includes(b.baseColor);
  const icon = guessIcon([b.sponsorBrand, b.campaignTitle, b.notes, ...b.zones.map(z => `${z.zone.sponsorMessage} ${z.zone.subMessage || ''}`)].join(' '));
  const zones = b.zones.map(z => ({ zone: z.zone.zone, accentLine: 0 }));
  const dark: Candidate[] = [
    { name: 'Bold Street', rationale: 'Poster-style stacked headline that fills the space, with a warm accent line people notice from across the street.', template: 'BOLD_STACK', headlineFont: 'ANTON', subFont: 'INTER', ink: '#ffffff', accent: '#fbbf24', panel: '#fbbf24', icon, zones },
    { name: 'High-Vis Safety', rationale: 'A bright safety panel with hazard stripes: the most visible option, at night as well as by day.', template: 'SAFETY_PANEL', headlineFont: 'BEBAS', subFont: 'INTER', ink: '#111111', accent: '#111111', panel: '#facc15', icon, zones },
    { name: 'Club Badge', rationale: 'A round emblem that reads like a team crest: premium and easy to recognise.', template: 'EMBLEM', headlineFont: 'MONTSERRAT_BLACK', subFont: 'MONTSERRAT', ink: '#ffffff', accent: '#38bdf8', panel: '#1d4ed8', icon, zones },
    { name: 'Ribbon', rationale: 'The name knocked out of bold ribbon banners for a confident, retro sports look.', template: 'BANNER', headlineFont: 'OSWALD', subFont: 'INTER', ink: '#111111', accent: '#fbbf24', panel: '#fbbf24', icon, zones },
    { name: 'Editorial', rationale: 'Clean left-aligned type with a strong accent bar: modern and minimal.', template: 'SPLIT_TONE', headlineFont: 'ARCHIVO_BLACK', subFont: 'INTER', ink: '#ffffff', accent: '#22d3ee', panel: '#22d3ee', icon: null, zones },
  ];
  const onLight: Candidate[] = [
    { name: 'Bold Street', rationale: 'Poster-style stacked headline in deep ink with a strong accent line.', template: 'BOLD_STACK', headlineFont: 'ANTON', subFont: 'INTER', ink: '#111111', accent: '#1d4ed8', panel: '#1d4ed8', icon, zones },
    { name: 'Club Badge', rationale: 'A dark round emblem that pops against the bright fabric.', template: 'EMBLEM', headlineFont: 'MONTSERRAT_BLACK', subFont: 'MONTSERRAT', ink: '#ffffff', accent: '#facc15', panel: '#111111', icon, zones },
    { name: 'Ribbon', rationale: 'The name knocked out of dark ribbon banners: bold and sporty.', template: 'BANNER', headlineFont: 'OSWALD', subFont: 'INTER', ink: '#ffffff', accent: '#111111', panel: '#111111', icon, zones },
    { name: 'Stamp', rationale: 'A double-outline label with a slab headline for a crafted, trustworthy look.', template: 'OUTLINE_STAMP', headlineFont: 'ALFA_SLAB', subFont: 'INTER', ink: '#111111', accent: '#1d4ed8', panel: '#1d4ed8', icon, zones },
    { name: 'Editorial', rationale: 'Clean left-aligned type with a strong accent bar: modern and minimal.', template: 'SPLIT_TONE', headlineFont: 'ARCHIVO_BLACK', subFont: 'INTER', ink: '#111111', accent: '#be123c', panel: '#be123c', icon: null, zones },
  ];
  return light ? onLight : dark;
}

// ---------------------------------------------------------------------------
// Rendering and scoring
// ---------------------------------------------------------------------------

function toSpecs(c: Candidate, b: ArtBrief): Record<string, ZoneArtSpec> | null {
  const specs: Record<string, ZoneArtSpec> = {};
  for (const z of b.zones) {
    const zc = (c.zones || []).find(x => x && x.zone === z.zone.zone) || {};
    const spec = sanitizeArtSpec({
      template: c.template, headlineFont: c.headlineFont, subFont: c.subFont,
      colors: { ink: c.ink, accent: c.accent, panel: c.panel }, icon: c.icon,
      lines: (zc as any).lines, accentLine: (zc as any).accentLine, hideSub: (zc as any).hideSub,
    }, z.zone, b.baseColor);
    if (!spec) return null;
    specs[z.zone.zone] = spec;
  }
  return specs;
}

async function renderVariant(c: Candidate, b: ArtBrief): Promise<ArtVariant | null> {
  const specs = toSpecs(c, b);
  if (!specs) return null;
  const previews: Record<string, string> = {};
  const metrics: Record<string, DesignMetrics> = {};
  for (const z of b.zones) {
    const r = await renderZoneImage(z.zone, specs[z.zone.zone], z.widthPx, z.heightPx, { garment: b.baseColor, background: true, maxSide: PREVIEW_SIDE });
    const jpg = await sharp(r.png).jpeg({ quality: 88 }).toBuffer();
    previews[z.zone.zone] = `data:image/jpeg;base64,${jpg.toString('base64')}`;
    metrics[z.zone.zone] = r.metrics ?? { headlineCapIn: 0, subCapIn: 0, sideways: false, warnings: [] };
  }
  return {
    id: `var_${crypto.randomBytes(5).toString('hex')}`,
    name: clean(c.name, 40) || 'Design',
    rationale: clean(c.rationale, 220),
    specs, previews, metrics, score: null,
  };
}

/** All of a variant's zones side by side on one image, for the vision model. */
async function contactSheet(v: ArtVariant): Promise<Buffer> {
  const tiles = await Promise.all(Object.values(v.previews).map(u => sharp(Buffer.from(u.split(',')[1], 'base64')).resize({ height: 420, fit: 'inside' }).png().toBuffer()));
  const metas = await Promise.all(tiles.map(t => sharp(t).metadata()));
  const width = metas.reduce((a, m) => a + (m.width || 0) + 16, 16);
  let x = 16;
  const composite = tiles.map((t, i) => { const c = { input: t, left: x, top: 16 }; x += (metas[i].width || 0) + 16; return c; });
  return sharp({ create: { width, height: 452, channels: 3, background: '#9ca3af' } }).composite(composite).jpeg({ quality: 85 }).toBuffer();
}

const SCORES_SHAPE = `Reply with one JSON object and nothing else: {"scores":[{"index":0,"score":7.5,"critique":""}]}`;

async function visionScores(variants: ArtVariant[], b: ArtBrief): Promise<Array<{ score: number; critique: string }> | null> {
  if (process.env.GEAR_AI_VISION === 'off') return null;
  const order = providerOrder().filter(p => p !== 'groq');
  if (!order.length) return null;
  const sheets = await Promise.all(variants.map(contactSheet));
  const ask = `You are judging sponsor artwork for ${b.gearName} worn by delivery couriers (garment ${b.baseColor}). Each image is one design: its print areas side by side on the garment color (tall strips are sleeves). Score each design 1-10 for how well it would work in the street: readable in a second from a few metres, clear hierarchy, strong contrast, polished and professional, fits the brand "${clean(b.sponsorBrand, 80)}". Penalise cramped, tiny or hard-to-read text and clashing colors. Give one short critique sentence each. Images in order: ${variants.map((v, i) => `${i}: ${v.name}`).join(', ')}.`;
  let raw: any;
  if (order[0] === 'openai') {
    const content = [{ type: 'text', text: `${ask}\n\n${SCORES_SHAPE}` }, ...sheets.map(s => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${s.toString('base64')}` } }))];
    raw = parseJson(await openaiChat(content, true))?.scores;
    return toScores(raw, variants);
  }
  const parts: any[] = [{ text: ask }];
  sheets.forEach(s => parts.push({ inlineData: { mimeType: 'image/jpeg', data: s.toString('base64') } }));
  const r = await gemini().models.generateContent({
    model: TEXT_MODEL(),
    contents: [{ role: 'user', parts }],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: { scores: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { index: { type: Type.INTEGER }, score: { type: Type.NUMBER }, critique: { type: Type.STRING } }, required: ['index', 'score', 'critique'] } } },
        required: ['scores'],
      },
    },
  });
  raw = parseJson(r.text)?.scores;
  return toScores(raw, variants);
}

function toScores(raw: any, variants: ArtVariant[]): Array<{ score: number; critique: string }> | null {
  if (!Array.isArray(raw)) return null;
  return variants.map((_, i) => {
    const s = raw.find((x: any) => x && x.index === i);
    const score = Number(s?.score);
    return { score: Number.isFinite(score) ? Math.max(1, Math.min(10, score)) : 5, critique: clean(s?.critique, 200) };
  });
}

function legibilityPenalty(v: ArtVariant): number {
  return Object.values(v.metrics).reduce((a, m) => a + m.warnings.length * 1.5, 0);
}

function normalizeSuggestions(raw: any, b: ArtBrief): CopySuggestion[] {
  if (!Array.isArray(raw)) return [];
  const out: CopySuggestion[] = [];
  for (const s of raw) {
    const z = b.zones.find(x => x.zone.zone === s?.zone);
    if (!z || out.some(o => o.zone === z.zone.zone)) continue;
    const max = z.maxCharacters || 40;
    let headline = clean(s.headline, max);
    // Never suggest dropping the sponsor's name from a headline that has it.
    const brand = b.sponsorBrand.trim().toUpperCase();
    if (headline && brand && String(z.zone.sponsorMessage || '').toUpperCase().includes(brand) && !headline.toUpperCase().includes(brand)) headline = '';
    const sub = clean(s.sub, 80);
    const changed = (headline && headline.toUpperCase() !== String(z.zone.sponsorMessage || '').toUpperCase()) || (sub && sub.toUpperCase() !== String(z.zone.subMessage || '').toUpperCase());
    if (!changed) continue;
    out.push({ zone: z.zone.zone, ...(headline ? { headline } : {}), ...(sub ? { sub } : {}), why: clean(s.why, 200) });
  }
  return out;
}

/** Designs the apparel: up to three scored variants in different styles, plus wording suggestions. */
export async function designVariants(b: ArtBrief): Promise<ArtResult> {
  const notes: string[] = [];
  let provider: Provider = 'presets';
  let raw: any = null;
  const order = providerOrder();
  const NAMES = { openai: 'OpenAI', gemini: 'Gemini', groq: 'Groq' } as const;
  for (const p of order) {
    try {
      raw = p === 'openai' ? await proposeWithOpenAI(b, 5) : p === 'gemini' ? await proposeWithGemini(b, 5) : await proposeWithGroq(b, 5);
      provider = p;
      break;
    } catch (err) {
      console.warn(`[gear art] ${p} failed:`, (err as Error)?.message);
      noteAiFailure(NAMES[p], 'Gear Studio designer', err);
    }
  }
  if (!raw && order.length) notes.push('The AI designer was unavailable, so these are MutualPool\'s preset designs.');

  const candidates: Candidate[] = Array.isArray(raw?.variants) ? raw.variants.slice(0, 6) : [];
  // Top up with presets in other templates so there are always choices.
  for (const p of presetCandidates(b)) {
    if (candidates.length >= 5) break;
    if (!candidates.some(c => c.template === p.template)) candidates.push(p);
  }

  const rendered = (await Promise.all(candidates.map(c => renderVariant(c, b).catch(err => { console.warn('[gear art] render failed:', err); return null; }))))
    .filter((v): v is ArtVariant => Boolean(v));
  if (!rendered.length) throw new Error('No design could be drawn.');

  let scores: Array<{ score: number; critique: string }> | null = null;
  try { scores = await visionScores(rendered, b); } catch (err) { console.warn('[gear art] vision scoring failed:', (err as Error)?.message); noteAiFailure(providerOrder()[0] === 'openai' ? 'OpenAI' : 'Gemini', 'Gear Studio scoring', err); }
  rendered.forEach((v, i) => {
    const base = scores ? scores[i].score : 7;
    v.score = Math.round(Math.max(1, base - legibilityPenalty(v)) * 10) / 10;
    if (scores?.[i]?.critique) v.critique = scores[i].critique;
  });

  // Best first; one per template so the choices really differ.
  const picked: ArtVariant[] = [];
  for (const v of [...rendered].sort((a, c) => (c.score || 0) - (a.score || 0))) {
    const t = Object.values(v.specs)[0]?.template;
    if (picked.some(p => Object.values(p.specs)[0]?.template === t)) continue;
    picked.push(v);
    if (picked.length === 3) break;
  }
  const warned = picked.some(v => Object.values(v.metrics).some(m => m.warnings.length));
  if (warned) notes.push('Some text comes out small at print size. Shorter wording reads better from a distance; see the suggestions.');
  return { provider, variants: picked, suggestions: provider === 'presets' ? [] : normalizeSuggestions(raw?.suggestions, b), notes };
}
