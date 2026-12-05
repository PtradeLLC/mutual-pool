// Shift pay via Stripe transfers (src/server/shiftPayouts.ts), with a fake Stripe.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  payShift, payDueShifts, resolveShiftPayout, campaignBudgetLeftUsd, campaignPayoutsUsedUsd,
  KEY_REUSE_WINDOW_MS, MAX_REFUSALS, type PayableShift, type ShiftPayoutDeps, type TransferRequest,
} from '../src/server/shiftPayouts';

const T0 = Date.UTC(2026, 11, 2, 15);
const readyCourier = { id: 'usr_c', kycStatus: 'VERIFIED', treasury: { stripeAccountId: 'acct_123', status: 'ACTIVE' } };

function setup(opts: { budget?: number; courier?: any; transfer?: (r: TransferRequest) => Promise<{ id: string }>; persistOk?: boolean } = {}) {
  const shifts: PayableShift[] = [];
  const campaign = { id: 'camp_1', dailyPayout: 65, payoutBudgetUsd: 'budget' in opts ? opts.budget : 1000 };
  const sent: TransferRequest[] = [];
  const problems: string[] = [];
  const paid: string[] = [];
  let clock = T0;
  const deps: ShiftPayoutDeps = {
    transfer: async r => { sent.push(r); return opts.transfer ? opts.transfer(r) : { id: `tr_${sent.length}` }; },
    persistNow: async () => opts.persistOk ?? true,
    findCourier: () => ('courier' in opts ? opts.courier : readyCourier),
    findCampaign: () => campaign,
    allShifts: () => shifts,
    onPaid: s => paid.push(s.id),
    onProblem: (_l, kind) => problems.push(kind),
    now: () => clock,
  };
  const add = (id: string, over: Partial<PayableShift> = {}) => {
    const s: PayableShift = {
      id, courierId: 'usr_c', courierName: 'Cara', campaign: { id: 'camp_1', title: 'Hoodies', brandName: 'Acme', dailyPayout: 65 },
      completedAt: clock, payoutEligible: true, payoutStatus: 'PROCESSING', payoutAmountUsd: 65, ...over,
    };
    shifts.push(s);
    return s;
  };
  return { shifts, campaign, sent, problems, paid, deps, add, tick: (ms: number) => { clock += ms; } };
}

test('a verified shift is paid by Stripe transfer to the courier with an idempotency key', async () => {
  const t = setup();
  const s = t.add('shift_1');
  assert.equal(await payShift(s, t.deps), 'PAID');
  assert.equal(s.payoutStatus, 'PAID');
  assert.equal(s.payoutTransferId, 'tr_1');
  assert.equal(s.payoutInFlight, false);
  assert.deepEqual(t.sent.map(r => [r.destinationAccountId, r.amountUsd, r.idempotencyKey]), [['acct_123', 65, 'shiftpay_shift_1_1']]);
  assert.deepEqual(t.paid, ['shift_1']);
  assert.equal(await payShift(s, t.deps), 'SKIPPED', 'never paid twice');
  assert.equal(t.sent.length, 1);
});

test('no payout account: waits and tells admins once', async () => {
  const t = setup({ courier: { id: 'usr_c', kycStatus: 'PENDING' } });
  const s = t.add('shift_1');
  assert.equal(await payShift(s, t.deps), 'WAITING');
  assert.equal(s.payoutErrorCode, 'PAYOUT_ACCOUNT_REQUIRED');
  t.tick(7 * 3600_000);
  assert.equal(await payShift(s, t.deps), 'WAITING');
  assert.deepEqual(t.problems, ['shift_payout_no_account']);
  assert.equal(t.sent.length, 0);
});

test('budget: no recorded budget pays nothing; payouts stop at the funded amount', async () => {
  const none = setup({ budget: undefined });
  const s0 = none.add('shift_0');
  assert.equal(await payShift(s0, none.deps), 'WAITING');
  assert.equal(s0.payoutErrorCode, 'AWAITING_CAMPAIGN_FUNDING');

  const t = setup({ budget: 130 });
  const [a, b, c] = [t.add('a'), t.add('b'), t.add('c')];
  assert.equal(campaignBudgetLeftUsd(t.campaign, t.shifts), 130 - 195);
  const result = await payDueShifts(t.deps);
  assert.deepEqual(result, { paid: 2, attempted: 3 });
  assert.equal(a.payoutStatus, 'PAID');
  assert.equal(b.payoutStatus, 'PAID');
  assert.equal(c.payoutStatus, 'PROCESSING');
  assert.equal(c.payoutErrorCode, 'AWAITING_CAMPAIGN_FUNDING');
  assert.deepEqual(t.problems, ['shift_payout_unfunded']);
  assert.equal(campaignPayoutsUsedUsd('camp_1', t.shifts), 130);

  // More funding recorded: the waiting payout goes out on its next attempt.
  t.campaign.payoutBudgetUsd = 200;
  t.tick(3600_001);
  assert.equal(await payShift(c, t.deps), 'PAID');
});

test('unclear failure: retried with the SAME key, so Stripe returns the original transfer', async () => {
  let calls = 0;
  const t = setup({ transfer: async () => { calls += 1; if (calls === 1) throw Object.assign(new Error('socket hang up'), { type: 'StripeConnectionError' }); return { id: 'tr_original' }; } });
  const s = t.add('shift_1');
  assert.equal(await payShift(s, t.deps), 'RETRY');
  assert.equal(s.payoutInFlight, true, 'counts as possibly sent');
  assert.equal(campaignPayoutsUsedUsd('camp_1', t.shifts), 65, 'possibly-sent money counts against the budget');
  assert.equal(await payShift(s, t.deps), 'SKIPPED', 'waits before retrying');
  t.tick(11 * 60_000);
  assert.equal(await payShift(s, t.deps), 'PAID');
  assert.equal(s.payoutTransferId, 'tr_original');
  assert.deepEqual(t.sent.map(r => r.idempotencyKey), ['shiftpay_shift_1_1', 'shiftpay_shift_1_1']);
});

test('still unclear after the key-reuse window: goes to an admin, who records what Stripe shows', async () => {
  const t = setup({ transfer: async () => { throw Object.assign(new Error('timeout'), { type: 'StripeAPIError', statusCode: 500 }); } });
  const s = t.add('shift_1');
  assert.equal(await payShift(s, t.deps), 'RETRY');
  t.tick(KEY_REUSE_WINDOW_MS + 1);
  assert.equal(await payShift(s, t.deps), 'NEEDS_REVIEW');
  assert.equal(s.payoutStatus, 'NEEDS_REVIEW');
  assert.ok(t.problems.includes('shift_payout_needs_review'));
  assert.equal(await payShift(s, t.deps), 'SKIPPED', 'no automatic retries once an admin must check');

  assert.match(String(resolveShiftPayout(s, 'CANCEL', { adminId: 'adm' })), /may have been sent/);
  assert.match(String(resolveShiftPayout(s, 'PAID_IN_STRIPE', { adminId: 'adm', transferId: 'nope' })), /transfer id/);
  assert.equal(resolveShiftPayout(s, 'PAID_IN_STRIPE', { adminId: 'adm', transferId: 'tr_abc123', note: 'found in Stripe' }), null);
  assert.equal(s.payoutStatus, 'PAID');
  assert.equal(s.payoutTransferId, 'tr_abc123');
});

test('admin says it was NOT paid: resent with a NEW key', async () => {
  let fail = true;
  const t = setup({ transfer: async () => { if (fail) throw Object.assign(new Error('timeout'), { statusCode: 503 }); return { id: 'tr_new' }; } });
  const s = t.add('shift_1');
  await payShift(s, t.deps);
  t.tick(KEY_REUSE_WINDOW_MS + 1);
  await payShift(s, t.deps);
  assert.equal(s.payoutStatus, 'NEEDS_REVIEW');
  fail = false;
  // Use the test's clock: the real one would schedule the retry in this clock's future.
  assert.equal(resolveShiftPayout(s, 'NOT_PAID_RETRY', { adminId: 'adm', now: t.deps.now!() }), null);
  assert.equal(await payShift(s, t.deps), 'PAID');
  assert.equal(t.sent.at(-1)!.idempotencyKey, 'shiftpay_shift_1_2');
});

test('clear refusal (e.g. not enough platform balance): new key next time; repeated refusals go to an admin', async () => {
  const refusal = () => Object.assign(new Error('Insufficient funds in Stripe account.'), { type: 'StripeInvalidRequestError', statusCode: 400, code: 'balance_insufficient' });
  const t = setup({ transfer: async () => { throw refusal(); } });
  const s = t.add('shift_1');
  assert.equal(await payShift(s, t.deps), 'RETRY');
  assert.equal(s.payoutInFlight, false, 'nothing moved');
  assert.equal(s.payoutErrorCode, 'balance_insufficient');
  assert.equal(campaignPayoutsUsedUsd('camp_1', t.shifts), 0);
  for (let i = 1; i < MAX_REFUSALS; i += 1) { t.tick(3600_001); await payShift(s, t.deps); }
  assert.equal(s.payoutStatus, 'NEEDS_REVIEW');
  assert.equal(new Set(t.sent.map(r => r.idempotencyKey)).size, MAX_REFUSALS, 'each attempt after a refusal uses a new key');
  assert.deepEqual(t.problems.filter(p => p === 'shift_payout_refused').length, 1, 'admins are told once, not every hour');
  assert.equal(resolveShiftPayout(s, 'CANCEL', { adminId: 'adm', note: 'advertiser refunded' }), null);
  assert.equal(s.payoutStatus, 'WITHHELD');
});

test('nothing is sent if the possibly-sent marker cannot be saved first', async () => {
  const t = setup({ persistOk: false });
  const s = t.add('shift_1');
  assert.equal(await payShift(s, t.deps), 'RETRY');
  assert.equal(t.sent.length, 0);
  assert.equal(s.payoutInFlight, false);
});

test('a restart mid-transfer resumes with the same key', async () => {
  const t = setup();
  const s = t.add('shift_1', { payoutInFlight: true, payoutKeyVersion: 3, payoutKeyFirstSentAt: T0 - 3600_000 });
  assert.equal(await payShift(s, t.deps), 'PAID');
  assert.equal(t.sent[0].idempotencyKey, 'shiftpay_shift_1_3');
});
