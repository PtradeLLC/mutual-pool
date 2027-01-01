// Which apparel advertisers can choose, and that it always carries our sleeve.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FOURTHWALL_GEAR_CATALOG } from '../src/services/fourthwall';
import { gearAvailability, gearOfferProblem, sleevePrintProblem } from '../src/lib/gearOffer';
import { createProductForDesign, productProblem } from '../src/server/gearFulfillment';
import { createDemoFourthwall } from '../src/server/fourthwallClient';
import { GARMENT_HEX } from '../src/lib/gearArtSpec';
import type { FourthwallGearSetup, GearDesignOrder } from '../src/types';
import sharp from 'sharp';
import jsQR from 'jsqr';

const item = (t: string) => FOURTHWALL_GEAR_CATALOG.find(c => c.type === t)!;
const setup = (extra: Partial<FourthwallGearSetup> = {}): FourthwallGearSetup => ({
  id: 'FLEET_POLO', templateId: 't', templateName: 'Pique Polo', templateColors: ['Black', 'White'],
  regions: [{ region: 'chest_left_dtf', name: 'Chest Left', method: 'DTFX' }, { region: 'short_sleeve_left_dtf', name: 'Short Sleeve Left', method: 'DTFX' }],
  regionSizes: { chest_left_dtf: { width: 450, height: 450 }, short_sleeve_left_dtf: { width: 600, height: 525 } },
  zoneRegions: { FRONT_CHEST: 'chest_left_dtf', LEFT_SLEEVE: 'short_sleeve_left_dtf' },
  colorMap: { BLACK: 'Black', WHITE: 'White' }, updatedAt: '', updatedBy: '', ...extra,
});

test('with nothing set up, only hoodies and polos are offered: no jacket, bag or cap', () => {
  const a = gearAvailability(FOURTHWALL_GEAR_CATALOG, []);
  assert.deepEqual(Object.keys(a).sort(), ['FLEET_POLO', 'HOODIE']);
  assert.ok(!a.HOODIE!.includes('SAFETY_ORANGE'));
});

test('a chosen Fourthwall product decides the colors, and hides gear whose sleeve cannot be printed', () => {
  assert.deepEqual(gearAvailability(FOURTHWALL_GEAR_CATALOG, [setup()]).FLEET_POLO, ['BLACK', 'WHITE']);
  const noSleeve = setup({ zoneRegions: { FRONT_CHEST: 'chest_left_dtf' } });
  assert.match(sleevePrintProblem(noSleeve)!, /no left sleeve/);
  assert.match(sleevePrintProblem(setup({ zoneRegions: { LEFT_SLEEVE: 'chest_left_dtf' } }))!, /isn't a sleeve/);
  const stitched = setup({ regions: [{ region: 'short_sleeve_left_dtf', name: 'Left sleeve', method: 'EMBROIDERY' }] });
  assert.match(sleevePrintProblem(stitched)!, /embroidered/);
  for (const s of [noSleeve, stitched, setup({ colorMap: {} })]) {
    assert.ok(gearOfferProblem(item('FLEET_POLO'), s));
    assert.equal(gearAvailability(FOURTHWALL_GEAR_CATALOG, [s]).FLEET_POLO, undefined);
  }
  // A jacket is offered as soon as a product with a printed sleeve is chosen.
  assert.ok(gearAvailability(FOURTHWALL_GEAR_CATALOG, [setup({ id: 'WINDBREAKER' })]).WINDBREAKER);
});

test('a small polo sleeve is refused without a print area, and its QR code scans from the print file', async () => {
  const design = { id: 'gdes_polo', sponsorBrand: 'Sunrise', gearType: 'FLEET_POLO', baseColor: 'BLACK', zones: {
    LEFT_SLEEVE: { zone: 'LEFT_SLEEVE', label: 'Sleeve', sponsorMessage: 'ADVERTISE WITH US', fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true, brandSleeve: true, qrCodeEnabled: true, qrCodeUrl: 'https://themutualpool.com/?ref=sleeve_qr&utm_source=apparel_sleeve&utm_medium=courier_qr&utm_campaign=advertise_with_us&utm_content=gdes_polo' },
  } } as unknown as GearDesignOrder;
  assert.match(productProblem(design, item('FLEET_POLO'), setup({ zoneRegions: { FRONT_CHEST: 'chest_left_dtf' } }))!, /Advertise with us/);
  const files: Buffer[] = [];
  const api = { ...createDemoFourthwall(), uploadImage: async (png: Buffer, _n: string, w: number, h: number) => { files.push(png); assert.deepEqual([w, h], [1200, 1050]); return 'img'; }, createDesignProduct: async () => ({ productId: 'p', images: [] }) };
  await createProductForDesign(api as any, design, item('FLEET_POLO'), setup());
  const { data, info } = await sharp(files[0]).flatten({ background: GARMENT_HEX.BLACK }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const code = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  assert.match(code?.data || '', /^https:\/\/themutualpool\.com\/\?ref=sleeve_qr/);
});
