// Partner Pools end to end (PARTNER_POOLS_SPEC.md): a DEMO_MODE server with
// DIRECT_PAY_ENABLED=true and PARTNER_POOLS_ENABLED=true (npm run test:partners).
// Creator Pools stay off here, to show the two switches are separate.
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const CRON_HEADERS = { 'content-type': 'application/json', 'x-cron-secret': process.env.CRON_SECRET || '' };
const DAY = 86_400_000;
const VERSION = 'partner-pool-2026-12';
let seq = 0;
const stamp = Date.now();
function makeUser(prefix: string, extra: Record<string, string> = {}) {
  seq += 1;
  const id = `usr_pp_${prefix.toLowerCase()}_${stamp}_${seq}`;
  return { id, name: `${prefix} Example ${seq}`, tag: `Tag${prefix}${seq}`, email: `${id}@example.test`, extra };
}
type TestUser = ReturnType<typeof makeUser>;
const headers = (u: TestUser) => ({
  'content-type': 'application/json', 'x-user-id': u.id, 'x-user-name': u.name, 'x-user-email': u.email,
  'x-user-kyc-status': 'VERIFIED', 'x-user-account-age-days': '5', 'x-user-completed-pods-count': '0', ...u.extra,
});
async function api(path: string, init: RequestInit = {}) {
  const res = await fetch(`${BASE_URL}${path}`, init);
  return { status: res.status, body: await res.json().catch(() => null) as any };
}
const post = (u: TestUser, path: string, body: unknown = {}, method = 'POST') => api(path, { method, headers: headers(u), body: JSON.stringify(body) });
const get = (u: TestUser | null, path: string) => api(path, u ? { headers: headers(u) } : {});
const tick = async (now: Date) => {
  const r = await api('/api/platform/schedule/delinquency-tick', { method: 'POST', headers: CRON_HEADERS, body: JSON.stringify({ now: now.toISOString() }) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const ready = async (u: TestUser) => {
  assert.equal((await post(u, '/api/direct-pay/methods', { methods: [{ type: 'CASHAPP', handle: `$${u.tag}`, accountName: u.name, confirmed: true }] }, 'PUT')).status, 200);
  assert.equal((await post(u, '/api/direct-pay/fees/setup', { kind: 'CARD' })).status, 200);
};

const admin = makeUser('Admin', { 'x-user-role': 'Admin' });
type Partner = { id: string; handle: string; joinCode: string; link: string; pools: any[] };
async function approve(orgName: string, contact: TestUser, emailDomains = ''): Promise<Partner> {
  const sent = await api('/api/partners/inquiry', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orgName, orgType: 'other', contactName: contact.name, contactEmail: contact.email }) });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  const r = await post(admin, `/api/admin/partner-inquiries/${sent.body.inquiry.id}/approve`, { emailDomains });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.inquiry.status, 'WON');
  return r.body.partners[0];
}
async function openPool(p: Partner, body: Record<string, unknown>) {
  const r = await post(admin, `/api/admin/partners/${p.id}/pools`, body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.partners.find((x: Partner) => x.id === p.id).pools[0];
}
const view = async (u: TestUser | null, p: Partner, code = p.joinCode) => (await get(u, `/api/p/${p.handle}?code=${code}`)).body;
const join = (u: TestUser, p: Partner, poolId: string, extra: Record<string, unknown> = {}) =>
  post(u, `/api/p/${p.handle}/join`, { code: p.joinCode, poolId, agreementAccepted: true, agreementVersion: VERSION, signatureName: u.name, ...extra });
/** `n` people take a seat, eight at a time. */
async function fill(p: Partner, poolId: string, n: number): Promise<TestUser[]> {
  const people = Array.from({ length: n }, () => makeUser('Wkr'));
  for (let i = 0; i < n; i += 8) {
    await Promise.all(people.slice(i, i + 8).map(async u => {
      await ready(u);
      const r = await join(u, p, poolId);
      assert.equal(r.status, 200, JSON.stringify(r.body));
    }));
  }
  return people;
}
async function podsOf(poolId: string) {
  return ((await get(admin, '/api/pods')).body as any[]).filter(p => p.creatorPoolId === poolId).sort((a, b) => a.poolSequence - b.poolSequence);
}

const contact = makeUser('Contact');
let harbor: Partner;
let pool: any;
const workers: TestUser[] = [];

test('only an admin can approve a partner and open its pool', async () => {
  const outsider = makeUser('Outsider');
  assert.equal((await get(outsider, '/api/admin/partners')).status, 403);
  harbor = await approve('Harbor Hotels', contact, 'harborhotels.example');
  assert.equal(harbor.handle, 'harbor_hotels');
  assert.equal((await post(outsider, `/api/admin/partners/${harbor.id}/pools`, { depositTier: 20 })).status, 403);
  assert.equal((await post(contact, `/api/admin/partners/${harbor.id}/pools`, { depositTier: 20 })).status, 403, 'nor the partner');
  for (const bad of [{ podSize: 51 }, { podSize: 4 }, { memberCap: 101 }, { signUpDays: 0 }, { depositTier: 25 }]) {
    assert.equal((await post(admin, `/api/admin/partners/${harbor.id}/pools`, { depositTier: 20, ...bad })).status, 400, JSON.stringify(bad));
  }
  pool = await openPool(harbor, { depositTier: 20, podSize: 20, signUpDays: 14 });
  assert.equal(pool.memberCap, 100);
  assert.equal((await post(admin, `/api/admin/partners/${harbor.id}/pools`, { depositTier: 20 })).body.error, 'POOL_ALREADY_OPEN');
});

test('the pool is shown only to people with the code or a verified work email', async () => {
  const none = await view(null, harbor, '');
  assert.equal(none.access, false);
  assert.equal(none.pool, null);
  assert.equal((await view(null, harbor, 'WRONGCODE2')).codeRejected, true);
  const page = await view(null, harbor);
  assert.equal(page.pool.payoutUsd, 380);
  assert.equal(page.pool.payoutAfterFeeUsd, 342);
  assert.equal(page.host, null, 'the code does not show the totals');

  const worker = makeUser('Email');
  worker.email = `w${stamp}@harborhotels.example`;
  assert.equal((await view(worker, harbor, '')).access, true);
  await ready(worker);
  const seat = await join(worker, harbor, pool.id, { code: '' });
  assert.equal(seat.status, 200, JSON.stringify(seat.body));
  workers.push(worker);
});

test('joining checks the code, payment details, signature and terms; the contact cannot take a seat', async () => {
  const u = makeUser('Checks');
  assert.equal((await join(u, harbor, pool.id, { code: 'WRONGCODE2' })).body.error, 'CODE_REQUIRED');
  assert.equal((await join(u, harbor, pool.id)).body.error, 'PAYOUT_METHOD_REQUIRED');
  await ready(u);
  assert.equal((await join(u, harbor, pool.id, { agreementAccepted: false })).body.error, 'AGREEMENT_REQUIRED');
  assert.equal((await join(u, harbor, 'another_pool')).body.error, 'AGREEMENT_CHANGED');
  const ok = await join(u, harbor, pool.id);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.payoutWeek, null);
  assert.equal((await join(u, harbor, pool.id)).body.error, 'ALREADY_IN');
  workers.push(u);
  await ready(contact);
  assert.equal((await join(contact, harbor, pool.id)).body.error, 'PARTNER_CONTACT');
  const signed = (await get(u, `/api/pods/${ok.body.pod.id}/creator-agreement`)).body;
  assert.equal(signed.version, VERSION);
  assert.equal(signed.signature.matchesSignedText, true);
});

test('45 people fill pods one after another, then start together as 15, 15 and 15', async () => {
  workers.push(...await fill(harbor, pool.id, 43));
  const filling = await podsOf(pool.id);
  assert.deepEqual(filling.map(p => p.members.length), [20, 20, 5]);
  assert.ok(filling.every(p => p.status === 'FORMING'), 'a full pod waits for the others');
  await tick(new Date(stamp + 13 * DAY));
  assert.ok((await podsOf(pool.id)).every(p => p.status === 'FORMING'), 'still inside the sign-up period');
  await tick(new Date(Date.now() + 14 * DAY + 60_000));
  const running = await podsOf(pool.id);
  assert.deepEqual(running.map(p => p.members.length), [15, 15, 15]);
  assert.ok(running.every(p => p.status === 'ACTIVE' && p.totalCycles === 15 && p.sizeTier === 15));
  const everyone = running.flatMap(p => p.members.map((m: any) => m.userId));
  assert.deepEqual([...everyone].sort(), workers.map(w => w.id).sort(), 'nobody lost or doubled');
  for (const p of running) {
    assert.deepEqual(p.members.map((m: any) => m.rotationIndex).sort((a: number, b: number) => a - b), Array.from({ length: 15 }, (_, i) => i));
    assert.ok(p.members.every((m: any) => m.podId === p.id));
  }
  const mine = running.find(p => p.members.some((m: any) => m.userId === workers[0].id));
  const pay = (await get(workers[0], `/api/pods/${mine.id}/direct-pay`)).body;
  assert.equal(pay.week.expectedCount, 14);
  assert.equal(pay.hostReward ?? null, null, 'nobody earns the 3%');
  assert.equal((await join(makeUser('Late'), harbor, pool.id)).body.error, 'POOL_CLOSED');
});

test('the partner sees totals only, never a member or a payment', async () => {
  const page = await view(contact, harbor, '');
  assert.deepEqual(page.host.pools.map((p: any) => [p.joined, p.podsRunning]), [[45, 3]]);
  const text = JSON.stringify(page);
  for (const w of workers) assert.ok(!text.includes(w.id) && !text.includes(w.name));
  assert.doesNotMatch(text, /missed|"late|behind"|podIds/);
  const [pod] = await podsOf(pool.id);
  for (const u of [contact, makeUser('Stranger')]) {
    assert.equal((await get(u, `/api/pods/${pod.id}`)).status, 404);
    assert.equal((await get(u, `/api/pods/${pod.id}/direct-pay`)).status, 403);
    assert.equal((await get(u, `/api/pods/${pod.id}/creator-agreement`)).status, 403);
    assert.ok(!((await get(u, '/api/pods')).body as any[]).some(p => p.partnerPool));
    assert.notEqual((await get(u, `/api/creator/pods/${pod.id}`)).status, 200);
  }
});

test('a pod of 50 starts when the member limit is reached, and runs a 50-week rotation', async () => {
  const partner = await approve('Metro Fleet', makeUser('Boss'));
  const big = await openPool(partner, { depositTier: 20, podSize: 50, memberCap: 50 });
  assert.equal((await view(null, partner)).pool.payoutUsd, 980);
  const people = await fill(partner, big.id, 50);
  const pods = await podsOf(big.id);
  assert.deepEqual(pods.map(p => [p.status, p.members.length, p.totalCycles]), [['ACTIVE', 50, 50]]);
  const pay = (await get(people[0], `/api/pods/${pods[0].id}/direct-pay`)).body;
  assert.equal(pay.week.expectedCount, 49);
  assert.equal(pay.week.expectedUsd, 980);
});

test("new members keep the live $1,000 pot limit, and can't be in two group pods at once", async () => {
  const partner = await approve('Big Pots', makeUser('Boss'));
  const big = await openPool(partner, { depositTier: 30, podSize: 50 });
  const u = makeUser('New');
  await ready(u);
  assert.match((await view(u, partner)).viewer.potLimitMessage, /\$1,500/);
  assert.equal((await join(u, partner, big.id)).body.error, 'POT_CAP');
  const other = await approve('Second Group', makeUser('Boss'));
  const small = await openPool(other, { depositTier: 10 });
  assert.equal((await join(workers[0], other, small.id)).body.error, 'POD_LIMIT');
});

test('leaving is free, unready people are released, and an admin can start early', async () => {
  const partner = await approve('Grace Church', makeUser('Boss'));
  const p = await openPool(partner, { depositTier: 10, podSize: 5 });
  const people = await fill(partner, p.id, 8);
  const first = (await podsOf(p.id)).find(x => x.members.some((m: any) => m.userId === people[0].id));
  const left = await post(people[0], `/api/pods/${first.id}/leave`);
  assert.equal(left.status, 200, JSON.stringify(left.body));
  assert.equal(left.body.refunded, false);
  await post(people[1], '/api/direct-pay/methods', { methods: [] }, 'PUT');
  const started = await post(admin, `/api/admin/partner-pools/${p.id}/start`);
  assert.equal(started.status, 200, JSON.stringify(started.body));
  assert.deepEqual((await podsOf(p.id)).map(x => [x.status, x.members.length]), [['ACTIVE', 3], ['ACTIVE', 3]]);
  assert.equal((await post(admin, `/api/admin/partner-pools/${p.id}/start`)).body.error, 'POOL_CLOSED');
});

test('suspending a partner closes its page and releases people still waiting', async () => {
  const partner = await approve('Paused Co', makeUser('Boss'));
  const p = await openPool(partner, { depositTier: 10 });
  const [u] = await fill(partner, p.id, 3);
  const oldCode = partner.joinCode;
  const changed = await post(admin, `/api/admin/partners/${partner.id}`, { newCode: true });
  assert.notEqual(changed.body.partners.find((x: Partner) => x.id === partner.id).joinCode, oldCode);
  assert.equal((await view(null, partner, oldCode)).access, false, 'the old link stops working');
  assert.equal((await post(admin, `/api/admin/partners/${partner.id}`, { status: 'SUSPENDED' })).status, 200);
  assert.equal((await get(null, `/api/p/${partner.handle}`)).status, 410);
  assert.equal((await podsOf(p.id)).length, 0);
  assert.match(JSON.stringify((await get(u, '/api/notifications')).body), /You owe nothing/);
});

test('Creator Pools stay off when only Partner Pools are on', async () => {
  const c = makeUser('Creator');
  await post(c, '/api/creator/profile', { handle: `c_${stamp.toString(36)}`, displayName: 'Cee' });
  assert.equal((await get(c, '/api/creator/me')).body.comingSoon, true);
});

test('Lainie answers partner questions and opens the Partners page', async () => {
  const ask = (query: string, language = 'en') => api('/api/ai/voice-guide', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, currentContext: { language } }) });
  const en = await ask('Can my employer see if I am behind?');
  assert.equal(en.status, 200, JSON.stringify(en.body));
  assert.match(en.body.displayText, /only how many people joined/);
  assert.equal(en.body.navigationAction?.target, 'PARTNERS');
  assert.match((await ask('¿Puede mi iglesia ofrecer pods?', 'es')).body.displayText, /Partner Pools/);
  assert.doesNotMatch((await ask('How does the 3% host reward work?')).body.displayText || '', /Partner Pools/);
});

test('a church can send a pilot request', async () => {
  const r = await api('/api/partners/inquiry', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orgName: 'Grace Example Church', orgType: 'church', contactName: 'Lee Example', contactEmail: 'lee@example.test', interests: ['pods'] }) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const list = await get(admin, '/api/admin/partner-inquiries');
  assert.equal(list.body.inquiries.find((i: any) => i.id === r.body.inquiry.id)?.orgType, 'church');
});
