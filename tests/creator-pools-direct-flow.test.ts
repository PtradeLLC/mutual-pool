// Creator Pools on Direct Pay, end to end (CREATOR_POOLS_SPEC.md): a DEMO_MODE
// server with DIRECT_PAY_ENABLED=true and CREATOR_POOLS_ENABLED=true (npm run
// test:creators-direct). Members pay each other; seats are free; the live pod
// rules apply. Off by default: see tests/direct-pay-flow.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const CRON_HEADERS = { 'content-type': 'application/json', 'x-cron-secret': process.env.CRON_SECRET || '' };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let seq = 0;
function makeUser(prefix: string, extra: Record<string, string> = {}) {
  const nonce = `${Date.now()}_${++seq}_${Math.floor(Math.random() * 1e6)}`;
  return { id: `usr_cd_${prefix}_${nonce}`, name: `${prefix} Example ${seq}`, tag: `Tag${prefix}${seq}`, extra };
}
type TestUser = ReturnType<typeof makeUser>;
const headers = (u: TestUser) => ({
  'content-type': 'application/json',
  'x-user-id': u.id,
  'x-user-name': u.name,
  'x-user-email': `${u.id}@example.test`,
  'x-user-kyc-status': 'VERIFIED',
  'x-user-account-age-days': '5',
  'x-user-completed-pods-count': '0',
  ...u.extra,
});
async function api(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, init);
  const text = await res.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* CSV */ }
  return { status: res.status, body };
}
const post = (u: TestUser, path: string, body: unknown = {}, method = 'POST') => api(path, { method, headers: headers(u), body: JSON.stringify(body) });
const get = (u: TestUser | null, path: string) => api(path, u ? { headers: headers(u) } : {});
const tick = async (now: Date) => {
  const r = await api('/api/platform/schedule/delinquency-tick', { method: 'POST', headers: CRON_HEADERS, body: JSON.stringify({ now: now.toISOString() }) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const addPayout = (u: TestUser) => post(u, '/api/direct-pay/methods', { methods: [{ type: 'CASHAPP', handle: `$${u.tag}`, accountName: u.name, confirmed: true }] }, 'PUT');
const addCard = (u: TestUser, paymentMethodId?: string) => post(u, '/api/direct-pay/fees/setup', { kind: 'CARD', ...(paymentMethodId ? { paymentMethodId } : {}) });
const ready = async (u: TestUser) => {
  assert.equal((await addPayout(u)).status, 200);
  assert.equal((await addCard(u)).status, 200);
};
const sign = (u: TestUser, extra: Record<string, unknown> = {}) => ({ agreementAccepted: true, signatureName: u.name, ...extra });
const join = (u: TestUser, extra: Record<string, unknown> = {}) => post(u, `/api/c/${handle}/join`, sign(u, extra));
const payments = async (u: TestUser, podId: string) => (await get(u, `/api/pods/${podId}/direct-pay`)).body;

const creator = makeUser('Rae');
const admin = makeUser('Admin', { 'x-user-role': 'Admin' });
const handle = `rae_${Date.now().toString(36)}`;
const followers: TestUser[] = [];
let poolId = '';
let pod1 = '';

test('a creator is approved with a payout account and the Direct Pay terms, then opens a pool', async () => {
  let me = await post(creator, '/api/creator/profile', { handle, displayName: 'Rae Saves' });
  assert.equal(me.status, 200, JSON.stringify(me.body));
  assert.equal(me.body.directPay, true);
  assert.equal(me.body.termsVersion, 'creator-terms-direct-2026-12');
  await post(creator, '/api/creator/connect/tiktok/demo', { handle: 'raesaves', followers: 2500 });
  me = await get(creator, '/api/creator/me');
  assert.equal(me.body.comingSoon, false);
  assert.equal(me.body.readiness.bank, true, 'demo members have a Stripe payout account');
  assert.equal(me.body.profile.status, 'PENDING', 'terms not accepted yet');
  me = await post(creator, '/api/creator/profile', { acceptTerms: true });
  assert.equal(me.body.profile.status, 'APPROVED');

  const opened = await post(creator, '/api/creator/pools', { name: 'Rae Savers', depositTier: 20 });
  assert.equal(opened.status, 200, JSON.stringify(opened.body));
  poolId = opened.body.openPoolId;

  const page = (await get(null, `/api/c/${handle}`)).body;
  assert.equal(page.comingSoon, false);
  assert.equal(page.pool.directPay, true);
  assert.equal(page.pool.potUsd, 380, '19 payments of $20: the recipient does not pay');
  assert.equal(page.pool.payoutUsd, 342);
  assert.equal(page.pool.creatorCommissionUsd, 11.4);
  assert.match(page.pool.agreementText, /48 hours/);
  assert.match(page.pool.agreementText, /not refundable/);
  assert.doesNotMatch(page.pool.agreementText, /MutualPool balance|buffer|24 hours/);
});

test('joining needs a way to get paid and a card or bank for fees, not a balance; a seat is free', async () => {
  const f = makeUser('Checks');
  assert.equal((await join(f)).body.error, 'PAYOUT_METHOD_REQUIRED');
  await addPayout(f);
  assert.equal((await join(f)).body.error, 'FEE_METHOD_REQUIRED');
  await addCard(f);
  assert.equal((await post(f, `/api/c/${handle}/join`, { signatureName: f.name })).body.error, 'AGREEMENT_REQUIRED');
  assert.equal((await join(f, { agreementVersion: 'creator-pool-agreement-2026-11' })).body.error, 'AGREEMENT_CHANGED');
  const before = (await get(f, '/api/users/current')).body.treasury?.balanceUsd || 0;
  const seated = await join(f, { agreementVersion: 'creator-pool-direct-2026-12' });
  assert.equal(seated.status, 200, JSON.stringify(seated.body));
  assert.equal(seated.body.kind, 'FORMING');
  pod1 = seated.body.pod.id;
  assert.equal((await get(f, '/api/users/current')).body.treasury?.balanceUsd || 0, before, 'nothing taken from their balance');
  assert.equal((await get(f, '/api/direct-pay/fees')).body.unbilledUsd, 0, 'no fee to join');
  const pod = (await get(f, `/api/pods/${pod1}`)).body;
  assert.equal(pod.paymentRail, 'DIRECT');
  assert.equal(pod.directPayFeeModel, 'SAFETY_NET');
  assert.equal((await join(f)).body.error, 'CREATOR_POD_LIMIT', 'one creator pod at first');

  // Leaving before it starts frees the seat, with nothing to refund.
  const left = await post(f, `/api/pods/${pod1}/leave`);
  assert.equal(left.status, 200, JSON.stringify(left.body));
  assert.equal(left.body.refunded, false);
  const again = await join(f);
  assert.equal(again.body.pod.id, pod1);
  followers.push(f);

  const signed = (await get(f, `/api/pods/${pod1}/creator-agreement`)).body;
  assert.equal(signed.version, 'creator-pool-direct-2026-12');
  assert.equal(signed.signature.matchesSignedText, true);
  assert.equal(signed.signature.mandateLast4, '4242');
});

test('the pod starts by itself at 20, releasing a member who can no longer be paid', async () => {
  while (followers.length < 19) {
    const f = makeUser('Fol');
    await ready(f);
    const r = await join(f);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.pod.id, pod1);
    followers.push(f);
  }
  // One member removes how they get paid while the pod is filling.
  const quitter = followers[5];
  assert.equal((await post(quitter, '/api/direct-pay/methods', { methods: [] }, 'PUT')).status, 200);
  const twentieth = makeUser('Fol');
  await ready(twentieth);
  const r20 = await join(twentieth);
  assert.equal(r20.body.pod.status, 'FORMING', 'the unready member was released, so there are 19');
  assert.equal(r20.body.pod.members, 19);
  followers.splice(5, 1);
  followers.push(twentieth);

  const last = makeUser('Fol');
  await ready(last);
  const full = await join(last);
  assert.equal(full.status, 200, JSON.stringify(full.body));
  assert.equal(full.body.pod.status, 'ACTIVE');
  assert.equal(full.body.pod.members, 20);
  followers.push(last);

  const view = await payments(last, pod1);
  assert.equal(view.week.cycleWeek, 1);
  assert.equal(view.week.expectedCount, 19);
  assert.equal(view.week.expectedUsd, 380);
  assert.equal(view.hostReward.hostUserId, creator.id);
});

test('the creator sees payment statuses in pods they host, never payout accounts; strangers see nothing', async () => {
  const seen = await get(creator, `/api/pods/${pod1}/direct-pay`);
  assert.equal(seen.status, 200);
  assert.equal(seen.body.week.payments.length, 19);
  assert.equal(seen.body.myPayments.length, 0);
  const text = JSON.stringify(seen.body);
  assert.doesNotMatch(text, /cash\.app|TagFol|"reference"|"payerNote"/);
  assert.equal((await get(makeUser('Stranger'), `/api/pods/${pod1}/direct-pay`)).status, 403);
  const detail = (await get(creator, `/api/creator/pods/${pod1}`)).body;
  assert.equal(detail.payments.expected, 19);
  assert.equal(detail.potUsd, 380);
  assert.equal((await post(creator, `/api/pods/${pod1}/lock`)).status, 400, 'creator pods start on their own');
});

let missedBy: TestUser;
let due1: Date;
test('a missed payment: the safety net pays, the member is removed, and their seat waits for the next follower', async () => {
  const view = await payments(followers[0], pod1);
  due1 = new Date(view.week.dueAt);
  const recipient = followers.find(f => f.id === view.week.recipient.userId)!;
  const members = (await get(recipient, `/api/pods/${pod1}`)).body.members as Array<{ userId: string; rotationIndex: number }>;
  const slot = (u: TestUser) => members.find(m => m.userId === u.id)!.rotationIndex;
  missedBy = followers.find(f => slot(f) === 10)!;
  await addCard(missedBy, 'pm_demo_decline_missed');
  for (const f of followers) {
    if (f === recipient || f === missedBy) continue;
    const mine = (await payments(f, pod1)).myPayments[0];
    assert.equal((await post(f, `/api/direct-pay/payments/${mine.id}/sent`, { method: 'CASHAPP' })).status, 200);
    assert.equal((await post(recipient, `/api/direct-pay/payments/${mine.id}/received`)).status, 200);
  }
  // The recipient pays the 10% platform fee: the creator earns 3% of those 18 payments.
  const fee = await post(recipient, '/api/direct-pay/fees/pay-now');
  assert.equal(fee.body.charge.amountUsd, 36);
  assert.equal((await get(creator, '/api/creator/me')).body.earningsUsd, 10.8);

  await tick(new Date(due1.getTime() + 60_000));
  const pool = (await get(creator, `/api/creator/pools/${poolId}`)).body;
  assert.equal(pool.pool.missedThisWeek, 1);
  assert.equal(pool.pool.onTimeRateThisWeek, 94.7);
  assert.equal(pool.pods[0].earningsUsd, 10.8);

  await tick(new Date(due1.getTime() + 49 * HOUR));
  await tick(new Date(due1.getTime() + 50 * HOUR));
  const after = (await get(recipient, `/api/pods/${pod1}`)).body;
  assert.equal(after.members.length, 19);
  assert.equal(after.podType, 'TRUSTED_CIRCLE', 'never listed publicly');
  assert.deepEqual(after.directPayVacancies.map((v: any) => v.status), ['FOLLOWER']);
  const net = await payments(recipient, pod1);
  assert.equal(net.safetyNet.covered[0].netUsd, 18);
  assert.equal(net.vacancies.seats[0].canDecide, false);
  assert.equal((await post(recipient, `/api/pods/${pod1}/direct-pay/vacancies/${net.vacancies.seats[0].id}`, { choice: 'PUBLIC' })).status, 403);
  assert.equal((await get(creator, `/api/creator/pools/${poolId}`)).body.pool.openSlots, 1);
  assert.equal((await join(missedBy)).status, 403, 'restricted until they repay');
});

test('the next follower sees the catch-up payment and payout week, then takes the open seat', async () => {
  const f = makeUser('Newcomer');
  await ready(f);
  const page = (await get(f, `/api/c/${handle}`)).body;
  const seat = page.viewer.openSeat;
  assert.ok(seat, JSON.stringify(page.viewer));
  assert.equal(seat.payoutWeek, 20);
  assert.equal(seat.catchUpUsd, 20 * seat.catchUps.length);
  assert.ok(seat.catchUps.length >= 1);
  assert.equal((await get(null, `/api/c/${handle}`)).body.viewer.openSeat, undefined, 'signed-in followers only');

  // Only through the creator's link, and only on the terms they were shown.
  assert.equal((await get(f, `/api/pods/${pod1}/direct-pay/seat`)).status, 404);
  assert.equal((await post(f, `/api/pods/${pod1}/direct-pay/seat`, sign(f))).body.error, 'CREATOR_POOL_POD');
  const stale = await join(f, { openSeat: { vacancyId: seat.vacancyId, payoutWeek: seat.payoutWeek, catchUps: 0 } });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error, 'SEAT_CHANGED');

  const taken = await join(f, { openSeat: { vacancyId: seat.vacancyId, payoutWeek: seat.payoutWeek, catchUps: seat.catchUps.length } });
  assert.equal(taken.status, 200, JSON.stringify(taken.body));
  assert.equal(taken.body.kind, 'HELD');
  assert.equal(taken.body.pod.id, pod1);
  assert.equal(taken.body.payoutWeek, 20);
  assert.equal((await payments(f, pod1)).myPayments.length, seat.catchUps.length);
  const pod = (await get(f, `/api/pods/${pod1}`)).body;
  assert.equal(pod.members.length, 20);
  assert.equal(pod.totalCycles, 20);

  const other = makeUser('Later');
  await ready(other);
  assert.equal((await get(other, `/api/c/${handle}`)).body.viewer.openSeat, undefined, 'the seat is filled');
});

test('closing enrollment starts a part-filled pod with 2 or more, and releases a lone member who owes nothing', async () => {
  const a = makeUser('Ada');
  const b = makeUser('Bo');
  await ready(a);
  await ready(b);
  const joined = await join(a);
  const pod2 = joined.body.pod.id;
  assert.notEqual(pod2, pod1);
  await join(b);
  const closed = await post(creator, `/api/creator/pools/${poolId}/close`);
  assert.equal(closed.status, 200, JSON.stringify(closed.body));
  const started = (await get(a, `/api/pods/${pod2}`)).body;
  assert.equal(started.status, 'ACTIVE');
  assert.equal((await payments(a, pod2)).week.expectedCount, 1);
  const page = (await get(null, `/api/c/${handle}`)).body;
  assert.equal(page.pool, null);
  assert.equal(page.comingSoon, false);
  const late = makeUser('Late');
  await ready(late);
  assert.equal((await join(late)).body.error, 'POOL_CLOSED');

  // The next pool: the creator saves too (needs the same things as a follower), then closes it alone with one member.
  const first = await post(creator, '/api/creator/pools', { name: 'Rae Two', depositTier: 20, creatorParticipates: true });
  assert.equal(first.body.error, 'PAYOUT_METHOD_REQUIRED');
  await ready(creator);
  const second = await post(creator, '/api/creator/pools', { name: 'Rae Two', depositTier: 20, creatorParticipates: true });
  assert.equal(second.status, 200, JSON.stringify(second.body));
  const two = second.body.openPoolId;
  const pod3 = (await get(creator, `/api/creator/pools/${two}`)).body.pods[0].id;
  await post(creator, `/api/creator/pools/${two}/close`);
  assert.equal((await get(admin, `/api/pods/${pod3}`)).status, 404, 'a pod that never started is gone');
  assert.equal((await get(creator, '/api/direct-pay/fees')).body.unbilledUsd, 0);
});

test('a creator who saves in the pod is paid last', async () => {
  const opened = await post(creator, '/api/creator/pools', { name: 'Rae Three', depositTier: 20, creatorParticipates: true });
  assert.equal(opened.status, 200, JSON.stringify(opened.body));
  const poolThree = opened.body.openPoolId;
  const f = makeUser('Kit');
  const g = makeUser('Lou');
  await ready(f);
  await ready(g);
  const pod = (await join(f)).body.pod.id;
  await join(g);
  await post(creator, `/api/creator/pools/${poolThree}/close`);
  const members = (await get(f, `/api/pods/${pod}`)).body.members as Array<{ userId: string; rotationIndex: number }>;
  assert.equal(members.length, 3);
  assert.equal(members.find(m => m.userId === creator.id)!.rotationIndex, 2);
});

test("the creator's 3% is paid the next month, once their W-9 is on file, and is in the tax export", async () => {
  const nextMonth = new Date(Date.now() + 35 * DAY);
  await tick(nextMonth);
  let me = (await get(creator, '/api/creator/me')).body;
  assert.equal(me.hostReward.paidUsd, 0);
  assert.ok(me.hostReward.waitingForAccountUsd >= 10.8, 'waiting for the W-9');
  const w9 = await post(creator, '/api/creator/tax-form', {
    legalName: 'Rae Saves', taxClassification: 'INDIVIDUAL', tinType: 'SSN', tin: '123-45-6789',
    address: { line1: '1 Main St', city: 'Austin', state: 'tx', postalCode: '78701' }, signatureName: 'Rae Saves', certify: true,
  });
  assert.equal(w9.status, 200, JSON.stringify(w9.body));
  await tick(new Date(nextMonth.getTime() + 60_000));
  me = (await get(creator, '/api/creator/me')).body;
  assert.ok(me.hostReward.paidUsd >= 10.8, JSON.stringify(me.hostReward));
  const year = new Date().getUTCFullYear();
  const csv = await get(admin, `/api/admin/creators/tax-export?year=${year}&all=1`);
  assert.equal(csv.status, 200);
  assert.match(String(csv.body), new RegExp(handle));
});

test('Lainie explains the open Creator Pools with the live rules', async () => {
  const r = await post(followers[0], '/api/ai/voice-guide', { query: 'How do creator pools work for my followers?' });
  assert.match(r.body.displayText, /pay each other directly/i);
  assert.doesNotMatch(r.body.displayText, /coming soon|balance|buffer/i);
});
