// Server-owned campaign shifts with randomized AI spot checks. Runs against the
// DEMO_MODE test server, where `sampleTag` stands in for the vision model.
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
let seq = 0;
function makeUser(prefix: string) {
  const id = `usr_shift_${prefix}_${Date.now()}_${++seq}`;
  return {
    id,
    headers: {
      'content-type': 'application/json',
      'x-user-id': id,
      'x-user-email': `${id}@example.test`,
      'x-user-name': `Shift ${prefix}`,
      'x-user-kyc-status': 'VERIFIED',
    },
  };
}
type TestUser = ReturnType<typeof makeUser>;

const CAMPAIGN_INPUT = { title: 'Test Brand Fleet', brandName: 'TestBrand', gearRequired: ['Branded Hoodie', 'Hi-Vis Vest'], dailyPayout: 65, targetMetro: 'Austin' };
// Campaigns live in a server-side catalog; an admin creates this one once.
const CAMPAIGN: { id: string } = { id: '' };
const admin = makeUser('admin');
admin.headers = { ...admin.headers, 'x-user-role': 'Admin' };

async function api(path: string, u: TestUser, init: { method?: string; body?: unknown } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, { method: init.method || 'GET', headers: u.headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function ensureCampaign() {
  if (CAMPAIGN.id) return;
  const r = await api('/api/campaigns', admin, { method: 'POST', body: CAMPAIGN_INPUT });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.campaign.status, 'recruiting', 'admin-created campaigns are live immediately');
  CAMPAIGN.id = r.body.campaign.id;
}

async function startShift(u: TestUser, campaignId?: string) {
  await ensureCampaign();
  const r = await api('/api/campaigns/shifts/start', u, { method: 'POST', body: { campaignId: campaignId || CAMPAIGN.id, platform: 'DoorDash', neighborhood: 'Downtown', sampleTag: 'MATCH_ACTIVE_CAMPAIGN' } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.shift;
}

async function balance(u: TestUser) {
  return (await api('/api/users/current', u)).body.treasury.balanceUsd as number;
}

test('a shift starts with a verified selfie and a secret randomized schedule', async () => {
  const u = makeUser('start');
  const shift = await startShift(u);
  assert.equal(shift.status, 'ACTIVE');
  assert.equal(shift.activePrompt, null, 'no check is due the moment the shift starts');
  assert.ok(shift.checksRemaining >= 2, `expected 2+ scheduled checks, got ${shift.checksRemaining}`);
  assert.ok(!JSON.stringify(shift).includes('dueAt'), 'future check times must not be exposed to the client');

  const again = await api('/api/campaigns/shifts/start', u, { method: 'POST', body: { campaignId: CAMPAIGN.id, sampleTag: 'MATCH_ACTIVE_CAMPAIGN' } });
  assert.equal(again.status, 409, 'only one active shift per courier');

  const active = await api('/api/campaigns/shifts/active', u);
  assert.equal(active.body.shift.id, shift.id);
});

test('a shift cannot start when the start selfie fails the AI check', async () => {
  const u = makeUser('nogear');
  await ensureCampaign();
  const r = await api('/api/campaigns/shifts/start', u, { method: 'POST', body: { campaignId: CAMPAIGN.id, sampleTag: 'UNBRANDED' } });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, 'GEAR_NOT_VERIFIED');
});

test('spot checks surface only when due, are AI-verified, and decide the payout', async () => {
  const u = makeUser('checks');
  const shift = await startShift(u);

  // Nothing to answer yet.
  const early = await api(`/api/campaigns/shifts/${shift.id}/spot-check`, u, { method: 'POST', body: { sampleTag: 'MATCH_ACTIVE_CAMPAIGN' } });
  assert.equal(early.status, 409);
  assert.equal(early.body.error, 'NO_PROMPT');

  // Make the next scheduled check due now (demo/admin only) and answer it with matching gear.
  const forced = await api(`/api/campaigns/shifts/${shift.id}/force-prompt`, u, { method: 'POST' });
  assert.equal(forced.status, 200);
  assert.equal(forced.body.shift.activePrompt?.status, 'PENDING');
  assert.equal(forced.body.shift.activePrompt.responseWindowSeconds, 300);

  const ok = await api(`/api/campaigns/shifts/${shift.id}/spot-check`, u, { method: 'POST', body: { sampleTag: 'MATCH_ACTIVE_CAMPAIGN' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.check.status, 'VERIFIED');
  assert.equal(ok.body.shift.activePrompt, null);
  assert.equal(ok.body.shift.spotChecks.length, 1);

  // Another check, answered with the wrong campaign's gear.
  await api(`/api/campaigns/shifts/${shift.id}/force-prompt`, u, { method: 'POST' });
  const bad = await api(`/api/campaigns/shifts/${shift.id}/spot-check`, u, { method: 'POST', body: { sampleTag: 'MISMATCH_EXPIRED_CAMPAIGN' } });
  assert.equal(bad.status, 200);
  assert.equal(bad.body.check.status, 'REJECTED');

  // Nobody else can answer this courier's checks.
  const stranger = makeUser('stranger');
  const forbidden = await api(`/api/campaigns/shifts/${shift.id}/spot-check`, stranger, { method: 'POST', body: { sampleTag: 'MATCH_ACTIVE_CAMPAIGN' } });
  assert.equal(forbidden.status, 404);

  // Final check passes, but a rejected spot check withholds the payout.
  const before = await balance(u);
  const done = await api(`/api/campaigns/shifts/${shift.id}/complete`, u, { method: 'POST', body: { checkedGear: { 'Branded Hoodie': true, 'Hi-Vis Vest': true }, sampleTag: 'MATCH_ACTIVE_CAMPAIGN' } });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.body.shift.payoutStatus, 'WITHHELD');
  assert.equal(done.body.shift.complianceScore, 50);
  assert.equal(done.body.shift.spotChecksCount, 2);
  assert.equal(done.body.shift.spotChecksVerified, 1);
  assert.equal(done.body.shift.courierPayoutEarned, 0);
  assert.equal(await balance(u), before, 'no payout for a withheld shift');
  assert.equal((await api('/api/campaigns/shifts/active', u)).body.shift, null);
});

async function completeCleanShift(u: TestUser, campaignId?: string) {
  const shift = await startShift(u, campaignId);
  for (let i = 0; i < 2; i++) {
    await api(`/api/campaigns/shifts/${shift.id}/force-prompt`, u, { method: 'POST' });
    const r = await api(`/api/campaigns/shifts/${shift.id}/spot-check`, u, { method: 'POST', body: { sampleTag: 'MATCH_ACTIVE_CAMPAIGN' } });
    assert.equal(r.body.check.status, 'VERIFIED');
  }
  return api(`/api/campaigns/shifts/${shift.id}/complete`, u, { method: 'POST', body: { checkedGear: { 'Branded Hoodie': true, 'Hi-Vis Vest': true }, sampleTag: 'MATCH_ACTIVE_CAMPAIGN' } });
}

test('a fully compliant shift is paid by Stripe transfer to the courier, not to their balance', async () => {
  const u = makeUser('clean');
  const before = await balance(u);
  const done = await completeCleanShift(u);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.body.shift.payoutStatus, 'PAID');
  assert.match(done.body.shift.payoutTransferId, /^tr_demo_shiftpay_/, 'demo stands in for the Stripe transfer');
  assert.equal(done.body.shift.complianceScore, 100);
  assert.equal(done.body.shift.courierPayoutEarned, 65);
  assert.equal(await balance(u), before, 'shift pay goes to the bank, not the MutualPool balance');
  const notes = await api('/api/notifications', u);
  assert.ok(JSON.stringify(notes.body).includes('Shift pay sent'), 'the courier is told the pay is on its way');

  // One paid shift per campaign per day.
  const again = await api('/api/campaigns/shifts/start', u, { method: 'POST', body: { campaignId: CAMPAIGN.id, sampleTag: 'MATCH_ACTIVE_CAMPAIGN' } });
  assert.equal(again.status, 409);
  assert.equal(again.body.error, 'SHIFT_ALREADY_PAID_TODAY');
});

test('admins record campaign funding; shifts stop when the funded budget is used up', async () => {
  // Its own campaign, so the budget doesn't affect other tests.
  const created = await api('/api/campaigns', admin, { method: 'POST', body: { ...CAMPAIGN_INPUT, title: 'Budget Test Fleet' } });
  const campaignId = created.body.campaign.id as string;
  const start = (u: TestUser) => api('/api/campaigns/shifts/start', u, { method: 'POST', body: { campaignId, sampleTag: 'MATCH_ACTIVE_CAMPAIGN' } });
  const setBudget = (u: TestUser, payoutBudgetUsd: unknown) => api(`/api/admin/campaigns/${campaignId}/payout-budget`, u, { method: 'POST', body: { payoutBudgetUsd } });

  const [c1, c2, c3] = [makeUser('budget1'), makeUser('budget2'), makeUser('budget3')];
  assert.equal((await api('/api/admin/shift-payouts', c1)).status, 403, 'admins only');
  assert.equal((await setBudget(c1, 500)).status, 403);
  assert.equal((await setBudget(admin, 'lots')).status, 400);

  assert.equal((await setBudget(admin, 65)).status, 200);
  const paid = await completeCleanShift(c1, campaignId);
  assert.equal(paid.body.shift.payoutStatus, 'PAID');

  const list = await api('/api/admin/shift-payouts', admin);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal(list.body.stripeMode, 'demo');
  const summary = list.body.campaigns.find((c: any) => c.id === campaignId);
  assert.deepEqual([summary.payoutBudgetUsd, summary.payoutsUsedUsd, summary.payoutBudgetLeftUsd], [65, 65, 0]);
  const paidRow = list.body.recent.find((r: any) => r.campaignId === campaignId);
  assert.equal(paidRow.status, 'PAID');
  assert.match(paidRow.transferId, /^tr_demo_/);

  const full = await start(c2);
  assert.equal(full.status, 409);
  assert.equal(full.body.error, 'CAMPAIGN_FULLY_BOOKED');
  assert.equal((await setBudget(admin, 64)).status, 409, 'the budget can never be set below what was paid');

  const more = await setBudget(admin, 130);
  assert.equal(more.body.campaign.payoutBudgetLeftUsd, 65);
  assert.equal((await start(c2)).status, 201);
  const blocked = await start(c3);
  assert.equal(blocked.body.error, 'CAMPAIGN_FULLY_BOOKED', 'a shift under way holds its share of the budget');

  // A paid payout can't be re-sent or cancelled.
  assert.equal((await api(`/api/admin/shift-payouts/${paidRow.shiftId}/resolve`, admin, { method: 'POST', body: { resolution: 'NOT_PAID_RETRY' } })).status, 409);
  assert.equal((await api(`/api/admin/shift-payouts/${paidRow.shiftId}/resolve`, admin, { method: 'POST', body: { resolution: 'CANCEL', note: 'test' } })).status, 409);
  assert.equal((await api(`/api/admin/shift-payouts/${paidRow.shiftId}/resolve`, admin, { method: 'POST', body: { resolution: 'CANCEL' } })).status, 400, 'cancelling needs a reason');
});

test('a failed final gear check does not end the shift; the courier can retake the photo', async () => {
  const u = makeUser('retake');
  const shift = await startShift(u);
  const bad = await api(`/api/campaigns/shifts/${shift.id}/complete`, u, { method: 'POST', body: { checkedGear: { 'Branded Hoodie': true, 'Hi-Vis Vest': true }, sampleTag: 'UNBRANDED' } });
  assert.equal(bad.status, 409);
  assert.equal(bad.body.error, 'GEAR_NOT_VERIFIED');
  assert.equal((await api('/api/campaigns/shifts/active', u)).body.shift.status, 'ACTIVE');
});
