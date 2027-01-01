// Gear Studio end to end on the DEMO_MODE test server, which uses the offline
// Fourthwall stand-in (src/server/fourthwallClient.ts): setup, approval,
// price check, order, and a signed order update.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const WEBHOOK_SECRET = process.env.FOURTHWALL_WEBHOOK_SECRET || 'fw_test_secret';
const stamp = Date.now().toString(36);

const user = (id: string, extra: Record<string, string> = {}) => ({ 'content-type': 'application/json', 'x-user-id': id, 'x-user-email': `${id}@example.test`, 'x-user-name': 'Gear Tester', ...extra });
const admin = user(`usr_gear_admin_${stamp}`, { 'x-user-role': 'Admin' });
const sponsor = user(`usr_gear_sponsor_${stamp}`);

async function api(path: string, headers: Record<string, string>, body?: unknown, method?: string) {
  const res = await fetch(`${BASE_URL}${path}`, { method: method || (body === undefined ? 'GET' : 'POST'), headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

const SHIP_TO = { firstName: 'Ana', lastName: 'Lee', address1: '1 Main St', city: 'Austin', state: 'TX', zip: '78701', country: 'US' };

test('a sponsor design is approved onto a Fourthwall product, priced, ordered once and tracked', async () => {
  const status = await api('/api/admin/fourthwall/setup', admin);
  assert.equal(status.status, 200);
  assert.equal(status.body.connected, true);
  assert.equal(status.body.live, false, 'tests never reach the real Fourthwall');
  assert.equal((await api('/api/admin/fourthwall/setup', sponsor)).status, 403);

  const found = await api('/api/admin/fourthwall/templates?q=hoodie', admin);
  const template = found.body.results[0];
  assert.ok(template?.productId);
  const setup = await api('/api/admin/fourthwall/setup/HOODIE', admin, { templateId: template.productId });
  assert.equal(setup.status, 200, JSON.stringify(setup.body));
  assert.equal(setup.body.setup.colorMap.BLACK, 'Black');
  assert.equal(setup.body.setup.zoneRegions.FRONT_CHEST, 'front');

  const created = await api('/api/fourthwall/designs', sponsor, {
    sponsorBrand: 'TestBrand', gearType: 'HOODIE', baseColor: 'BLACK', quantity: 12,
    zones: {
      FRONT_CHEST: { zone: 'FRONT_CHEST', label: 'Front', sponsorMessage: 'TESTBRAND', fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true },
      BACK_FULL: { zone: 'BACK_FULL', label: 'Back', sponsorMessage: 'Ride with us', fontSize: 'xl', textColor: '#ffffff', badgeStyle: 'OUTLINED', active: true },
    },
  });
  assert.equal(created.status, 201);
  const id = created.body.design.id;

  // Only approved advertisers can send a design for printing.
  assert.deepEqual((await api('/api/advertiser/status', sponsor)).body, { status: 'NONE', signedIn: true });
  const refused = await api(`/api/fourthwall/designs/${id}/submit`, sponsor, {});
  assert.equal(refused.status, 403);
  assert.equal(refused.body.error, 'ADVERTISER_NOT_APPROVED');
  const inquiry = await api('/api/campaigns/advertiser-inquiry', sponsor, { brandName: 'TestBrand', contactName: 'Gear Tester', contactEmail: 'brand@example.test' });
  assert.equal(inquiry.status, 200, JSON.stringify(inquiry.body));
  assert.equal((await api('/api/advertiser/status', sponsor)).body.status, 'PENDING');
  const stillRefused = await api(`/api/fourthwall/designs/${id}/submit`, sponsor, {});
  assert.equal(stillRefused.status, 403);
  assert.equal(stillRefused.body.status, 'PENDING');
  assert.equal((await api(`/api/admin/advertiser-inquiries/${inquiry.body.inquiry.id}/review`, sponsor, { decision: 'APPROVE' })).status, 403);
  const list = await api('/api/campaigns/advertiser-inquiries', admin);
  assert.equal(list.body.inquiries.find((i: any) => i.id === inquiry.body.inquiry.id)?.linkedAccount?.id, sponsor['x-user-id']);
  const approvedInq = await api(`/api/admin/advertiser-inquiries/${inquiry.body.inquiry.id}/review`, admin, { decision: 'APPROVE', note: 'Welcome aboard' });
  assert.equal(approvedInq.status, 200, JSON.stringify(approvedInq.body));
  assert.equal(approvedInq.body.inquiry.status, 'APPROVED');
  assert.equal((await api('/api/advertiser/status', sponsor)).body.status, 'APPROVED');
  assert.equal((await api(`/api/fourthwall/designs/${id}/submit`, sponsor, {})).status, 200);

  assert.equal((await api(`/api/fourthwall/designs/${id}/approve`, sponsor, {})).status, 403);
  const approved = await api(`/api/fourthwall/designs/${id}/approve`, admin, {});
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.design.status, 'APPROVED');
  assert.ok(approved.body.design.fourthwallProductId);
  assert.equal(approved.body.design.fourthwallOrderId, undefined, 'approval alone orders nothing');

  const options = await api(`/api/fourthwall/designs/${id}/order-options`, admin);
  assert.deepEqual(options.body.sizes, ['S', 'M', 'L', 'XL', '2XL']);

  const order = { sizes: { M: 6, L: 6 }, shipTo: SHIP_TO };
  assert.equal((await api(`/api/fourthwall/designs/${id}/order`, admin, order)).status, 400, 'the price must be checked first');
  const quote = await api(`/api/fourthwall/designs/${id}/order-quote`, admin, order);
  assert.equal(quote.status, 200, JSON.stringify(quote.body));
  assert.equal(quote.body.valid, true);
  assert.equal(quote.body.units, 12);
  const total = quote.body.costs.totalUsd;
  assert.ok(total > 0);

  const wrongPrice = await api(`/api/fourthwall/designs/${id}/order`, admin, { ...order, confirmTotalUsd: total + 5 });
  assert.equal(wrongPrice.status, 409);
  assert.equal(wrongPrice.body.error, 'PRICE_CHANGED');

  assert.equal((await api(`/api/fourthwall/designs/${id}/order`, sponsor, { ...order, confirmTotalUsd: total })).status, 403);
  const placed = await api(`/api/fourthwall/designs/${id}/order`, admin, { ...order, confirmTotalUsd: total });
  assert.equal(placed.status, 200, JSON.stringify(placed.body));
  const d = placed.body.design;
  assert.ok(d.fourthwallOrderId && d.fourthwallOrderNumber);
  assert.equal(d.fourthwallOrderStatus, 'CONFIRMED');
  assert.equal(d.fourthwallOrderUnits, 12);
  assert.equal(d.fourthwallOrderCostUsd, total);

  const again = await api(`/api/fourthwall/designs/${id}/order`, admin, { ...order, confirmTotalUsd: total });
  assert.equal(again.status, 409);
  assert.equal(again.body.error, 'ALREADY_ORDERED');

  // Fourthwall reports the order in production (signed like the real webhook).
  const payload = JSON.stringify({ id: `evt_${stamp}`, type: 'ORDER_UPDATED', apiVersion: 'V1', data: { order: { id: d.fourthwallOrderId, friendlyId: d.fourthwallOrderNumber, status: 'IN_PRODUCTION', updatedAt: new Date(Date.now() + 1000).toISOString() }, update: { type: 'STATUS' } } });
  const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(payload).digest('base64');
  const hook = await fetch(`${BASE_URL}/api/fourthwall/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-fourthwall-hmac-sha256': signature }, body: payload });
  assert.equal(hook.status, 200);
  const after = await api(`/api/fourthwall/designs/${id}`, sponsor);
  assert.equal(after.body.design.status, 'PRINTING');
  assert.equal(after.body.design.fourthwallOrderStatus, 'IN_PRODUCTION');

  // Admins can also ask Fourthwall directly.
  const refreshed = await api(`/api/fourthwall/designs/${id}/refresh-status`, admin, {});
  assert.equal(refreshed.status, 200);
});

test('sponsors pay MutualPool\'s price, never Fourthwall\'s cost, and admins see the margin', async () => {
  // (The first test set up the hoodie on a demo product that costs $30.)
  const setup = await api('/api/admin/fourthwall/setup', admin);
  const hoodie = setup.body.gear.find((g: any) => g.type === 'HOODIE');
  assert.equal(hoodie.pricing.unitCostUsd, 30, 'cost comes from the Fourthwall product');
  assert.equal(hoodie.pricing.sponsorPriceUsd, 45, 'default: cost plus 50%');
  assert.equal(hoodie.pricing.priceIsDefault, true);

  const catalog = await api('/api/fourthwall/catalog', sponsor);
  assert.equal(catalog.body.prices.HOODIE, 45);
  assert.ok(catalog.body.catalog.every((c: any) => c.baseUnitCostUsd === undefined), 'no cost in the sponsor catalog');
  for (const [type, price] of Object.entries(catalog.body.prices)) assert.ok((price as number) > 0, type);

  const zones = { FRONT_CHEST: { zone: 'FRONT_CHEST', label: 'Front', sponsorMessage: 'PRICED', fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true } };
  // Whatever price the browser sends, the server's price is saved.
  const made = await api('/api/fourthwall/designs', sponsor, { sponsorBrand: 'PriceBrand', gearType: 'HOODIE', baseColor: 'BLACK', quantity: 10, unitCostUsd: 1, totalEstimatedCostUsd: 10, zones });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal(made.body.design.unitCostUsd, 45);
  assert.equal(made.body.design.totalEstimatedCostUsd, 450);
  assert.equal(made.body.design.fourthwallUnitCostUsd, undefined, 'sponsors never see our cost');
  const asAdmin = await api(`/api/fourthwall/designs/${made.body.design.id}`, admin);
  assert.equal(asAdmin.body.design.fourthwallUnitCostUsd, 30);

  // Admins set their own price; it can't be at or below cost.
  const tooLow = await api('/api/admin/fourthwall/setup/HOODIE', admin, { sponsorPriceUsd: 30 });
  assert.equal(tooLow.status, 400);
  assert.equal(tooLow.body.error, 'PRICE_BELOW_COST');
  assert.equal((await api('/api/admin/fourthwall/setup/HOODIE', admin, { sponsorPriceUsd: -4 })).body.error, 'INVALID_PRICE');
  assert.equal((await api('/api/admin/fourthwall/setup/HOODIE', sponsor, { sponsorPriceUsd: 99 })).status, 403);
  const set = await api('/api/admin/fourthwall/setup/HOODIE', admin, { sponsorPriceUsd: 52.5 });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.equal((await api('/api/fourthwall/catalog', sponsor)).body.prices.HOODIE, 52.5);
  const cost = await api('/api/admin/fourthwall/setup/HOODIE', admin, { unitCostUsd: 32 });
  assert.equal(cost.status, 200);
  const after = (await api('/api/admin/fourthwall/setup', admin)).body.gear.find((g: any) => g.type === 'HOODIE').pricing;
  assert.deepEqual([after.unitCostUsd, after.costIsEstimate, after.sponsorPriceUsd, after.priceIsDefault], [32, false, 52.5, false]);
  // Clearing the price goes back to cost plus 50%; clearing the cost goes back to the estimate.
  await api('/api/admin/fourthwall/setup/HOODIE', admin, { sponsorPriceUsd: null, unitCostUsd: null });
  assert.equal((await api('/api/fourthwall/catalog', sponsor)).body.prices.HOODIE, 51, 'estimated $34 plus 50%');
  await api('/api/admin/fourthwall/setup/HOODIE', admin, { unitCostUsd: 30 });
  assert.equal((await api('/api/fourthwall/catalog', sponsor)).body.prices.HOODIE, 45);

  // The order check compares Fourthwall's price with what the sponsor pays.
  const id = made.body.design.id;
  assert.equal((await api(`/api/fourthwall/designs/${id}/submit`, sponsor, {})).status, 200);
  assert.equal((await api(`/api/fourthwall/designs/${id}/approve`, admin, {})).status, 200);
  const quote = await api(`/api/fourthwall/designs/${id}/order-quote`, admin, { sizes: { M: 10 }, shipTo: SHIP_TO });
  assert.equal(quote.status, 200, JSON.stringify(quote.body));
  const sp = quote.body.sponsor;
  assert.equal(sp.sponsorUnitUsd, 45);
  assert.equal(sp.sponsorTotalUsd, 450);
  assert.equal(sp.marginUsd, Math.round((450 - quote.body.costs.totalUsd) * 100) / 100);
  assert.ok(sp.marginUsd > 0, 'the default price covers Fourthwall, fulfillment and shipping');
});

test('advertiser approval: other accounts stay unapproved, declines and revokes block submissions', async () => {
  const other = user(`usr_gear_other_${stamp}`);
  const zones = { FRONT_CHEST: { zone: 'FRONT_CHEST', label: 'Front', sponsorMessage: 'OTHER', fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true } };
  const made = await api('/api/fourthwall/designs', other, { sponsorBrand: 'OtherBrand', gearType: 'HOODIE', baseColor: 'BLACK', quantity: 5, zones });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const id = made.body.design.id;
  // The first test approved the sponsor's brand; that doesn't carry over to other accounts.
  assert.equal((await api('/api/advertiser/status', other)).body.status, 'NONE');
  assert.equal((await api(`/api/fourthwall/designs/${id}/submit`, other, {})).status, 403);

  const inq = await api('/api/campaigns/advertiser-inquiry', other, { brandName: 'OtherBrand', contactEmail: 'other@example.test' });
  const declined = await api(`/api/admin/advertiser-inquiries/${inq.body.inquiry.id}/review`, admin, { decision: 'DECLINE', note: 'Not a fit yet' });
  assert.equal(declined.status, 200);
  const status = (await api('/api/advertiser/status', other)).body;
  assert.equal(status.status, 'DECLINED');
  assert.equal(status.note, 'Not a fit yet');
  assert.equal((await api(`/api/fourthwall/designs/${id}/submit`, other, {})).status, 403);
  assert.equal((await api(`/api/admin/advertiser-inquiries/${inq.body.inquiry.id}/review`, admin, { decision: 'MAYBE' })).status, 400);

  // Approved, then revoked.
  await api(`/api/admin/advertiser-inquiries/${inq.body.inquiry.id}/review`, admin, { decision: 'APPROVE' });
  assert.equal((await api('/api/advertiser/status', other)).body.status, 'APPROVED');
  await api(`/api/admin/advertiser-inquiries/${inq.body.inquiry.id}/review`, admin, { decision: 'DECLINE' });
  assert.equal((await api(`/api/fourthwall/designs/${id}/submit`, other, {})).status, 403);

  // Signed out: no status, no submissions.
  assert.equal((await api('/api/advertiser/status', { 'content-type': 'application/json' })).body.status, 'NONE');
  // Admins are always allowed.
  assert.equal((await api('/api/advertiser/status', admin)).body.status, 'APPROVED');
  // The public catalog doesn't name the print provider.
  const catalog = await api('/api/fourthwall/catalog', other);
  assert.ok(!/fourthwall/i.test(JSON.stringify({ ...catalog.body, catalog: undefined })));
});

test('AI illustrations: two options for a big print area, usable only by their owner, printed with the words', async () => {
  const back = { zone: 'BACK_FULL', label: 'Back', sponsorMessage: 'ILLUSTRATED', subMessage: 'Fresh daily', fontSize: 'xl', textColor: '#ffffff', badgeStyle: 'NONE', active: true };
  const ask = (who: Record<string, string>, body: any) => api('/api/ai/gear-illustrations', who, { gearType: 'HOODIE', baseColor: 'BLACK', zone: back, idea: 'a steaming coffee cup', ...body });
  assert.equal((await ask({ 'content-type': 'application/json' }, {})).status, 401);
  const small = await ask(sponsor, { zone: { zone: 'LEFT_SLEEVE', sponsorMessage: 'X', active: true } });
  assert.equal(small.body.error, 'ZONE_TOO_SMALL');
  assert.equal((await ask(sponsor, { idea: ' ' })).body.error, 'IDEA_REQUIRED');

  const made = await ask(sponsor, {});
  assert.equal(made.status, 200, JSON.stringify(made.body));
  assert.equal(made.body.options.length, 2);
  for (const o of made.body.options) {
    assert.match(o.id, /^gill_/);
    assert.match(o.preview, /^data:image\/jpeg;base64,/);
  }
  assert.equal(typeof made.body.remainingToday, 'number');
  const id = made.body.options[0].id;

  // The live preview includes the picture; another account can't use it.
  const preview = (who: Record<string, string>, zone: any) => api('/api/gear/artwork-preview', who, { gearType: 'HOODIE', baseColor: 'BLACK', zone, transparent: true });
  const plain = (await preview(sponsor, back)).body.image;
  const pictured = (await preview(sponsor, { ...back, illustrationId: id })).body.image;
  assert.ok(pictured && plain && pictured !== plain && pictured.length > plain.length);
  const other = user(`usr_illus_other_${stamp}`);
  assert.equal((await preview(other, { ...back, illustrationId: id })).body.image, (await preview(other, back)).body.image, 'ignored for other accounts');

  // Saving keeps it for its owner only, and the saved design prints with it.
  const save = (who: Record<string, string>) => api('/api/fourthwall/designs', who, { sponsorBrand: 'IllusBrand', gearType: 'HOODIE', baseColor: 'BLACK', quantity: 5, zones: { BACK_FULL: { ...back, illustrationId: id } } });
  const mine = await save(sponsor);
  assert.equal(mine.status, 201, JSON.stringify(mine.body));
  assert.equal(mine.body.design.zones.BACK_FULL.illustrationId, id);
  assert.equal((await save(other)).body.design.zones.BACK_FULL.illustrationId, undefined);
  const printed = await fetch(`${BASE_URL}/api/fourthwall/designs/${mine.body.design.id}/zones/BACK_FULL/preview`, { headers: sponsor });
  assert.equal(printed.status, 200);
  assert.equal(printed.headers.get('content-type'), 'image/jpeg');

  // Accounts that aren't approved advertisers get a small daily allowance.
  for (let i = 0; i < 3; i++) assert.equal((await ask(other, {})).status, 200, `request ${i + 1}`);
  const capped = await ask(other, {});
  assert.equal(capped.status, 429);
  assert.equal(capped.body.error, 'ILLUSTRATION_LIMIT');
});

test('sponsors can only design gear and colors that can be made', async () => {
  // (The first test set up the hoodie.) An admin turns one color off.
  const off = await api('/api/admin/fourthwall/setup/HOODIE', admin, { colorMap: { SAFETY_ORANGE: '' } });
  assert.equal(off.status, 200, JSON.stringify(off.body));
  const catalog = await api('/api/fourthwall/catalog', sponsor);
  assert.ok(catalog.body.availability.HOODIE.includes('BLACK'));
  assert.equal(catalog.body.availability.COURIER_CAP, undefined);
  assert.ok(!catalog.body.availability.HOODIE.includes('SAFETY_ORANGE'));
  // Not set up yet: the checked list decides, never "show everything".
  assert.deepEqual(catalog.body.availability.FLEET_POLO, ['NAVY', 'BLACK', 'WHITE']);
  assert.deepEqual(catalog.body.catalog.map((c: any) => c.type).sort(), ['FLEET_POLO', 'HOODIE']);
  const jacket = await api('/api/fourthwall/designs', sponsor, { sponsorBrand: 'TestBrand', gearType: 'WINDBREAKER', baseColor: 'BLACK', quantity: 5, zones: {} });
  assert.equal(jacket.body.error, 'GEAR_NOT_AVAILABLE');
  const rows = (await api('/api/admin/fourthwall/setup', admin)).body.gear;
  assert.equal(rows.find((g: any) => g.type === 'HOODIE').notOffered, null);
  assert.match(rows.find((g: any) => g.type === 'WINDBREAKER').notOffered, /no product/);

  // A hoodie whose sleeve isn't printed can't carry the logos, so it is hidden.
  await api('/api/admin/fourthwall/setup/HOODIE', admin, { zoneRegions: { LEFT_SLEEVE: '' } });
  assert.equal((await api('/api/fourthwall/catalog', sponsor)).body.availability.HOODIE, undefined);
  await api('/api/admin/fourthwall/setup/HOODIE', admin, { zoneRegions: { LEFT_SLEEVE: 'left_sleeve' } });
  assert.ok((await api('/api/fourthwall/catalog', sponsor)).body.availability.HOODIE);

  const zones = { CROWN: { zone: 'CROWN', label: 'Crown', sponsorMessage: 'TB', fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true } };
  const cap = await api('/api/fourthwall/designs', sponsor, { sponsorBrand: 'TestBrand', gearType: 'COURIER_CAP', baseColor: 'BLACK', quantity: 5, zones });
  assert.equal(cap.status, 400);
  assert.equal(cap.body.error, 'GEAR_NOT_AVAILABLE');
  const orange = await api('/api/fourthwall/designs', sponsor, { sponsorBrand: 'TestBrand', gearType: 'HOODIE', baseColor: 'SAFETY_ORANGE', quantity: 5, zones: {} });
  assert.equal(orange.status, 400);
  assert.equal(orange.body.error, 'COLOR_NOT_AVAILABLE');
});

test('the AI designer returns three designs, previews them, and the chosen one is saved and printed', async () => {
  const zones = {
    FRONT_CHEST: { zone: 'FRONT_CHEST', label: 'Front', sponsorMessage: 'TestBrand', subMessage: 'Fast local delivery', fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true },
    BACK_FULL: { zone: 'BACK_FULL', label: 'Back', sponsorMessage: 'Courier Safety Network', subMessage: 'Ride smart. Get home safe.', fontSize: 'xl', textColor: '#ffffff', badgeStyle: 'NONE', active: true },
  };
  assert.equal((await api('/api/ai/gear-design', { 'content-type': 'application/json' }, { gearType: 'HOODIE', baseColor: 'BLACK', sponsorBrand: 'TestBrand', zones })).status, 401);
  const designed = await api('/api/ai/gear-design', sponsor, { gearType: 'HOODIE', baseColor: 'BLACK', sponsorBrand: 'TestBrand', notes: 'bold and friendly', zones });
  assert.equal(designed.status, 200, JSON.stringify(designed.body));
  assert.equal(designed.body.provider, 'presets');
  assert.equal(designed.body.variants.length, 3);
  const pick = designed.body.variants[1];
  assert.match(pick.previews.BACK_FULL, /^data:image\/jpeg;base64,/);

  const preview = await api('/api/gear/artwork-preview', sponsor, { gearType: 'HOODIE', baseColor: 'BLACK', transparent: true, zone: { ...zones.BACK_FULL, artDirection: pick.specs.BACK_FULL } });
  assert.equal(preview.status, 200);
  assert.match(preview.body.image, /^data:image\/png;base64,/);
  assert.ok(preview.body.metrics.headlineCapIn > 1);

  // Saved with the chosen design; a tampered spec is cleaned by the server.
  const saved = await api('/api/fourthwall/designs', sponsor, {
    sponsorBrand: 'TestBrand', gearType: 'HOODIE', baseColor: 'BLACK', quantity: 5,
    zones: {
      FRONT_CHEST: { ...zones.FRONT_CHEST, artDirection: { ...pick.specs.FRONT_CHEST, template: 'NOT_A_TEMPLATE', colors: { ink: '#121316', accent: '#121316', panel: '#121316' } } },
      BACK_FULL: { ...zones.BACK_FULL, artDirection: { ...pick.specs.BACK_FULL, lines: ['Totally', 'Different Words'] } },
    },
  });
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  const design = saved.body.design;
  assert.equal(design.zones.FRONT_CHEST.artDirection.template, 'BOLD_STACK');
  assert.notEqual(design.zones.FRONT_CHEST.artDirection.colors.ink, '#121316', 'unreadable ink on black is replaced');
  assert.equal(design.zones.BACK_FULL.artDirection.lines, undefined, 'changed wording is never stored');

  const img = await fetch(`${BASE_URL}/api/fourthwall/designs/${design.id}/zones/BACK_FULL/preview`, { headers: sponsor });
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  assert.equal((await fetch(`${BASE_URL}/api/fourthwall/designs/${design.id}/zones/BACK_FULL/preview`, { headers: user(`usr_gear_other_${stamp}`) })).status, 404);
});

test("the sleeve QR is MutualPool's: sponsors can't change it, admins can, and scans are counted per design", async () => {
  const sleeve = (url: string) => ({
    FRONT_CHEST: { zone: 'FRONT_CHEST', label: 'Front', sponsorMessage: 'SLEEVE TEST', fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true },
    LEFT_SLEEVE: { zone: 'LEFT_SLEEVE', label: 'Sleeve', sponsorMessage: 'ADVERTISE WITH US', fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true, qrCodeEnabled: true, qrCodeUrl: url },
  });
  const mine = await api('/api/fourthwall/designs', sponsor, { sponsorBrand: 'SleeveBrand', gearType: 'HOODIE', baseColor: 'BLACK', quantity: 5, zones: sleeve('https://my-own-site.example/') });
  assert.equal(mine.status, 201, JSON.stringify(mine.body));
  const url = new URL(mine.body.design.zones.LEFT_SLEEVE.qrCodeUrl);
  assert.notEqual(url.hostname, 'my-own-site.example', "a sponsor's own address is replaced");
  assert.equal(url.searchParams.get('ref'), 'sleeve_qr');
  assert.equal(url.searchParams.get('utm_content'), mine.body.design.id, 'tagged with the design');

  // The sleeve always says "Advertise with us" with the QR code on, whatever a sponsor sends.
  const rewritten = await api('/api/fourthwall/designs', sponsor, { sponsorBrand: 'SleeveBrand', gearType: 'HOODIE', baseColor: 'BLACK', quantity: 5, zones: {
    FRONT_CHEST: { zone: 'FRONT_CHEST', label: 'Front', sponsorMessage: 'SLEEVE TEST', fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true },
    LEFT_SLEEVE: { zone: 'LEFT_SLEEVE', label: 'Sleeve', sponsorMessage: 'BUY SLEEVEBRAND', subMessage: 'shop now', fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: false, qrCodeEnabled: false },
  } });
  assert.equal(rewritten.status, 201, JSON.stringify(rewritten.body));
  const s2 = rewritten.body.design.zones.LEFT_SLEEVE;
  assert.deepEqual([s2.sponsorMessage, s2.subMessage, s2.active, s2.qrCodeEnabled], ['ADVERTISE WITH US', 'SCAN SLEEVE TO VISIT SITE', true, true]);
  // Leaving the sleeve out entirely still prints it.
  const noSleeve = await api('/api/fourthwall/designs', sponsor, { sponsorBrand: 'SleeveBrand', gearType: 'HOODIE', baseColor: 'BLACK', quantity: 5, zones: {
    FRONT_CHEST: { zone: 'FRONT_CHEST', label: 'Front', sponsorMessage: 'SLEEVE TEST', fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true },
  } });
  assert.equal(noSleeve.body.design.zones.LEFT_SLEEVE?.sponsorMessage, 'ADVERTISE WITH US');
  assert.equal(noSleeve.body.design.zones.LEFT_SLEEVE?.qrCodeEnabled, true);
  const byAdmin = await api('/api/fourthwall/designs', admin, { sponsorBrand: 'SleeveBrand', gearType: 'HOODIE', baseColor: 'BLACK', quantity: 5, zones: sleeve('https://partners.example/sleeve') });
  assert.equal(byAdmin.body.design.zones.LEFT_SLEEVE.qrCodeUrl, 'https://partners.example/sleeve', 'admins can point it elsewhere');
  // ...but the words, logos and QR code are printed on an admin's design too.
  const adminOff = await api('/api/fourthwall/designs', admin, { sponsorBrand: 'SleeveBrand', gearType: 'FLEET_POLO', baseColor: 'WHITE', quantity: 5, zones: {
    FRONT_CHEST: { zone: 'FRONT_CHEST', label: 'Front', sponsorMessage: 'SLEEVE TEST', fontSize: 'md', textColor: '#000000', badgeStyle: 'NONE', active: true },
    LEFT_SLEEVE: { zone: 'LEFT_SLEEVE', label: 'Sleeve', sponsorMessage: 'OTHER WORDS', fontSize: 'md', textColor: '#000000', badgeStyle: 'NONE', active: false, qrCodeEnabled: false },
  } });
  assert.equal(adminOff.status, 201, JSON.stringify(adminOff.body));
  const s3 = adminOff.body.design.zones.LEFT_SLEEVE;
  assert.deepEqual([s3.sponsorMessage, s3.active, s3.qrCodeEnabled, s3.brandSleeve], ['ADVERTISE WITH US', true, true, true]);

  // Scans: once per visitor and design every 12 hours; admins see the totals.
  const scan = (designId: string) => api('/api/track/sleeve-scan', { 'content-type': 'application/json' }, { designId });
  assert.equal((await scan(mine.body.design.id)).body.counted, true);
  assert.equal((await scan(mine.body.design.id)).body.counted, false, 'not counted twice');
  assert.equal((await scan('not-a-design')).body.counted, true, 'untagged scans still count');
  assert.equal((await api('/api/admin/sleeve-scans', sponsor)).status, 403);
  const summary = (await api('/api/admin/sleeve-scans', admin)).body;
  assert.ok(summary.total >= 2 && summary.last7Days >= 2);
  assert.equal(summary.days.length, 30);
  assert.ok(summary.untagged >= 1);
  const row = summary.designs.find((d: any) => d.designId === mine.body.design.id);
  assert.equal(row?.scans, 1);
  assert.equal(row?.sponsorBrand, 'SleeveBrand');
});
