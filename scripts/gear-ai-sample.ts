// Runs the AI art director on a sample hoodie and saves the variants as images.
// Loads API keys from .env (never printed).
//
//   npx tsx scripts/gear-ai-sample.ts <output-dir> [GARMENT] ["advertiser notes"]
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import type { GearColor, GearDesignZoneConfig } from '../src/types';
import { designVariants } from '../src/server/gearArtDirector';

const out = process.argv[2];
if (!out) { console.error('usage: gear-ai-sample.ts <output-dir> [GARMENT] [notes]'); process.exit(1); }
const garment = (process.argv[3] || 'BLACK') as GearColor;
const notes = process.argv[4];
fs.mkdirSync(out, { recursive: true });

const z = (zone: GearDesignZoneConfig['zone'], label: string, sponsorMessage: string, subMessage: string, extra: Partial<GearDesignZoneConfig> = {}): GearDesignZoneConfig =>
  ({ zone, label, sponsorMessage, subMessage, fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true, ...extra });

(async () => {
  console.log('Gemini key present:', Boolean(process.env.GEMINI_API_KEY), '| Groq key present:', Boolean(process.env.GROQ_API_KEY));
  const t0 = Date.now();
  const r = await designVariants({
    gearName: 'Courier Hoodie',
    baseColor: garment,
    sponsorBrand: 'Courier Safety Network',
    campaignTitle: 'Courier Safety Network fleet sponsorship',
    notes,
    zones: [
      { zone: z('BACK_FULL', 'Full Back', 'Courier Safety Network', 'Ride smart. Get home safe.'), widthPx: 3600, heightPx: 4200, maxCharacters: 40 },
      { zone: z('FRONT_CHEST', 'Front Chest', 'MutualPool', 'Save together'), widthPx: 3000, heightPx: 1800, maxCharacters: 36 },
      { zone: z('LEFT_SLEEVE', 'Left Sleeve', 'Advertise with us', 'Scan sleeve to visit site', { qrCodeEnabled: true, qrCodeUrl: 'https://themutualpool.com/', qrCodePosition: 'ABOVE_TEXT' }), widthPx: 900, heightPx: 4500, maxCharacters: 24 },
    ],
  });
  console.log(`provider ${r.provider} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  for (const [i, v] of r.variants.entries()) {
    const spec = Object.values(v.specs)[0];
    console.log(`\n#${i + 1} ${v.name} (${spec.template}, ${spec.headlineFont}, ${JSON.stringify(spec.colors)}, icon ${spec.icon}) score ${v.score}`);
    console.log('  ', v.rationale);
    if (v.critique) console.log('   review:', v.critique);
    for (const [zone, m] of Object.entries(v.metrics)) if (m.warnings.length) console.log(`   ${zone}: ${m.warnings.join(' ')}`);
    for (const [zone, url] of Object.entries(v.previews)) fs.writeFileSync(path.join(out, `v${i + 1}_${zone.toLowerCase()}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  }
  if (r.suggestions.length) console.log('\nsuggestions:', JSON.stringify(r.suggestions, null, 1));
  if (r.notes.length) console.log('notes:', r.notes);
})().catch(err => { console.error('failed:', err?.message || err); process.exit(1); });
