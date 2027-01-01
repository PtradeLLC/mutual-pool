// The artwork and details behind the Partner Promo Apparel page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { cleanBrandKit, normalizeWebsite, normalizePhone, websiteLabel, SAMPLE_BRAND_KIT } from '../src/lib/brandKit';
import { renderBrandFront, renderBrandBack, renderBrandSleeve, isPrintable } from '../src/server/brandApparel';
import { renderZoneArtwork } from '../src/server/gearArtwork';
import { processLogo, LogoError } from '../src/server/brandLogo';
import type { GearDesignZoneConfig } from '../src/types';

/** What a phone reads from the artwork lying on black fabric. */
async function scan(png: Buffer): Promise<string | undefined> {
  const { data, info } = await sharp(png).flatten({ background: '#121316' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data;
}
const logo = (color: string, size = 1200) => sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 4}" fill="${color}"/></svg>`) }]).png().toBuffer();

test('brand details are cleaned: unknown, unsafe and unreadable values are dropped', () => {
  assert.equal(cleanBrandKit(null), null);
  assert.equal(cleanBrandKit({ messageTop: 'no name' }), null);
  const k = cleanBrandKit({ brandName: '  Sunrise\n Donuts ', messageTop: 'x'.repeat(90), websiteUrl: 'javascript:alert(1)', phone: 'call me', brandColor: 'red', logoId: '../etc', extra: 1 })!;
  assert.equal(k.brandName, 'Sunrise Donuts');
  assert.equal(k.messageTop.length, 32);
  assert.deepEqual([k.websiteUrl, k.phone, k.brandColor, k.logoId, 'extra' in k], ['', '', '#FACC15', undefined, false]);
  assert.equal(normalizeWebsite('Brand.com'), 'https://brand.com');
  assert.equal(normalizeWebsite('http://www.brand.com/menu?a=1'), 'https://www.brand.com/menu?a=1');
  for (const bad of ['brand', 'ftp://brand.com', 'https://user:pw@brand.com', 'mailto:a@brand.com', 'http://127.0.0.1']) assert.equal(normalizeWebsite(bad), '', bad);
  assert.equal(websiteLabel('https://www.brand.com/menu'), 'brand.com');
  assert.equal(normalizePhone('+1 (555) 010-0199'), '+1 (555) 010-0199');
  assert.equal(normalizePhone('12345'), '');
  assert.equal(isPrintable('CAFÉ Niño & Co.'), true);
  assert.equal(isPrintable('東京'), false);
});

test("the back's QR code opens the brand's website; the sleeve's opens MutualPool, at any print size", async () => {
  const long = { ...SAMPLE_BRAND_KIT, websiteUrl: 'https://www.brand.com/locations/new-york/menu?utm_source=hoodie' };
  for (const [w, h] of [[3600, 4500], [3000, 3000], [4200, 4800]]) {
    assert.equal(await scan((await renderBrandBack(long, { garment: 'BLACK', width: w, height: h, maxSide: 1600 })).png), long.websiteUrl, `${w}x${h}`);
  }
  const url = 'https://themutualpool.com/?ref=sleeve_qr&utm_source=apparel_sleeve&utm_medium=courier_qr&utm_campaign=advertise_with_us&utm_content=gdes_1';
  for (const [w, h] of [[900, 3000], [1050, 1050], [1200, 4200], [1500, 1200]]) for (const garment of ['BLACK', 'WHITE'] as const) {
    assert.equal(await scan((await renderBrandSleeve(url, { garment, width: w, height: h, maxSide: 2000 })).png), url, `${w}x${h} ${garment}`);
  }
});

test('only the contact details a brand gives are printed, and short or long words all fit', async () => {
  const bare = { ...SAMPLE_BRAND_KIT, websiteUrl: '', phone: '', location: '' };
  assert.equal(await scan((await renderBrandBack(bare, { garment: 'BLACK', maxSide: 1000 })).png), undefined);
  for (const kit of [
    { ...SAMPLE_BRAND_KIT, messageTop: '', messageMain: 'GO' },
    { ...SAMPLE_BRAND_KIT, brandName: 'W'.repeat(40), messageTop: 'M'.repeat(32), messageMain: 'W'.repeat(48), location: 'W'.repeat(60) },
    { ...SAMPLE_BRAND_KIT, brandName: '東京', messageTop: '', messageMain: '' },
  ]) {
    for (const r of [await renderBrandFront(kit, null, { garment: 'BLACK', maxSide: 500 }), await renderBrandBack(kit, { garment: 'BLACK', maxSide: 500 })]) {
      // Nothing runs off the sides of the print area.
      const { data, info } = await sharp(r.png).raw().toBuffer({ resolveWithObject: true });
      let edge = 0;
      for (let y = 0; y < info.height; y++) edge += data[(y * info.width) * 4 + 3] + data[(y * info.width + info.width - 1) * 4 + 3];
      assert.equal(edge, 0);
    }
  }
});

test('print files come from the same drawing as the preview', async () => {
  const base = { label: '', sponsorMessage: 'X', fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true } as const;
  const sleeve: GearDesignZoneConfig = { ...base, zone: 'LEFT_SLEEVE', brandSleeve: true, qrCodeEnabled: true, qrCodeUrl: 'https://themutualpool.com/?ref=sleeve_qr' };
  const s = await renderZoneArtwork(sleeve, 900, 3000, 'BLACK');
  assert.deepEqual([s.width, s.height], [900, 3000]);
  assert.equal(await scan(s.png), sleeve.qrCodeUrl);
  const back = await renderZoneArtwork({ ...base, zone: 'BACK_FULL', brandKit: SAMPLE_BRAND_KIT }, 1800, 2250, 'BLACK');
  assert.equal(await scan(back.png), SAMPLE_BRAND_KIT.websiteUrl);
});

test('logos are checked, trimmed and re-encoded; dark and small ones are flagged', async () => {
  const dark = await processLogo(await logo('#101830'));
  assert.equal((await sharp(dark.data).metadata()).format, 'webp');
  assert.ok(Math.abs(dark.width - 600) <= 4, `see-through margins are trimmed (${dark.width})`);
  assert.deepEqual([dark.transparent, dark.dark, dark.lowResolution], [true, true, true]);
  const bright = await processLogo(await logo('#F472B6', 2400));
  assert.deepEqual([bright.transparent, bright.dark, bright.lowResolution], [true, false, false]);
  const solid = await processLogo(await sharp({ create: { width: 1500, height: 700, channels: 3, background: '#ffffff' } }).jpeg().toBuffer());
  assert.equal(solid.transparent, false);
  // A detailed picture is still small enough to save.
  const noise = await sharp({ create: { width: 1800, height: 1800, channels: 3, background: '#888888', noise: { type: 'gaussian', mean: 128, sigma: 50 } } }).png().toBuffer();
  const saved = await processLogo(noise).catch(e => e);
  assert.ok(saved instanceof LogoError || saved.data.length <= 680 * 1024);
  await assert.rejects(processLogo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"/>')), LogoError);
  await assert.rejects(processLogo(Buffer.from('not a picture')), LogoError);
});

test('every picture the page needs is in public/', () => {
  for (const f of ['photo_front', 'photo_back', 'photo_sleeve', 'over_front', 'over_back', 'sample_front', 'sample_back', 'sample_sleeve', 'logo_mutualpool', 'logo_cbv']) {
    assert.ok(fs.existsSync(path.join(process.cwd(), 'public/brand-apparel', `${f}.webp`)), f);
  }
});
