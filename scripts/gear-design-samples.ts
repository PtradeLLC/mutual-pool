// Draws every art-direction template for sample apparel zones, on the garment
// color, so the designs can be checked by eye.
//
//   npx tsx scripts/gear-design-samples.ts <output-dir> [GARMENT_COLOR]
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import type { GearColor, GearDesignZoneConfig } from '../src/types';
import { ART_TEMPLATES, sanitizeArtSpec } from '../src/lib/gearArtSpec';
import { renderDesignPng } from '../src/server/gearDesigner';

const out = process.argv[2];
if (!out) { console.error('usage: gear-design-samples.ts <output-dir> [GARMENT]'); process.exit(1); }
const garment = (process.argv[3] || 'BLACK') as GearColor;
fs.mkdirSync(out, { recursive: true });

const zones: Array<{ zone: GearDesignZoneConfig; w: number; h: number }> = [
  { zone: { zone: 'BACK_FULL', label: 'Back', sponsorMessage: 'Courier Safety Network', subMessage: 'Ride smart. Get home safe.', fontSize: 'xl', textColor: '#fff', badgeStyle: 'NONE', active: true }, w: 3600, h: 4200 },
  { zone: { zone: 'FRONT_CHEST', label: 'Chest', sponsorMessage: 'MutualPool', subMessage: 'Save together', fontSize: 'md', textColor: '#fff', badgeStyle: 'NONE', active: true }, w: 3000, h: 1800 },
  { zone: { zone: 'LEFT_SLEEVE', label: 'Sleeve', sponsorMessage: 'Advertise with us', subMessage: 'Scan to visit', fontSize: 'md', textColor: '#fff', badgeStyle: 'NONE', active: true, qrCodeEnabled: true, qrCodeUrl: 'https://themutualpool.com/s', qrCodePosition: 'ABOVE_TEXT' }, w: 900, h: 4500 },
];

const icons = ['shield-check', 'bike', 'star', 'zap', 'map-pin', 'heart-handshake'];
const palettes = [
  { ink: '#ffffff', accent: '#fbbf24', panel: '#fbbf24' },
  { ink: '#111111', accent: '#111111', panel: '#facc15' },
  { ink: '#ffffff', accent: '#22d3ee', panel: '#1d4ed8' },
];

(async () => {
  for (const [ti, template] of ART_TEMPLATES.entries()) {
    const tiles: Buffer[] = [];
    for (const z of zones) {
      const spec = sanitizeArtSpec({ template, headlineFont: ['ANTON', 'BEBAS', 'ARCHIVO_BLACK', 'OSWALD', 'MONTSERRAT_BLACK', 'ALFA_SLAB'][ti], subFont: 'INTER', colors: palettes[ti % 3], icon: icons[ti], accentLine: 0 }, z.zone, garment)!;
      const r = await renderDesignPng(z.zone, spec, z.w, z.h, { garment, background: true, maxSide: 700 });
      if (r.metrics.warnings.length) console.log(template, z.zone.zone, r.metrics.warnings.join(' | '));
      tiles.push(await sharp(r.png).resize({ height: 700, fit: 'contain', background: '#888' }).png().toBuffer());
    }
    const metas = await Promise.all(tiles.map(t => sharp(t).metadata()));
    const width = metas.reduce((a, m) => a + (m.width || 0) + 20, 20);
    let x = 20;
    const composite = tiles.map((t, i) => { const c = { input: t, left: x, top: 20 }; x += (metas[i].width || 0) + 20; return c; });
    await sharp({ create: { width, height: 740, channels: 3, background: '#9ca3af' } }).composite(composite).png().toFile(path.join(out, `${template.toLowerCase()}.png`));
    console.log('wrote', template);
  }
})();
