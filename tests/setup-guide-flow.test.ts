// The dashboard Setup guide's "finished" record, end to end against a
// DEMO_MODE Direct Pay server (npm run test:directpay): once every step is done and the
// member's first pod exists, the guide is marked done for good.
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
let seq = 0;
function makeUser(prefix: string) {
  const nonce = `${Date.now()}_${++seq}_${Math.floor(Math.random() * 1e6)}`;
  return { id: `usr_guide_${prefix}_${nonce}`, name: `Guide ${prefix} ${seq}`, account: `acct_guide_${prefix}_${nonce}` };
}
type TestUser = ReturnType<typeof makeUser>;
function headers(u: TestUser) {
  return {
    'content-type': 'application/json',
    'x-user-id': u.id,
    'x-user-name': u.name,
    'x-user-email': `${u.id}@example.test`,
    'x-user-kyc-status': 'VERIFIED',
    'x-user-account-age-days': '400',
    'x-user-completed-pods-count': '2',
    'x-user-treasury-stripe-account-id': u.account,
  };
}
async function api(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, init);
  return { status: res.status, body: await res.json().catch(() => ({})) as any };
}

// The guide's payment steps: how you get paid, and a card for fees (DEMO_MODE simulates Stripe).
async function setUpPayments(u: TestUser) {
  const fee = await api('/api/direct-pay/fees/setup', { method: 'POST', headers: headers(u), body: JSON.stringify({ kind: 'CARD' }) });
  assert.equal(fee.status, 200, JSON.stringify(fee.body));
  const tag = 'G' + u.id.replace(/[^0-9]/g, '').slice(-12);
  const pay = await api('/api/direct-pay/methods', { method: 'PUT', headers: headers(u), body: JSON.stringify({ methods: [{ type: 'CASHAPP', handle: '$' + tag, accountName: u.name, confirmed: true }] }) });
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
}

test('the Setup guide is marked done only after the first pod is created, once', async () => {
  const ana = makeUser('ana');
  assert.equal((await api('/api/users/setup-guide/done', { method: 'POST', headers: { 'content-type': 'application/json' } })).status, 401);
  await setUpPayments(ana);

  const early = await api('/api/users/setup-guide/done', { method: 'POST', headers: headers(ana), body: '{}' });
  assert.equal(early.status, 409);
  assert.equal(early.body.error, 'NO_POD_YET');
  assert.equal((await api('/api/users/current', { headers: headers(ana) })).body.setupGuideDoneAt, undefined);

  const created = await api('/api/pods', { method: 'POST', headers: headers(ana), body: JSON.stringify({ name: `Guide pod ${Date.now()}`, sizeTier: 3, depositTier: 20, podType: 'TRUSTED_CIRCLE' }) });
  assert.equal(created.status, 200, JSON.stringify(created.body));

  const done = await api('/api/users/setup-guide/done', { method: 'POST', headers: headers(ana), body: '{}' });
  assert.equal(done.status, 200);
  assert.ok(done.body.setupGuideDoneAt);
  const again = await api('/api/users/setup-guide/done', { method: 'POST', headers: headers(ana), body: '{}' });
  assert.equal(again.body.setupGuideDoneAt, done.body.setupGuideDoneAt, 'recorded once');
  assert.equal((await api('/api/users/current', { headers: headers(ana) })).body.setupGuideDoneAt, done.body.setupGuideDoneAt);
});

test("joining someone else's pod doesn't finish the Setup guide", async () => {
  const host = makeUser('host');
  const guest = makeUser('guest');
  await setUpPayments(host);
  await setUpPayments(guest);
  const created = await api('/api/pods', { method: 'POST', headers: headers(host), body: JSON.stringify({ name: `Host pod ${Date.now()}`, sizeTier: 3, depositTier: 20, podType: 'TRUSTED_CIRCLE' }) });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const joined = await api(`/api/pods/${created.body.id}/join`, { method: 'POST', headers: headers(guest), body: JSON.stringify({ inviteCode: created.body.inviteCode }) });
  assert.equal(joined.status, 200, JSON.stringify(joined.body));
  const r = await api('/api/users/setup-guide/done', { method: 'POST', headers: headers(guest), body: '{}' });
  assert.equal(r.status, 409);
});
