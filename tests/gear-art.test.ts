// AI art direction for sponsor apparel: spec checks, the vector renderer and
// the art director's preset path (no AI key needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import type { GearDesignZoneConfig } from '../src/types';
import { sanitizeArtSpec, linesMatch, contrast, GARMENT_HEX } from '../src/lib/gearArtSpec';
import { designZoneSvg, renderDesignPng, balance } from '../src/server/gearDesigner';
import { renderZoneArtwork } from '../src/server/gearArtwork';
import { designVariants, guessIcon } from '../src/server/gearArtDirector';

const zone = (over: Partial<GearDesignZoneConfig> = {}): GearDesignZoneConfig => ({
  zone: 'BACK_FULL', label: 'Back', sponsorMessage: 'Courier Safety Network', subMessage: 'Ride smart. Get home safe.',
  fontSize: 'xl', textColor: '#ffffff', badgeStyle: 'NONE', active: true, ...over,
});

test('line breaks must keep the advertiser\'s exact words', () => {
  assert.equal(linesMatch(['Courier', 'Safety Network'], 'Courier Safety Network'), true);
  assert.equal(linesMatch(['COURIER SAFETY', 'NETWORK'], 'courier safety network'), true);
  assert.equal(linesMatch(['Courier', 'Safe Network'], 'Courier Safety Network'), false);
  assert.equal(linesMatch(['Safety', 'Courier Network'], 'Courier Safety Network'), false);
  const spec = sanitizeArtSpec({ template: 'BOLD_STACK', lines: ['Fastest', 'Courier Network'] }, zone(), 'BLACK')!;
  assert.equal(spec.lines, undefined, 'changed wording is dropped, not printed');
});

test('specs are cleaned: unknown values fall back and text stays readable', () => {
  const s = sanitizeArtSpec({ template: 'HOLOGRAM', headlineFont: 'Comic Sans', icon: 'skull', colors: { ink: '#111111', accent: '#121212', panel: 'red' } }, zone(), 'BLACK')!;
  assert.equal(s.template, 'BOLD_STACK');
  assert.equal(s.headlineFont, 'ANTON');
  assert.equal(s.icon, 'star');
  assert.ok(contrast(s.colors.ink, GARMENT_HEX.BLACK) >= 4.5, 'dark ink on a black garment is replaced');
  const panel = sanitizeArtSpec({ template: 'SAFETY_PANEL', colors: { ink: '#facc15', accent: '#000000', panel: '#facc15' } }, zone(), 'BLACK')!;
  assert.ok(contrast(panel.colors.ink, panel.colors.panel) >= 4.5, 'text on the panel is readable');
  assert.equal(sanitizeArtSpec('nope', zone(), 'BLACK'), null);
});

test('text is drawn as vector outlines and sized for the area', () => {
  const spec = sanitizeArtSpec({ template: 'BOLD_STACK', headlineFont: 'ANTON', colors: { ink: '#ffffff', accent: '#fbbf24', panel: '#fbbf24' }, icon: 'shield-check' }, zone(), 'BLACK')!;
  const { svg, metrics } = designZoneSvg(zone(), spec, 3600, 4200, { garment: 'BLACK' });
  assert.doesNotMatch(svg, /<text/, 'no font needed on the print machine');
  assert.match(svg, /<path d="M/);
  assert.ok(metrics.headlineCapIn > 1, `back print headline is big (${metrics.headlineCapIn}")`);
  assert.equal(metrics.sideways, false);
  assert.deepEqual(metrics.warnings, []);
});

test('sleeves run sideways and keep a scannable QR code', () => {
  const sleeve = zone({ zone: 'LEFT_SLEEVE', sponsorMessage: 'Advertise with us', subMessage: 'Scan to visit', qrCodeEnabled: true, qrCodeUrl: 'https://example.com/s', qrCodePosition: 'ABOVE_TEXT' });
  for (const template of ['BOLD_STACK', 'SAFETY_PANEL', 'EMBLEM', 'BANNER', 'SPLIT_TONE', 'OUTLINE_STAMP']) {
    const spec = sanitizeArtSpec({ template }, sleeve, 'NAVY')!;
    const { svg, metrics } = designZoneSvg(sleeve, spec, 900, 4500, { garment: 'NAVY' });
    assert.equal(metrics.sideways, true, template);
    assert.match(svg, /rotate\(-90\)/, template);
    assert.match(svg, /fill="#ffffff"\/><path d="M[^"]+" fill="#000000"/, `${template} has the QR code`);
    assert.ok(metrics.headlineCapIn > 0.3, `${template} sleeve headline ${metrics.headlineCapIn}"`);
  }
});

test('tiny supporting text is flagged', () => {
  const chest = zone({ zone: 'FRONT_CHEST', sponsorMessage: 'MutualPool', subMessage: 'The savings circle for gig workers across the whole country' });
  const spec = sanitizeArtSpec({ template: 'EMBLEM' }, chest, 'BLACK')!;
  const { metrics } = designZoneSvg(chest, spec, 1200, 1200, { garment: 'BLACK' });
  assert.ok(metrics.warnings.some(w => /supporting text/.test(w)), JSON.stringify(metrics));
});

test('balanced line breaks', () => {
  assert.deepEqual(balance('Courier Safety Network', 1, 'ANTON'), ['Courier Safety Network']);
  assert.equal(balance('Courier Safety Network', 2, 'ANTON').length, 2);
  assert.deepEqual(balance('Courier Safety Network', 3, 'ANTON'), ['Courier', 'Safety', 'Network']);
});

test('print files from an AI design are transparent PNGs at full size', async () => {
  const z = zone({ artDirection: sanitizeArtSpec({ template: 'SAFETY_PANEL' }, zone(), 'BLACK')! });
  const art = await renderZoneArtwork(z, 3600, 4200, 'BLACK');
  assert.equal(art.width, 3600);
  const meta = await sharp(art.png).metadata();
  assert.equal(meta.hasAlpha, true);
  const { data } = await sharp(art.png).raw().toBuffer({ resolveWithObject: true });
  assert.equal(data[3], 0, 'the corner is transparent (no garment color in the print file)');
  // Without art direction the original renderer is used.
  const plain = await renderZoneArtwork(zone({ badgeStyle: 'HIGH_VIS_BOX' }), 1200, 1200, 'BLACK');
  assert.equal(plain.width, 1200);
});

test('the art director returns three different, scored designs without an AI key', async () => {
  const prev = process.env.GEAR_AI_PROVIDER;
  process.env.GEAR_AI_PROVIDER = 'presets';
  try {
    const r = await designVariants({
      gearName: 'Hoodie', baseColor: 'BLACK', sponsorBrand: 'Courier Safety Network',
      zones: [
        { zone: zone(), widthPx: 3600, heightPx: 4200, maxCharacters: 40 },
        { zone: zone({ zone: 'FRONT_CHEST', sponsorMessage: 'MutualPool', subMessage: '' }), widthPx: 1200, heightPx: 1200, maxCharacters: 28 },
      ],
    });
    assert.equal(r.provider, 'presets');
    assert.equal(r.variants.length, 3);
    const templates = r.variants.map(v => v.specs.BACK_FULL.template);
    assert.equal(new Set(templates).size, 3, `different styles: ${templates}`);
    for (const v of r.variants) {
      assert.match(v.previews.BACK_FULL, /^data:image\/jpeg;base64,/);
      assert.ok(v.previews.FRONT_CHEST);
      assert.ok(typeof v.score === 'number');
    }
    assert.deepEqual(r.suggestions, []);
  } finally {
    if (prev === undefined) delete process.env.GEAR_AI_PROVIDER; else process.env.GEAR_AI_PROVIDER = prev;
  }
});

test('icons are matched to the brief', () => {
  assert.equal(guessIcon('Courier Safety Network'), 'shield-check');
  assert.equal(guessIcon("Rosa's Pizza"), 'pizza');
  assert.equal(guessIcon('Acme'), 'star');
});
