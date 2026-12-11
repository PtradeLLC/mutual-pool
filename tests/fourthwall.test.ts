// Fourthwall Open API client and the Gear Studio fulfillment rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import { createDemoFourthwall, createFourthwallClient, fourthwallConfigFromEnv, FourthwallApiError, type FourthwallApi, type FwExternalOrder, type FwTemplateDetail } from '../src/server/fourthwallClient';
import { suggestSetup, applySetupOverrides, productProblem, explainOrderProblem, createProductForDesign, orderItems, parseShipTo, externalOrderRequest, placeOrderOnce, applyOrderStatus, orderFromWebhook, findDesignForOrder, sizesForColor } from '../src/server/gearFulfillment';
import { renderZoneArtwork, wrapText } from '../src/server/gearArtwork';
import { FOURTHWALL_GEAR_CATALOG } from '../src/services/fourthwall';
import type { FourthwallGearSetup, GearDesignOrder } from '../src/types';

// --- a local stand-in for api.fourthwall.com and its upload storage --------
interface Seen { method: string; url: string; headers: http.IncomingHttpHeaders; body: string }
async function fakeFourthwall(handler: (req: Seen) => { status: number; body?: unknown } | 'hang') {
  const seen: Seen[] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const r: Seen = { method: req.method || '', url: req.url || '', headers: req.headers, body };
      seen.push(r);
      const out = handler(r);
      if (out === 'hang') return; // never answers: the client must time out
      res.writeHead(out.status, { 'content-type': 'application/json' });
      res.end(out.body === undefined ? '' : JSON.stringify(out.body));
    });
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, seen, close: () => new Promise<void>(r => { server.closeAllConnections(); server.close(() => r()); }) };
}

test('config comes from the API username and password; nothing without both', () => {
  assert.equal(fourthwallConfigFromEnv({ FOURTHWALL_API_USERNAME: 'u' } as any), null);
  const c = fourthwallConfigFromEnv({ FOURTHWALL_API_USERNAME: ' u ', FOURTHWALL_API_PASSWORD: 'p' } as any);
  assert.deepEqual(c, { baseUrl: 'https://api.fourthwall.com/open-api/v1.0', username: 'u', password: 'p' });
});

test('the client signs in with Basic auth and uploads artwork the way Fourthwall expects', async () => {
  const fw = await fakeFourthwall(r => {
    if (r.url === '/open-api/v1.0/product-templates/search/hoodie/page/1') return { status: 200, body: { results: [{ productId: 't1', name: 'Hoodie' }], total: 1 } };
    if (r.url === '/open-api/v1.0/media/upload-url') return { status: 201, body: { uploadUrl: `${fw.base}/storage/abc?sig=1`, fileUrl: 'https://storage.example.test/abc.png' } };
    if (r.url.startsWith('/storage/abc')) return { status: 200 };
    if (r.url === '/open-api/v1.0/media/images') return { status: 201, body: { id: 'img_1' } };
    if (r.url === '/open-api/v1.0/products') return { status: 201, body: { productId: 'prod_1', images: [{ url: 'https://cdn.example.test/m.png', color: 'Black' }] } };
    if (r.url === '/open-api/v1.0/external-orders/mutualpool/gdes_missing') return { status: 404, body: { code: 'NOT_FOUND' } };
    return { status: 500 };
  });
  try {
    const api = createFourthwallClient({ baseUrl: `${fw.base}/open-api/v1.0`, username: 'apiuser', password: 's3cret' });
    const found = await api.searchTemplates('hoodie');
    assert.equal(found.results[0].productId, 't1');
    assert.equal(fw.seen[0].headers.authorization, 'Basic ' + Buffer.from('apiuser:s3cret').toString('base64'));

    const png = Buffer.from('fake png bytes');
    assert.equal(await api.uploadImage(png, 'a.png', 10, 20), 'img_1');
    const [slot, put, register] = fw.seen.slice(1, 4);
    assert.deepEqual(JSON.parse(slot.body), { fileName: 'a.png', contentType: 'image/png', size: png.length });
    assert.equal(put.method, 'PUT');
    assert.equal(put.headers['content-type'], 'image/png');
    assert.equal(put.headers['x-goog-content-length-range'], `0,${png.length}`);
    assert.equal(put.headers.authorization, undefined, 'credentials never go to the storage URL');
    assert.deepEqual(JSON.parse(register.body), { fileUrl: 'https://storage.example.test/abc.png', width: 10, height: 20 });

    const product = await api.createDesignProduct({ productTemplateId: 't1', name: 'N', regions: [{ region: 'front', imageId: 'img_1' }], colors: ['Black'] });
    assert.equal(product.productId, 'prod_1');
    const sent = JSON.parse(fw.seen[4].body);
    assert.equal(sent.type, 'design');
    assert.equal(sent.publishOnCreate, false, 'products stay hidden from the shop');

    assert.equal(await api.getExternalOrder('mutualpool', 'gdes_missing'), null);
  } finally {
    await fw.close();
  }
});

test('wrong credentials and lost answers are reported differently', async () => {
  const fw = await fakeFourthwall(r => (r.url.includes('/order/') ? 'hang' : { status: 401, body: { message: 'Unauthorized' } }));
  try {
    const api = createFourthwallClient({ baseUrl: fw.base, username: 'u', password: 'wrong' });
    await assert.rejects(api.searchTemplates(''), (e: FourthwallApiError) => e.status === 401 && !e.unclear && /USERNAME/.test(e.message));
  } finally {
    await fw.close();
  }
  // A request that never gets an answer (network drop, timeout) is "unclear":
  // it may have been processed, so the caller must look before retrying.
  const dropped = createFourthwallClient({ baseUrl: 'http://127.0.0.1:9', username: 'u', password: 'p' }, (async () => { throw new TypeError('fetch failed'); }) as any);
  await assert.rejects(dropped.getOrder('o1'), (e: FourthwallApiError) => e.unclear && e.status === 0);
  // A server error is unclear too; a 4xx refusal is not.
  const fw2 = await fakeFourthwall(r => (r.url.endsWith('/external-orders') ? { status: 503 } : { status: 400, body: { code: 'EXTERNAL_ORDER_VALIDATION_FAILED', message: 'bad zip' } }));
  try {
    const api = createFourthwallClient({ baseUrl: fw2.base, username: 'u', password: 'p' });
    const req = { externalOrderId: 'x', externalSource: 'mutualpool', items: [], shippingAddress: {} as any, billingAddress: {} as any };
    await assert.rejects(api.createExternalOrder(req), (e: FourthwallApiError) => e.unclear && e.status === 503);
    await assert.rejects(api.validateExternalOrder(req), (e: FourthwallApiError) => !e.unclear && e.code === 'EXTERNAL_ORDER_VALIDATION_FAILED' && /bad zip/.test(e.message));
  } finally {
    await fw2.close();
  }
});

// --- setup -----------------------------------------------------------------
const HOODIE = FOURTHWALL_GEAR_CATALOG.find(c => c.type === 'HOODIE')!;
const TEMPLATE: FwTemplateDetail = {
  productId: 'tmpl_hoodie',
  name: 'Premium Hoodie',
  brand: 'Bella+Canvas',
  minimumOrdersNumber: null,
  supportsBackendRendering: true,
  colorVariants: [
    { color: { name: 'Black', hex: '#0b0b0b' }, available: true, sizeVariants: [{ variantId: 'v_b_m', size: 'M', available: true }, { variantId: 'v_b_l', size: 'L', available: true }] },
    { color: { name: 'Dark Grey Heather', hex: '#3e3e40' }, available: true, sizeVariants: [] },
    { color: { name: 'Orange', hex: '#f26b21' }, available: true, sizeVariants: [] },
    { color: { name: 'Pink', hex: '#f4b6c2' }, available: true, sizeVariants: [] },
  ],
  // Shaped like Fourthwall's real responses (Dec 2026): one area can appear
  // twice under two names, and each area says how it is produced.
  customizableAreas: [
    { regionId: 'front', name: 'Front', available: true, productionMethod: 'DTFX', dimensions: { dpi: 150, pixelsWidth: 1800, pixelsHeight: 2400, inchesWidth: 12, inchesHeight: 16 } },
    { regionId: 'back', name: 'Back', available: true, productionMethod: 'DTFX', dimensions: { dpi: 150, pixelsWidth: 1800, pixelsHeight: 2400, inchesWidth: 12, inchesHeight: 16 } },
    { regionId: 'back', name: 'Back Large', available: true, productionMethod: 'DTFX', dimensions: { dpi: 150, pixelsWidth: 1800, pixelsHeight: 2400, inchesWidth: 12, inchesHeight: 16 } },
    { regionId: 'long_sleeve_left_dtf', name: 'Sleeve Left', available: true, productionMethod: 'DTFX', dimensions: null },
    { regionId: 'embroidery_wrist_right', name: 'Right wrist', available: true, productionMethod: 'EMBROIDERY', dimensions: null },
    { regionId: 'hood', name: 'Hood', available: false },
  ],
};

function setupFor(): FourthwallGearSetup {
  return { ...suggestSetup(HOODIE, TEMPLATE), updatedAt: '2026-12-01T00:00:00Z', updatedBy: 'admin' };
}

test('the setup guesses print areas and colors from the Fourthwall template', () => {
  const s = setupFor();
  assert.deepEqual(s.zoneRegions, { FRONT_CHEST: 'front', BACK_FULL: 'back', LEFT_SLEEVE: 'long_sleeve_left_dtf', RIGHT_SLEEVE: 'embroidery_wrist_right' });
  assert.equal(s.regions.filter(r => r.region === 'back').length, 1, 'a print area listed twice appears once');
  assert.equal(s.regions.find(r => r.region === 'embroidery_wrist_right')?.method, 'EMBROIDERY');
  assert.equal(s.colorMap.BLACK, 'Black');
  assert.equal(s.colorMap.STEALTH_CHARCOAL, 'Dark Grey Heather');
  assert.equal(s.colorMap.SAFETY_ORANGE, 'Orange');
  assert.equal(s.colorMap.NAVY, undefined, 'no navy on this template');
  assert.ok(!s.regions.some(r => r.region === 'hood'), 'unavailable areas are left out');
  assert.deepEqual(s.regionSizes.front, { width: 1800, height: 2400 });
});

test('admin changes to the setup must name real print areas and colors', () => {
  const s = setupFor();
  assert.match(applySetupOverrides(s, { zoneRegions: { RIGHT_SLEEVE: 'hood' } }, HOODIE)!, /no print area/);
  assert.match(applySetupOverrides(s, { colorMap: { NAVY: 'Navy' } }, HOODIE)!, /doesn't come in/);
  assert.match(applySetupOverrides(setupFor(), { zoneRegions: { RIGHT_SLEEVE: 'front' } }, HOODIE)!, /same Fourthwall print area/);
  const ok = setupFor();
  assert.equal(applySetupOverrides(ok, { zoneRegions: { LEFT_SLEEVE: '' }, colorMap: { NAVY: 'Black' } }, HOODIE), null);
  assert.equal(ok.zoneRegions.LEFT_SLEEVE, undefined);
  assert.equal(ok.colorMap.NAVY, 'Black');
});

function design(over: Partial<GearDesignOrder> = {}): GearDesignOrder {
  return {
    id: `gdes_test_${Math.random().toString(36).slice(2, 8)}`,
    sponsorBrand: 'Chime', sponsorContactEmail: 'growth@example.test', sponsorContactName: 'R',
    gearType: 'HOODIE', gearName: HOODIE.name, baseColor: 'BLACK', quantity: 20, unitCostUsd: 34, totalEstimatedCostUsd: 680,
    zones: {
      FRONT_CHEST: { zone: 'FRONT_CHEST', label: 'Front', sponsorMessage: 'CHIME', fontSize: 'md', textColor: '#25C974', badgeStyle: 'NONE', active: true },
      BACK_FULL: { zone: 'BACK_FULL', label: 'Back', sponsorMessage: 'Zero monthly fees', subMessage: 'chime.com', fontSize: 'xl', textColor: '#ffffff', badgeStyle: 'OUTLINED', active: true },
      RIGHT_SLEEVE: { zone: 'RIGHT_SLEEVE', label: 'Right sleeve', sponsorMessage: '', fontSize: 'sm', textColor: '#ffffff', badgeStyle: 'NONE', active: true },
    },
    status: 'PENDING_APPROVAL', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
    ...over,
  };
}

test('a design can only be made once its gear, color and print zones are set up', () => {
  assert.match(productProblem(design(), HOODIE, undefined)!, /Choose the Fourthwall product/);
  assert.match(productProblem(design({ baseColor: 'NAVY' }), HOODIE, setupFor())!, /no color set for NAVY/);
  const withSleeve = design();
  withSleeve.zones.RIGHT_SLEEVE.sponsorMessage = 'TAG';
  const noRightSleeve = setupFor();
  delete noRightSleeve.zoneRegions.RIGHT_SLEEVE;
  assert.match(productProblem(withSleeve, HOODIE, noRightSleeve)!, /no print area for: Right sleeve/);
  assert.equal(productProblem(design(), HOODIE, setupFor()), null, 'empty zones are skipped');
  // A QR code can't be embroidered.
  const qrOnWrist = design();
  qrOnWrist.zones.RIGHT_SLEEVE = { ...qrOnWrist.zones.RIGHT_SLEEVE, sponsorMessage: 'SCAN', qrCodeEnabled: true, qrCodeUrl: 'https://themutualpool.com/' };
  assert.match(productProblem(qrOnWrist, HOODIE, setupFor())!, /embroidered/);
});

test("Fourthwall's order problems are explained in plain words", () => {
  // Real response when the shop has no card on file (Dec 2026).
  assert.match(explainOrderProblem({ code: 'INSUFFICIENT_BALANCE', message: 'No default payment method configured' }), /Settings > Billing/);
  assert.equal(explainOrderProblem({ code: 'X', message: 'Bad zip' }), 'Bad zip');
});

test('approval renders one artwork per printed zone and creates a hidden product in the chosen color', async () => {
  const demo = createDemoFourthwall();
  const uploads: Array<{ w: number; h: number }> = [];
  let productReq: any = null;
  const api: FourthwallApi = {
    ...demo,
    getTemplate: demo.getTemplate.bind(demo),
    uploadImage: async (png, name, w, h) => { uploads.push({ w, h }); assert.ok(png.length > 100); return `img_${uploads.length}`; },
    createDesignProduct: async req => { productReq = req; return { productId: 'prod_x', images: [{ url: 'https://cdn.example.test/1.png', color: 'Black' }, { url: 'https://cdn.example.test/2.png', color: 'Orange' }] }; },
  };
  const out = await createProductForDesign(api, design(), HOODIE, setupFor());
  assert.equal(out.productId, 'prod_x');
  assert.deepEqual(out.mockups, ['https://cdn.example.test/1.png']);
  assert.deepEqual(uploads, [{ w: 1800, h: 2400 }, { w: 1800, h: 2400 }]);
  assert.deepEqual(productReq.regions.map((r: any) => r.region), ['front', 'back']);
  assert.deepEqual(productReq.colors, ['Black']);
  assert.equal(productReq.productTemplateId, 'tmpl_hoodie');
});

// --- ordering --------------------------------------------------------------
const PRODUCT = { id: 'prod_x', variants: [
  { id: 'pv_b_m', attributes: { color: { name: 'Black' }, size: { name: 'M' } } },
  { id: 'pv_b_l', attributes: { color: { name: 'Black' }, size: { name: 'L' } } },
  { id: 'pv_o_m', attributes: { color: { name: 'Orange' }, size: { name: 'M' } } },
] };

test('sizes become Fourthwall variants of the design color', () => {
  assert.deepEqual(sizesForColor(PRODUCT, 'Black').map(s => s.size), ['M', 'L']);
  assert.deepEqual(orderItems(PRODUCT, 'Black', { M: 3, L: '2', XL: 0 }), { items: [{ variantId: 'pv_b_m', quantity: 3 }, { variantId: 'pv_b_l', quantity: 2 }], units: 5 });
  assert.match((orderItems(PRODUCT, 'Black', { XL: 1 }) as any).error, /isn't available/);
  assert.match((orderItems(PRODUCT, 'Black', { M: 1.5 }) as any).error, /whole number/);
  assert.match((orderItems(PRODUCT, 'Black', {}) as any).error, /at least one/);
});

test('a shipping address needs a name, street, city, ZIP and (in the US) a state', () => {
  assert.match((parseShipTo({ firstName: 'A' }) as any).error, /lastName, address1, city, zip/);
  assert.match((parseShipTo({ firstName: 'A', lastName: 'B', address1: '1 Main', city: 'Austin', zip: '78701' }) as any).error, /state/);
  const a = parseShipTo({ firstName: 'A', lastName: 'B', address1: '1 Main', city: 'Austin', state: 'TX', zip: '78701', country: 'us' });
  assert.equal((a as any).country, 'US');
});

const SHIP = { firstName: 'Ana', lastName: 'Lee', address1: '1 Main St', city: 'Austin', state: 'TX', zip: '78701', country: 'US' };
const ORDER: FwExternalOrder = { orderId: 'ord_1', externalOrderId: 'x', friendlyId: 'ABC123', status: 'CONFIRMED', costs: { totalCreatorCost: { value: 512.4, currency: 'USD' } } };

function scriptedApi(script: { existingBefore?: FwExternalOrder | null; create: () => Promise<FwExternalOrder>; existingAfter?: FwExternalOrder | null }) {
  let lookups = 0;
  let creates = 0;
  const api = {
    getExternalOrder: async () => (lookups++ === 0 ? script.existingBefore ?? null : script.existingAfter ?? null),
    createExternalOrder: async () => { creates++; return script.create(); },
  } as unknown as FourthwallApi;
  return { api, counts: () => ({ lookups, creates }) };
}

test('an order is placed once: the design id is the order id and earlier attempts are found first', async () => {
  const d = design();
  const req = externalOrderRequest(d, [{ variantId: 'pv_b_m', quantity: 3 }], SHIP);
  assert.equal(req.externalOrderId, d.id);
  assert.equal(req.externalSource, 'mutualpool');

  // Normal case.
  let s = scriptedApi({ create: async () => ORDER });
  let r = await placeOrderOnce(s.api, d, req);
  assert.ok(r.ok && !r.alreadyPlaced);

  // An earlier attempt went through: nothing new is ordered.
  s = scriptedApi({ existingBefore: ORDER, create: async () => { throw new Error('must not order again'); } });
  r = await placeOrderOnce(s.api, d, req);
  assert.ok(r.ok && r.alreadyPlaced);
  assert.equal(s.counts().creates, 0);

  // The answer is lost but Fourthwall has the order.
  s = scriptedApi({ create: async () => { throw new FourthwallApiError('timed out', 0, undefined, true); }, existingAfter: ORDER });
  r = await placeOrderOnce(s.api, d, req);
  assert.ok(r.ok);

  // The answer is lost and Fourthwall shows nothing yet: unclear, not a refusal.
  s = scriptedApi({ create: async () => { throw new FourthwallApiError('timed out', 0, undefined, true); }, existingAfter: null });
  r = await placeOrderOnce(s.api, d, req);
  assert.ok(!r.ok && r.unclear && /may or may not/.test(r.message));

  // Fourthwall says duplicate: the existing order is recorded.
  s = scriptedApi({ create: async () => { throw new FourthwallApiError('dup', 409, 'EXTERNAL_ORDER_DUPLICATE', false); }, existingAfter: ORDER });
  r = await placeOrderOnce(s.api, d, req);
  assert.ok(r.ok && r.alreadyPlaced);

  // No payment method on the shop: a clear refusal with what to do.
  s = scriptedApi({ create: async () => { throw new FourthwallApiError('no pm', 402, 'EXTERNAL_ORDER_NO_PAYMENT_METHOD', false); } });
  r = await placeOrderOnce(s.api, d, req);
  assert.ok(!r.ok && !r.unclear && r.status === 402 && /payment method/.test(r.message));
});

test('the demo stand-in runs the whole flow and refuses a duplicate order', async () => {
  const api = createDemoFourthwall();
  const tmpl = (await api.searchTemplates('hoodie')).results[0];
  const template = await api.getTemplate(tmpl.productId);
  const setup: FourthwallGearSetup = { ...suggestSetup(HOODIE, template), updatedAt: '', updatedBy: '' };
  const d = design();
  assert.equal(productProblem(d, HOODIE, setup), null);
  const made = await createProductForDesign(api, d, HOODIE, setup);
  const product = await api.getProduct(made.productId);
  const sized = orderItems(product, made.colorName, { M: 10, L: 10 }) as any;
  const req = externalOrderRequest(d, sized.items, SHIP);
  const quote = await api.validateExternalOrder(req);
  assert.ok(quote.valid && quote.estimatedCosts!.totalCreatorCost!.value! > 0);
  const first = await placeOrderOnce(api, d, req);
  assert.ok(first.ok && !first.alreadyPlaced);
  const again = await placeOrderOnce(api, d, req);
  assert.ok(again.ok && again.alreadyPlaced, 'the second attempt finds the first order');
});

// --- order updates ---------------------------------------------------------
test('webhook events update the matching design and ignore stale or unrelated ones', () => {
  const d = design({ status: 'DISPATCHED_TO_FOURTHWALL', fourthwallOrderId: 'ord_1', fourthwallOrderNumber: 'ABC123' });
  const other = design({ id: 'gdes_other' });
  const updated = { id: 'evt_1', type: 'ORDER_UPDATED', data: { order: { id: 'ord_1', friendlyId: 'ABC123', status: 'IN_PRODUCTION', updatedAt: '2026-12-02T10:00:00Z' }, update: { type: 'STATUS' } } };
  const order = orderFromWebhook(updated)!;
  assert.equal(findDesignForOrder([other, d], order), d);
  assert.ok(applyOrderStatus(d, order.status, order.updatedAt));
  assert.equal(d.status, 'PRINTING');
  assert.equal(d.fourthwallOrderStatus, 'IN_PRODUCTION');

  // An older event arriving late doesn't move the order backwards.
  assert.equal(applyOrderStatus(d, 'CONFIRMED', '2026-12-02T09:00:00Z'), false);
  assert.equal(d.fourthwallOrderStatus, 'IN_PRODUCTION');

  assert.ok(applyOrderStatus(d, 'SHIPPED', '2026-12-03T09:00:00Z'));
  assert.equal(d.status, 'COMPLETED');
  assert.equal(d.fourthwallProductionStage, 'FULFILLED');

  // ORDER_PLACED carries the order directly in data.
  assert.equal(orderFromWebhook({ type: 'ORDER_PLACED', data: { id: 'o', status: 'CONFIRMED' } })!.id, 'o');
  // Old-style flat payloads and other event types are ignored.
  assert.equal(orderFromWebhook({ event: 'ORDER_UPDATED', order_id: 'ord_1', status: 'SHIPPED' }), null);
  assert.equal(orderFromWebhook({ type: 'DONATION', data: {} }), null);
  // An order placed while our request was in flight is matched by its metadata.
  const placing = design({ fourthwallOrderPlacing: true });
  assert.equal(findDesignForOrder([placing], { id: 'ord_9', status: 'CONFIRMED', metadata: { mutualpoolDesignId: placing.id } }), placing);
});

// --- artwork ---------------------------------------------------------------
test('artwork is a transparent PNG of the print area with the text drawn on it', async () => {
  const zone = design().zones.FRONT_CHEST;
  const { png, width, height } = await renderZoneArtwork(zone, 1200, 800);
  assert.deepEqual([width, height], [1200, 800]);
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let inked = 0;
  for (let i = 3; i < data.length; i += info.channels) if (data[i] > 200) inked++;
  const share = inked / (info.width * info.height);
  assert.ok(share > 0.02 && share < 0.6, `text should cover part of the area (covered ${(share * 100).toFixed(1)}%); if 0, no font is installed`);
  // Huge areas are scaled down; words are kept whole where possible.
  assert.equal(Math.max((await renderZoneArtwork(zone, 9000, 3000)).width, 0), 6000);
  assert.deepEqual(wrapText('ADVERTISE WITH US', 10), ['ADVERTISE', 'WITH US']);
  // Tall, narrow areas (sleeves) get the text along their length.
  const sleeve = await renderZoneArtwork({ ...zone, sponsorMessage: 'ADVERTISE WITH US' }, 450, 2100);
  assert.deepEqual([sleeve.width, sleeve.height], [450, 2100]);
});

test('gear pricing: cost plus 50% rounded up, admin prices win, and the margin is per order', async () => {
  const { gearUnitCost, gearUnitPrice, templateUnitCost, orderMargin, parsePriceInput, ESTIMATED_UNIT_COST_USD } = await import('../src/server/gearPricing');
  assert.equal(gearUnitCost('HOODIE'), ESTIMATED_UNIT_COST_USD.HOODIE);
  assert.equal(gearUnitPrice('HOODIE'), Math.ceil(ESTIMATED_UNIT_COST_USD.HOODIE * 1.5));
  assert.equal(gearUnitPrice('FLEET_POLO', { unitCostUsd: 21.4 }), 33, '32.10 rounds up to 33');
  assert.equal(gearUnitPrice('FLEET_POLO', { unitCostUsd: 21.4, sponsorPriceUsd: 39.99 }), 39.99);
  for (const t of Object.keys(ESTIMATED_UNIT_COST_USD) as Array<keyof typeof ESTIMATED_UNIT_COST_USD>) assert.ok(gearUnitPrice(t) > gearUnitCost(t), t);

  const variants = (prices: number[], available = true) => prices.map(p => ({ available, price: { value: p, currency: 'USD' } }));
  const template = { colorVariants: [
    { color: { name: 'Black' }, available: true, sizeVariants: variants([24, 24, 27.5]) },
    { color: { name: 'Gold' }, available: true, sizeVariants: variants([31]) },
    { color: { name: 'Gone' }, available: false, sizeVariants: variants([90]) },
  ] };
  assert.equal(templateUnitCost(template, ['Black']), 27.5, 'the dearest size of the colors in use');
  assert.equal(templateUnitCost(template), 31);
  assert.equal(templateUnitCost({ colorVariants: [] }), null);

  assert.deepEqual(orderMargin({ unitCostUsd: 45 }, 12, 400), { sponsorUnitUsd: 45, sponsorTotalUsd: 540, marginUsd: 140, marginPct: 25.9 });
  assert.equal(orderMargin({ unitCostUsd: 30 }, 10, 320).marginUsd, -20);

  assert.equal(parsePriceInput(undefined), undefined);
  assert.equal(parsePriceInput(''), null);
  assert.equal(parsePriceInput('49.999'), 50);
  assert.equal(parsePriceInput(0), 'invalid');
  assert.equal(parsePriceInput('abc'), 'invalid');
  assert.equal(parsePriceInput(5000), 'invalid');
});

test('AI billing and quota refusals are recognised, other errors are not', async () => {
  const { aiBillingProblem } = await import('../src/server/alerts');
  const depleted = Object.assign(new Error('{"error":{"code":402,"message":"Your prepayment credits are depleted.","status":"RESOURCE_EXHAUSTED"}}'), { status: 402 });
  assert.equal(aiBillingProblem(depleted), 'out of credits');
  assert.equal(aiBillingProblem(Object.assign(new Error('Too many requests'), { status: 429 })), 'over its quota');
  assert.equal(aiBillingProblem(new Error('API key not valid. Please pass a valid API key.')), 'refusing the API key');
  assert.equal(aiBillingProblem(new Error('The model did not return JSON.')), null);
  assert.equal(aiBillingProblem(Object.assign(new Error('timeout'), { status: 504 })), null);
});

test('advertiser status: approved beats pending beats declined; email links only when verified', async () => {
  const { advertiserStatus } = await import('../src/server/advertiserApproval');
  const me = { id: 'u1', email: 'Brand@Example.test', emailVerified: true };
  const inq = (id: string, status: string, extra: Record<string, unknown> = {}) => ({ id, brandName: `B${id}`, contactEmail: 'x@example.test', status, submittedAt: `2026-12-0${id}T00:00:00Z`, ...extra });
  assert.equal(advertiserStatus(me, []).status, 'NONE');
  assert.equal(advertiserStatus(null, [inq('1', 'APPROVED', { userId: 'u1' })]).status, 'NONE');
  assert.equal(advertiserStatus(me, [], true).status, 'APPROVED', 'admins');
  assert.equal(advertiserStatus(me, [inq('1', 'NEW', { userId: 'u1' })]).status, 'PENDING');
  assert.equal(advertiserStatus(me, [inq('1', 'DECLINED', { userId: 'u1', reviewNote: 'no' })]).note, 'no');
  assert.equal(advertiserStatus(me, [inq('1', 'DECLINED', { userId: 'u1' }), inq('2', 'NEW', { userId: 'u1' })]).status, 'PENDING');
  assert.equal(advertiserStatus(me, [inq('1', 'APPROVED', { userId: 'u1' }), inq('2', 'NEW', { userId: 'u1' })]).status, 'APPROVED');
  assert.equal(advertiserStatus(me, [inq('1', 'APPROVED', { userId: 'u2' })]).status, 'NONE', "someone else's inquiry");
  // Matched by email (case-insensitive) only when the user's email is verified.
  const byEmail = [inq('1', 'APPROVED', { contactEmail: ' brand@example.TEST ' })];
  assert.equal(advertiserStatus(me, byEmail).status, 'APPROVED');
  assert.equal(advertiserStatus({ ...me, emailVerified: false }, byEmail).status, 'NONE');
});

test('campaign lifecycle: launch starts the clock, pauses push the end out, the run ends by itself, and the email invites a new campaign', async () => {
  const { applyCampaignAction, campaignsDueToEnd, endCampaign, campaignResults, campaignEndedEmail, actionForStatus } = await import('../src/server/campaignLifecycle');
  const DAY = 86_400_000;
  const t0 = new Date('2027-01-04T15:00:00Z');
  const c: any = { id: 'camp_1', title: 'Morning Rush', brandName: 'Example Coffee', status: 'pending', durationWeeks: 2, gearRequired: [], requirements: [] };
  assert.match(applyCampaignAction(c, 'launch', t0)!, /not approved/);
  c.status = 'recruiting';
  assert.equal(applyCampaignAction(c, 'resume', t0), 'Only a paused campaign can be resumed.');
  assert.equal(applyCampaignAction(c, 'launch', t0), null);
  assert.equal(c.status, 'active');
  assert.equal(new Date(c.endsAt).getTime(), t0.getTime() + 14 * DAY);

  // Paused for 3 days: the end moves 3 days later.
  assert.equal(applyCampaignAction(c, 'pause', new Date(t0.getTime() + 5 * DAY)), null);
  assert.deepEqual(campaignsDueToEnd([c], new Date(t0.getTime() + 30 * DAY)), [], 'paused campaigns never end by themselves');
  assert.equal(applyCampaignAction(c, 'resume', new Date(t0.getTime() + 8 * DAY)), null);
  assert.equal(new Date(c.endsAt).getTime(), t0.getTime() + 17 * DAY);
  assert.deepEqual(campaignsDueToEnd([c], new Date(t0.getTime() + 16 * DAY)), []);
  assert.deepEqual(campaignsDueToEnd([c], new Date(t0.getTime() + 17 * DAY)), [c]);

  endCampaign(c, 'SCHEDULE', new Date(t0.getTime() + 17 * DAY));
  assert.equal(c.status, 'completed');
  assert.match(applyCampaignAction(c, 'launch', t0)!, /can't be launched/);
  assert.match(applyCampaignAction(c, 'end', t0)!, /can't be ended/);

  const shifts = [
    { campaign: { id: 'camp_1' }, status: 'COMPLETED', payoutEligible: true, courierId: 'a', payoutAmountUsd: 80 },
    { campaign: { id: 'camp_1' }, status: 'COMPLETED', payoutEligible: true, courierId: 'a', payoutAmountUsd: 80 },
    { campaign: { id: 'camp_1' }, status: 'COMPLETED', payoutEligible: true, courierId: 'b', payoutAmountUsd: 80 },
    { campaign: { id: 'camp_1' }, status: 'COMPLETED', payoutEligible: false, courierId: 'c', payoutAmountUsd: 0 },
    { campaign: { id: 'camp_1' }, status: 'ACTIVE', courierId: 'd' },
    { campaign: { id: 'other' }, status: 'COMPLETED', payoutEligible: true, courierId: 'e', payoutAmountUsd: 80 },
  ];
  const r = campaignResults('camp_1', shifts);
  assert.deepEqual(r, { shifts: 3, couriers: 2, shiftPayUsd: 240, estimatedImpressions: 4350 });
  const mail = campaignEndedEmail(c, r, { name: 'Dana', appUrl: 'https://app.example.test' });
  assert.equal(mail.subject, 'Your campaign "Morning Rush" has ended');
  assert.match(mail.text, /end of its 2-week run/);
  assert.match(mail.text, /Verified courier shifts: 3/);
  assert.match(mail.text, /run another campaign/);
  assert.match(mail.text, /https:\/\/app\.example\.test\/advertise/);

  // The older { status } requests map onto actions.
  assert.equal(actionForStatus('recruiting', 'active'), 'launch');
  assert.equal(actionForStatus('paused', 'active'), 'resume');
  assert.equal(actionForStatus('active', 'completed'), 'end');
  assert.equal(actionForStatus('active', 'rejected'), null);
});

test('campaign gear: US address and sizes are required; carriers get tracking links; status moves in order', async () => {
  const { parseGearDetails, applyGearUpdate, trackingUrl } = await import('../src/server/campaignGear');
  const ok = parseGearDetails({ shipTo: { street: ' 1  Main St ', city: 'Austin', state: 'tx', zipCode: '78701-1234' }, sizes: { jacketSize: 'xl', shirtSize: 'M' } }, 'Ana Lee');
  assert.ok(!('error' in ok));
  if (!('error' in ok)) {
    assert.deepEqual(ok.shipTo, { name: 'Ana Lee', street: '1 Main St', city: 'Austin', state: 'TX', zipCode: '78701-1234' });
    assert.deepEqual(ok.sizes, { jacketSize: 'XL', shirtSize: 'M' });
  }
  assert.ok('error' in parseGearDetails({ shipTo: { street: '1 Main St', city: 'Austin', state: 'TX', zipCode: '787' }, sizes: { jacketSize: 'L', shirtSize: 'L' } }, 'A'));
  assert.ok('error' in parseGearDetails({ shipTo: { street: '1 Main St', city: 'Austin', state: 'TX', zipCode: '78701' }, sizes: { jacketSize: 'HUGE', shirtSize: 'L' } }, 'A'));
  assert.ok('error' in parseGearDetails({}, 'A'));

  assert.equal(trackingUrl('USPS', '9400 1'), 'https://tools.usps.com/go/TrackConfirmAction?tLabels=9400%201');
  assert.equal(trackingUrl('Other', 'ABC123'), null);
  assert.equal(trackingUrl('UPS', undefined), null);

  const e: any = { id: 'e1', campaignId: 'c', userId: 'u', enrolledAt: '2026-12-11T00:00:00Z', gearStatus: 'TO_SHIP' };
  const now = new Date('2026-12-12T00:00:00Z');
  assert.equal(applyGearUpdate(e, { status: 'DELIVERED' }, 'adm', now), 'Mark it shipped first.');
  assert.equal(applyGearUpdate(e, { status: 'SHIPPED', carrier: 'UPS', trackingNumber: '12' }, 'adm', now), 'Enter the tracking number (letters and numbers).');
  assert.equal(applyGearUpdate(e, { status: 'SHIPPED', carrier: 'fedex', trackingNumber: '7712 3456 7890' }, 'adm', now), null);
  assert.deepEqual([e.gearStatus, e.carrier, e.trackingNumber, e.shippedAt], ['SHIPPED', 'FedEx', '771234567890', now.toISOString()]);
  assert.equal(applyGearUpdate(e, { status: 'DELIVERED' }, 'adm', now), null);
  assert.equal(applyGearUpdate(e, { status: 'TO_SHIP' }, 'adm', now), null);
  assert.equal(e.trackingNumber, undefined, 'undo clears the tracking number');
  assert.equal(applyGearUpdate(e, { status: 'LOST' }, 'adm', now), 'Choose shipped, delivered or to ship.');
});
