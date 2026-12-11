// AI illustrations for Gear Studio (src/server/gearIllustration.ts): sizing,
// layout, garment-aware briefs, knockout of the garment color, backdrop
// removal and composition with the exact words. No network calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  generationSize, illustrationLayout, canIllustrate, paletteGuidance, illustrationPrompt,
  cleanIllustration, composeIllustratedZone, resolveIllustration, setIllustrationResolver,
} from '../src/server/gearIllustration';

const svgPng = (w: number, h: number, body: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`)).png().toBuffer();

async function opaquePixels(png: Buffer): Promise<number> {
  const { data } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let opaque = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 128) opaque++;
  return opaque;
}

test('sizes follow the picture box, in multiples of 16, within OpenAI limits', () => {
  for (const [w, h] of [[3600, 2700], [2184, 3000], [3000, 1080], [1200, 1200], [900, 3000]]) {
    const [gw, gh] = generationSize(w, h).split('x').map(Number);
    assert.equal(gw % 16, 0); assert.equal(gh % 16, 0);
    assert.ok(gw * gh >= 655_360 && gw * gh <= 8_294_400, `${gw}x${gh}`);
    assert.ok(Math.max(gw, gh) <= 2560);
    const ratio = Math.min(3, Math.max(1 / 3, w / h));
    assert.ok(Math.abs(gw / gh - ratio) / ratio < 0.03, `${w}x${h} -> ${gw}x${gh}`);
  }
});

test('layout: picture on top of tall areas, beside the words on wide ones; small areas are words only', () => {
  const tall = illustrationLayout(3600, 4500);
  assert.deepEqual(tall.art, { left: 0, top: 0, width: 3600, height: 2700 });
  assert.deepEqual(tall.text, { left: 0, top: 2700, width: 3600, height: 1800 });
  const wide = illustrationLayout(4200, 3000);
  assert.equal(wide.art.width + wide.text.width, 4200);
  assert.equal(wide.text.left, wide.art.width);
  assert.equal(canIllustrate(3600, 4500), true);
  assert.equal(canIllustrate(900, 3000), false, 'sleeves stay text and QR only');
  assert.equal(canIllustrate(1200, 1200), true);
});

test('briefs avoid the garment color and never ask for text or logos', () => {
  assert.match(paletteGuidance('BLACK'), /No large black/);
  assert.match(paletteGuidance('WHITE'), /No large white/);
  assert.match(paletteGuidance('NEON_LIME'), /avoid lime/);
  assert.match(paletteGuidance('SAFETY_ORANGE'), /avoid orange/);
  const p = illustrationPrompt({ idea: 'a taco\u0007 with  chili', gearName: 'Courier Hoodie', garment: 'BLACK' });
  assert.match(p, /a taco with chili/, 'control characters and extra spaces are cleaned');
  assert.match(p, /no text, letters, numbers, words, logos/i);
  assert.match(p, /transparent background/);
  assert.doesNotMatch(p, /invisible/);
  assert.match(illustrationPrompt({ idea: 'x', gearName: 'g', garment: 'BLACK', strict: true }), /anything black will be invisible/);
});

test('the garment color is knocked out (so it shows through), other colors stay', async () => {
  // A near-black ring around an orange disc, on transparency.
  const art = await svgPng(400, 400, '<circle cx="200" cy="200" r="160" fill="#141518"/><circle cx="200" cy="200" r="100" fill="#f59e0b"/>');
  const onBlack = await cleanIllustration(art, 'BLACK');
  const onWhite = await cleanIllustration(art, 'WHITE');
  assert.ok(onBlack.clash > 0.5, `ring is most of the art: ${onBlack.clash}`);
  assert.ok(onWhite.clash < 0.01);
  assert.ok(await opaquePixels(onBlack.png) < (await opaquePixels(onWhite.png)) * 0.5, 'the ring is gone on black');
  assert.equal(onBlack.backdropRemoved, false);
  // Trimmed to what's left: just the orange disc on black.
  assert.ok(onBlack.width <= 205 && onBlack.width >= 195, `trimmed to the disc: ${onBlack.width}`);
});

test('a backdrop the model drew anyway is removed from the edges in', async () => {
  const art = await svgPng(300, 300, '<rect width="300" height="300" fill="#f2efe6"/><circle cx="150" cy="150" r="90" fill="#1d4ed8"/>');
  const out = await cleanIllustration(art, 'BLACK');
  assert.equal(out.backdropRemoved, true);
  const { data, info } = await sharp(out.png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(data[3], 0, 'corner is transparent');
  const mid = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 4;
  assert.equal(data[mid + 3], 255, 'the subject stays');
});

test('composition: one transparent print file with the picture and the words in their boxes', async () => {
  const picture = await svgPng(200, 200, '<circle cx="100" cy="100" r="100" fill="#e11d48"/>');
  let asked: number[] = [];
  const out = await composeIllustratedZone({
    illustration: picture, widthPx: 3600, heightPx: 4500, maxSide: 900,
    drawText: async (w, h) => { asked = [w, h]; return svgPng(w, h, `<rect width="${w}" height="${h}" fill="#ffffff"/>`); },
  });
  assert.deepEqual([out.width, out.height], [720, 900], 'scaled to maxSide');
  assert.deepEqual(asked, [720, 360], 'words get the bottom 40%');
  const { data, info } = await sharp(out.png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4);
  assert.equal(at(5, 5)[3], 0, 'transparent around the picture');
  assert.deepEqual([...at(360, 270)].slice(0, 3), [225, 29, 72], 'picture centered in its box');
  assert.equal(at(360, 800)[0], 255, 'words box drawn below');
});

test('only well-formed, known ids resolve to a stored picture', () => {
  setIllustrationResolver(id => (id === 'gill_123_abcdef01' ? Buffer.from('x') : null));
  assert.ok(resolveIllustration('gill_123_abcdef01'));
  assert.equal(resolveIllustration('gill_999_ffffffff'), null);
  assert.equal(resolveIllustration('../../etc/passwd'), null);
  assert.equal(resolveIllustration({ id: 'gill_123_abcdef01' }), null);
});
