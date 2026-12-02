// Premium perks unlock for members in good standing in a pod (the rule itself is
// unit-tested in tests/premium.test.ts). Runs against the DEMO_MODE test server
// (see scripts/run-server-tests.ts).
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const stamp = Date.now().toString(36);
const member = { id: `usr_premium_${stamp}`, name: 'Premium Tester' };
const headers = {
  'content-type': 'application/json',
  'x-user-id': member.id,
  'x-user-name': member.name,
  'x-user-email': `${member.id}@example.test`,
  'x-user-kyc-status': 'VERIFIED',
  'x-user-account-age-days': '400',
  'x-user-completed-pods-count': '2',
};

async function api(path: string, init: RequestInit = {}) {
  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> || {}) } });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

test('premium perks stay locked without good standing in a pod; standard perks stay open', async () => {
  const list = await api('/api/perks');
  assert.equal(list.status, 200);
  const premium = list.body.find((p: any) => p.tier === 'PREMIUM');
  const standard = list.body.find((p: any) => p.tier !== 'PREMIUM');
  assert.ok(premium, 'seed data has at least one premium perk');
  assert.ok(standard, 'seed data has at least one standard perk');
  assert.equal(premium.locked, true);
  assert.equal(standard.locked, false);
  assert.equal(('redemptionData' in premium), false, 'codes are never listed');

  const me = await api('/api/users/current');
  assert.equal(me.status, 200);
  assert.deepEqual(
    { active: me.body.premium?.active, onTime: me.body.premium?.onTimeDeposits, required: me.body.premium?.required, reason: me.body.premium?.reason },
    { active: false, onTime: 0, required: 4, reason: 'NO_ACTIVE_POD' },
  );

  const denied = await api('/api/perks/redeem', { method: 'POST', body: JSON.stringify({ perkId: premium.id }) });
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error, 'PREMIUM_REQUIRED');

  const ok = await api('/api/perks/redeem', { method: 'POST', body: JSON.stringify({ perkId: standard.id }) });
  assert.equal(ok.status, 200, 'standard perks stay open to every member');

  // Earnings deposits no longer unlock premium perks.
  const deposit = await api('/api/platform/demo/earnings-deposit', { method: 'POST', body: JSON.stringify({ amount: 150, source: 'Demo Delivery Co' }) });
  assert.equal(deposit.status, 200);
  assert.equal(deposit.body.user.premium.active, false);
  assert.equal((await api('/api/perks')).body.find((p: any) => p.id === premium.id).locked, true);
});

test('the demo earnings-deposit endpoint validates its input', async () => {
  assert.equal((await api('/api/platform/demo/earnings-deposit', { method: 'POST', body: JSON.stringify({ amount: 0 }) })).status, 400);
  assert.equal((await api('/api/platform/demo/earnings-deposit', { method: 'POST', body: JSON.stringify({ amount: 50 }), headers: { 'x-user-id': '' } })).status, 401);
});
