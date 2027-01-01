// Makes the pictures for the Partner Promo Apparel page (public/brand-apparel/):
//
//   photo_*.webp   the hoodie photos with their old printed artwork removed
//   over_*.webp    what hangs in front of the print (bag strap, drawstrings)
//   sample_*.webp  the example brand's artwork, and the sleeve every hoodie gets
//
// Each brand's own artwork is drawn by src/server/brandApparel.ts and laid
// between the two photo layers in the browser (src/components/BrandHoodie.tsx).
//
//   npx tsx scripts/make-brand-apparel-assets.ts
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { renderBrandFront, renderBrandBack, renderBrandSleeve } from '../src/server/brandApparel';
import { SAMPLE_BRAND_KIT } from '../src/lib/brandKit';

const SRC = path.join(process.cwd(), 'src/assets/images');
const OUT = path.join(process.cwd(), 'public/brand-apparel');
type Pt = [number, number];

const inside = (poly: Pt[], x: number, y: number) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

interface Photo { name: string; file: string; areas: Pt[][]; over: Pt[][] }
// Areas hold printed artwork on black fabric: anything bright in them is print.
const PHOTOS: Photo[] = [
  {
    name: 'front',
    file: 'promo_hoodie_front_1786902471783.jpg',
    areas: [
      [[383, 436], [536, 436], [536, 500], [545, 545], [546, 628], [383, 628]],
      [[414, 708], [526, 708], [526, 734], [414, 734]],
    ],
    over: [
      [[433.5, 400], [438.5, 400], [440, 470], [440, 554], [436, 554], [435.5, 470]],
      [[485.5, 400], [490, 400], [488.5, 470], [488, 557], [484, 557], [484.5, 470]],
    ],
  },
  {
    name: 'back',
    file: 'promo_hoodie_back_1786902490265.jpg',
    areas: [[[346, 366], [562, 366], [562, 648], [352, 648], [352, 575], [346, 560]]],
    over: [
      // The bag strap, then the bag.
      [[500, 352], [467.5, 372.5], [430, 422], [397.5, 475], [362.5, 540], [344, 566], [368, 578], [392.5, 527.5], [417.5, 490], [442.5, 450], [467.5, 406], [493, 371], [510, 352]],
      [[320, 566], [350, 566], [368, 576], [350, 588], [354, 690], [320, 690]],
    ],
  },
  {
    name: 'sleeve',
    file: 'promo_hoodie_sleeve_1786902506042.jpg',
    areas: [[[345, 95], [520, 95], [560, 250], [695, 765], [690, 812], [500, 815], [345, 310]]],
    over: [],
  },
];

/** Removes the print: each printed pixel is filled in from the fabric around it. */
function removePrint(px: Buffer, W: number, H: number, areas: Pt[][]): void {
  const mask = new Uint8Array(W * H);
  for (const area of areas) {
    const xs = area.map(p => p[0]);
    const ys = area.map(p => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
      for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
        const i = (y * W + x) * 3;
        if (Math.max(px[i], px[i + 1], px[i + 2]) > 62 && inside(area, x, y)) {
          for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (inside(area, x + dx, y + dy)) mask[(y + dy) * W + x + dx] = 1;
        }
      }
    }
  }
  const todo: number[] = [];
  for (let i = 0; i < mask.length; i++) if (mask[i]) todo.push(i);
  const f = new Float32Array(px);
  // Start from the nearest fabric, working inwards, then smooth until it settles.
  let left = todo;
  const known = Uint8Array.from(mask, m => (m ? 0 : 1));
  while (left.length) {
    const next: number[] = [];
    const filled: number[] = [];
    for (const i of left) {
      let n = 0;
      const sum = [0, 0, 0];
      for (const d of [1, -1, W, -W]) if (known[i + d]) { n++; for (let c = 0; c < 3; c++) sum[c] += f[(i + d) * 3 + c]; }
      if (!n) { next.push(i); continue; }
      for (let c = 0; c < 3; c++) f[i * 3 + c] = sum[c] / n;
      filled.push(i);
    }
    if (!filled.length) break;
    for (const i of filled) known[i] = 1;
    left = next;
  }
  for (let pass = 0; pass < 900; pass++) {
    for (const i of todo) for (let c = 0; c < 3; c++) {
      const avg = (f[(i + 1) * 3 + c] + f[(i - 1) * 3 + c] + f[(i + W) * 3 + c] + f[(i - W) * 3 + c]) / 4;
      f[i * 3 + c] += 1.7 * (avg - f[i * 3 + c]);
    }
  }
  // A little grain, like the fabric's own.
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const i of todo) {
    const g = (rand() + rand() - 1) * 7;
    for (let c = 0; c < 3; c++) px[i * 3 + c] = Math.max(0, Math.min(255, Math.round(f[i * 3 + c] + g)));
  }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  // The two logos printed on every sleeve (originals in scripts/brand-apparel/).
  // Chris Bitoye Ventures' dark lettering needs a light tile on black fabric.
  const SIDE = 1000;
  const src = (f: string) => path.join(process.cwd(), 'scripts/brand-apparel', f);
  await sharp(src('logo-mutualpool.png')).trim({ threshold: 20 }).resize(SIDE, SIDE, { fit: 'inside' }).webp({ quality: 95 }).toFile(path.join(OUT, 'logo_mutualpool.webp'));
  const cbv = await sharp(await sharp(src('logo-chris-bitoye-ventures.png')).flatten({ background: '#ffffff' }).png().toBuffer())
    .trim({ background: '#ffffff', threshold: 12 }).resize(840, 840, { fit: 'inside' }).png().toBuffer();
  const tile = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}"><rect width="${SIDE}" height="${SIDE}" rx="200" fill="#fff"/></svg>`);
  await sharp(tile).composite([{ input: cbv, gravity: 'centre' }]).webp({ quality: 95 }).toFile(path.join(OUT, 'logo_cbv.webp'));
  for (const p of PHOTOS) {
    const { data, info } = await sharp(path.join(SRC, p.file)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width: W, height: H } = info;
    removePrint(data, W, H, p.areas);
    const clean = await sharp(data, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
    await sharp(clean).webp({ quality: 86 }).toFile(path.join(OUT, `photo_${p.name}.webp`));
    if (p.over.length) {
      const shapes = p.over.map(poly => `<polygon points="${poly.map(q => q.join(',')).join(' ')}" fill="#fff"/>`).join('');
      const cut = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${shapes}</svg>`)).blur(0.6).png().toBuffer();
      await sharp(clean).ensureAlpha().composite([{ input: cut, blend: 'dest-in' }]).webp({ quality: 86 }).toFile(path.join(OUT, `over_${p.name}.webp`));
    }
  }

  const logo = fs.readFileSync(path.join(process.cwd(), 'scripts/brand-apparel/sample-logo.svg'));
  const sampleLogo = await sharp(logo, { density: 200 }).resize({ width: 1000 }).png().toBuffer();
  const save = async (png: Buffer, name: string) => sharp(png).webp({ quality: 90 }).toFile(path.join(OUT, `sample_${name}.webp`));
  await save((await renderBrandFront(SAMPLE_BRAND_KIT, sampleLogo, { garment: 'BLACK', maxSide: 900 })).png, 'front');
  await save((await renderBrandBack(SAMPLE_BRAND_KIT, { garment: 'BLACK', maxSide: 1100 })).png, 'back');
  await save((await renderBrandSleeve('https://themutualpool.com/?ref=sleeve_qr', { garment: 'BLACK', maxSide: 1600 })).png, 'sleeve');
  console.log(fs.readdirSync(OUT).map(f => `${f} ${Math.round(fs.statSync(path.join(OUT, f)).size / 1024)} KB`).join('\n'));
}
void main();
