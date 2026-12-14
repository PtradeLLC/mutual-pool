// Makes the Gear Studio garment photos (public/gear-mockups/).
//
// For each garment and view, OpenAI draws one neutral light-grey product photo
// (ghost mannequin, transparent background). From it we keep two small layers:
//
//   <key>_shade.webp  shadows (white = flat fabric, darker in folds); its
//                     alpha is the garment's outline, also used as the mask
//                     for the color layer
//   <key>_hi.webp     highlights (black = none, lighter on raised folds)
//
// In the browser (src/components/GarmentMockup.tsx) the garment is drawn as:
// a flat layer in the garment color, masked to the outline; the print; then
// the shadows (multiply) and highlights (screen) over both, so any color looks
// like a real photo and the print follows the folds. Print areas are measured
// on these photos in src/lib/gearMockups.ts.
//
// Usage (needs OPENAI_API_KEY in .env; about 10 images, roughly $1):
//   npx tsx scripts/make-gear-mockups.ts            # make any that are missing
//   npx tsx scripts/make-gear-mockups.ts hoodie_back --force
// Source photos are cached in .gear-mockup-cache/ (not committed).
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { generateOpenAIImages } from '../src/server/openaiImages';

const OUT = path.join(process.cwd(), 'public', 'gear-mockups');
const CACHE = path.join(process.cwd(), '.gear-mockup-cache');
const SIDE = 1024;

const COMMON = [
  'Professional e-commerce ghost-mannequin product photo, perfectly symmetrical and centered, the item fills about 80% of the frame with an even margin.',
  'The material is a plain, uniform light grey with no print, no logo, no text, no labels, no tags, no stripes, no reflective tape and no contrasting trims or colored parts.',
  'Soft, even studio lighting with gentle natural shadows in the folds and seams.',
  'Fully transparent background: no mannequin, no hanger, no person, no props, no floor shadow.',
].join(' ');

export const MOCKUP_SPECS: Record<string, string> = {
  hoodie_front: 'A heavyweight fleece pullover hoodie seen straight from the front, hood up behind the neck, kangaroo front pocket, ribbed cuffs and hem.',
  hoodie_back: 'A heavyweight fleece pullover hoodie seen straight from the back, hood lying flat against the upper back, ribbed cuffs and hem.',
  windbreaker_front: 'A lightweight long-sleeve windbreaker work jacket seen straight from the front, zipped closed with a center front zipper, stand-up collar, two lower zip pockets, elastic cuffs, smooth nylon with a subtle sheen.',
  windbreaker_back: 'A lightweight long-sleeve windbreaker work jacket seen straight from the back, stand-up collar, a yoke seam across the shoulders, plain smooth back panel, elastic cuffs, smooth nylon with a subtle sheen.',
  polo_front: 'A short-sleeve performance polo shirt seen straight from the front, flat knit collar, three-button placket, smooth technical fabric.',
  polo_back: 'A short-sleeve performance polo shirt seen straight from the back, flat knit collar folded down, plain back, smooth technical fabric.',
  bag_front: 'A rigid cube-shaped insulated food delivery backpack seen straight from the front, showing its large flat front panel, a short carry handle on top and zip seams along the edges.',
  bag_back: 'A rigid cube-shaped insulated food delivery backpack seen straight from the back, showing two padded shoulder straps and a padded back panel.',
  cap_front: 'A structured six-panel baseball cap seen straight from the front, curved brim pointing toward the camera, a smooth front crown panel, top button.',
  cap_back: 'A structured six-panel baseball cap seen straight from the back, adjustable strap closure above an opening, top button, brim just visible behind.',
};

async function makeLayers(key: string, photo: Buffer) {
  const { data, info } = await sharp(photo).resize(SIDE, SIDE, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const lum = (i: number) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  const ls: number[] = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) ls.push(lum(i));
  ls.sort((a, b) => a - b);
  const ref = ls[Math.floor(ls.length * 0.6)] || 180;
  const shade = Buffer.alloc(data.length);
  const hi = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] < 8 ? 0 : data[i + 3];
    const s = lum(i) / ref;
    const g = Math.round(255 * Math.min(1, s));
    const h = Math.round(255 * 0.85 * Math.min(1, Math.max(0, s - 1) * 1.6));
    shade[i] = shade[i + 1] = shade[i + 2] = g; shade[i + 3] = a;
    hi[i] = hi[i + 1] = hi[i + 2] = h; hi[i + 3] = a;
  }
  const raw = { raw: { width: info.width, height: info.height, channels: 4 as const } };
  await sharp(shade, raw).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(path.join(OUT, `${key}_shade.webp`));
  await sharp(hi, raw).webp({ quality: 70, alphaQuality: 90, effort: 6 }).toFile(path.join(OUT, `${key}_hi.webp`));
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(CACHE, { recursive: true });
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const only = args.filter(a => !a.startsWith('--'));
  const keys = Object.keys(MOCKUP_SPECS).filter(k => !only.length || only.includes(k));
  for (const key of keys) {
    const cached = path.join(CACHE, `${key}.png`);
    if (force || !fs.existsSync(cached)) {
      const t = Date.now();
      const { images } = await generateOpenAIImages({ prompt: `${MOCKUP_SPECS[key]} ${COMMON}`, size: '1024x1024', quality: 'high', background: 'transparent', outputFormat: 'png' });
      fs.writeFileSync(cached, images[0]);
      console.log(`${key}: drawn in ${Math.round((Date.now() - t) / 1000)}s`);
    }
    if (force || !fs.existsSync(path.join(OUT, `${key}_shade.webp`)) || !fs.existsSync(path.join(OUT, `${key}_hi.webp`))) {
      await makeLayers(key, fs.readFileSync(cached));
      const kb = (f: string) => Math.round(fs.statSync(path.join(OUT, f)).size / 1024);
      console.log(`${key}: layers ${kb(`${key}_shade.webp`)} KB + ${kb(`${key}_hi.webp`)} KB`);
    }
  }
}

main().catch(err => { console.error(err); process.exit(1); });
