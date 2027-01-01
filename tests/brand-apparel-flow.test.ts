// A brand designs its hoodie, sends it with a campaign inquiry, and approval
// puts that hoodie in the gear queue, ready to be made.
import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import jsQR from 'jsqr';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const stamp = Date.now().toString(36);
const user = (id: string, extra: Record<string, string> = {}) => ({ 'content-type': 'application/json', 'x-user-id': id, 'x-user-email': `${id}@example.test`, 'x-user-name': 'Brand Tester', ...extra });
const visitor = { 'content-type': 'application/json' };
const brand = user(`usr_brand_${stamp}`);
const admin = user(`usr_brand_admin_${stamp}`, { 'x-user-role': 'Admin' });

async function api(path: string, headers: Record<string, string>, body?: unknown) {
  const res = await fetch(`${BASE_URL}${path}`, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => ({})) as any };
}
const pngLogo = async () => `data:image/png;base64,${(await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><circle cx="600" cy="450" r="440" fill="#f472b6"/></svg>')).png().toBuffer()).toString('base64')}`;
const kit = (extra = {}) => ({ brandName: 'Sunrise Donuts', messageTop: 'Today we deliver', messageMain: 'Tomorrow we win', websiteUrl: 'sunrise-donuts.example', phone: '(555) 010-0199', location: '12 Main Street, New York', brandColor: '#F472B6', ...extra });

test('a visitor can upload a logo and preview the hoodie without signing in', async () => {
  const bad = await api('/api/gear/brand-logo', visitor, { logo: `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}` });
  assert.equal(bad.status, 400);
  const up = await api('/api/gear/brand-logo', visitor, { logo: await pngLogo() });
  assert.equal(up.status, 201, JSON.stringify(up.body));
  assert.match(up.body.logoId, /^blogo_[a-f0-9]{32}$/);
  assert.equal((await api('/api/gear/brand-preview', visitor, { brandKit: {} })).status, 400);
  const withLogo = await api('/api/gear/brand-preview', visitor, { brandKit: kit({ logoId: up.body.logoId }) });
  assert.equal(withLogo.status, 200);
  assert.equal(withLogo.body.logoMissing, false);
  const without = await api('/api/gear/brand-preview', visitor, { brandKit: kit() });
  assert.notEqual(withLogo.body.front, without.body.front, 'the logo is drawn on the front');
  const { data, info } = await sharp(Buffer.from(withLogo.body.back.split(',')[1], 'base64')).flatten({ background: '#121316' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data, 'https://sunrise-donuts.example');
});

test('an inquiry carries the design; approving it queues the hoodie, revoking withdraws it', async () => {
  const send = (brandKit: unknown) => api('/api/campaigns/advertiser-inquiry', brand, { brandName: 'Sunrise Donuts', contactName: 'Brand Tester', contactEmail: `${brand['x-user-id']}@example.test`, fleetSizeTarget: 25, campaignDurationWeeks: 0.5, brandKit });
  assert.equal((await send(kit({ logoId: `blogo_${'0'.repeat(32)}` }))).body.error, 'LOGO_EXPIRED');
  assert.equal((await send(kit({ websiteUrl: 'not a site' }))).body.error, 'INVALID_WEBSITE');
  assert.equal((await send(kit({ phone: 'abc' }))).body.error, 'INVALID_PHONE');
  const { logoId } = (await api('/api/gear/brand-logo', visitor, { logo: await pngLogo() })).body;
  const sent = await send(kit({ logoId }));
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  const id = sent.body.inquiry.id;

  assert.equal((await api(`/api/admin/advertiser-inquiries/${id}/artwork`, brand)).status, 403);
  const art = await api(`/api/admin/advertiser-inquiries/${id}/artwork`, admin);
  assert.ok(art.body.front && art.body.back && art.body.logo.startsWith('data:image/webp'));
  const listed = (await api('/api/campaigns/advertiser-inquiries', admin)).body.inquiries.find((i: any) => i.id === id);
  assert.equal(listed.brandKit.websiteUrl, 'https://sunrise-donuts.example');
  assert.ok(listed.campaignDurationWeeks >= 1, 'never shorter than a week');

  const review = (decision: string) => api(`/api/admin/advertiser-inquiries/${id}/review`, admin, { decision });
  const approved = await review('APPROVE');
  const designId = approved.body.inquiry.gearDesignId;
  assert.ok(designId);
  const mine = async () => (await api('/api/fourthwall/designs', brand)).body.designs.find((d: any) => d.id === designId);
  const d = await mine();
  assert.deepEqual([d.status, d.gearType, d.baseColor, d.quantity, d.ownerUserId], ['PENDING_APPROVAL', 'HOODIE', 'BLACK', 25, brand['x-user-id']]);
  assert.equal(d.zones.FRONT_CHEST.brandKit.logoId, logoId);
  assert.equal(d.zones.BACK_FULL.qrCodeUrl, 'https://sunrise-donuts.example');
  assert.equal(d.zones.LEFT_SLEEVE.brandSleeve, true);
  assert.equal(new URL(d.zones.LEFT_SLEEVE.qrCodeUrl).searchParams.get('ref'), 'sleeve_qr', "the sleeve is MutualPool's, not the brand's site");

  assert.equal((await review('APPROVE')).body.inquiry.gearDesignId, designId, 'approving twice makes one design');
  await review('DECLINE');
  assert.equal((await mine()).status, 'REJECTED');
  await review('APPROVE');
  assert.equal((await mine()).status, 'PENDING_APPROVAL');

  // It can be made: the print files are drawn and the product created.
  const template = (await api('/api/admin/fourthwall/templates?q=hoodie', admin)).body.results[0];
  await api('/api/admin/fourthwall/setup/HOODIE', admin, { templateId: template.productId });
  const made = await api(`/api/fourthwall/designs/${designId}/approve`, admin, {});
  assert.equal(made.status, 200, JSON.stringify(made.body));
  assert.equal(made.body.design.status, 'APPROVED');
});

test("a saved design can't smuggle in a brand kit that doesn't match its words, or a sleeve look elsewhere", async () => {
  const z = (extra: object) => ({ fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true, ...extra });
  const made = await api('/api/fourthwall/designs', brand, { sponsorBrand: 'Sunrise', gearType: 'HOODIE', baseColor: 'BLACK', quantity: 5, zones: {
    FRONT_CHEST: z({ zone: 'FRONT_CHEST', sponsorMessage: 'NEW WORDS', brandKit: kit(), brandSleeve: true }),
    BACK_FULL: z({ zone: 'BACK_FULL', sponsorMessage: 'Today we deliver Tomorrow we win', brandKit: kit({ websiteUrl: 'javascript:alert(1)' }), qrCodeEnabled: true, qrCodeUrl: 'https://elsewhere.example' }),
  } });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const { FRONT_CHEST: f, BACK_FULL: b } = made.body.design.zones;
  assert.deepEqual([f.brandKit, f.brandSleeve], [undefined, undefined]);
  assert.equal(b.brandKit.websiteUrl, '');
  assert.equal(b.qrCodeEnabled, false);
});
