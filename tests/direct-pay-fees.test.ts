// Direct Pay fees (src/server/directPayFees.ts): accrual on confirmed
// payments, Friday billing, card bundling, retry and restriction.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { DirectPayment, Pod, User } from '../src/types';
import {
  initDirectPayFees, directPayFeeCollection, directPayFeeChargeCollection, accrueFees, billingTick,
  lastBillingCutoff, nextBillingAt, feesForPayment, feeSummary, settleFeeCharge, resolveCharge, membersWithoutFeeBilling, feesRestricted,
} from '../src/server/directPayFees';

const TZ = 'America/New_York';

function setup(opts: { decline?: Set<string>; bankStatus?: string; throwAmbiguous?: boolean } = {}) {
  directPayFeeCollection.set([]);
  directPayFeeChargeCollection.set([]);
  const users: User[] = [];
  const pods: Pod[] = [];
  const notices: Array<{ userId: string; title: string }> = [];
  const chargesMade: Array<{ userId: string; amountUsd: number }> = [];
  let n = 0;
  initDirectPayFees({
    users: () => users,
    pods: () => pods,
    audit: () => {},
    notify: (userId, _type, title) => { notices.push({ userId, title }); },
    email: () => {},
    notifyAdmins: () => {},
    incident: () => {},
    charge: async ({ user, billing, amountUsd }) => {
      if (opts.throwAmbiguous) throw Object.assign(new Error('timeout'), { type: 'StripeConnectionError' });
      if (opts.decline?.has(user.id)) throw Object.assign(new Error('Your card was declined.'), { type: 'StripeCardError' });
      chargesMade.push({ userId: user.id, amountUsd });
      return { id: `pi_${++n}`, status: billing.kind === 'BANK' ? (opts.bankStatus || 'processing') : 'succeeded' };
    },
    persist: () => {},
    persistNow: async () => true,
  });
  const addUser = (id: string, kind: 'CARD' | 'BANK' | null = 'CARD') => {
    const u = { id, displayName: id, email: `${id}@example.test` } as User;
    if (kind) u.feeBilling = { status: 'ACTIVE', kind, paymentMethodId: `pm_${id}`, last4: '4242', addedAt: '2026-01-01T00:00:00Z' };
    users.push(u);
    return u;
  };
  const addPod = (memberIds: string[], status: Pod['status'] = 'ACTIVE') => {
    const pod = { id: `pod_${pods.length + 1}`, name: 'Test pod', status, paymentRail: 'DIRECT', members: memberIds.map(userId => ({ userId, displayName: userId })) } as unknown as Pod;
    pods.push(pod);
    return pod;
  };
  return { users, pods, notices, chargesMade, addUser, addPod };
}

let pseq = 0;
function payment(payer: string, recipient: string, amountUsd: number): DirectPayment {
  return {
    id: `dp_${++pseq}`, podId: 'pod_1', podName: 'Test pod', cycleWeek: 1, payerUserId: payer, payerName: payer,
    recipientUserId: recipient, recipientName: recipient, amountUsd, currency: 'USD', reference: 'MP-TEST', status: 'CONFIRMED',
    dueAt: '2026-12-11T05:00:00Z', createdAt: '2026-12-04T15:00:00Z', updatedAt: '2026-12-04T15:00:00Z',
  };
}

test('billing runs Friday 9am Eastern', () => {
  // Wed Dec 9 2026, noon ET -> last cutoff Fri Dec 4, 9am ET (14:00Z), next Fri Dec 11.
  const wed = new Date('2026-12-09T17:00:00Z');
  assert.equal(lastBillingCutoff(wed, TZ).toISOString(), '2026-12-04T14:00:00.000Z');
  assert.equal(nextBillingAt(wed, TZ).toISOString(), '2026-12-11T14:00:00.000Z');
  // Friday 8:59am is still last week's; 9:00 is this week's.
  assert.equal(lastBillingCutoff(new Date('2026-12-11T13:59:00Z'), TZ).toISOString(), '2026-12-04T14:00:00.000Z');
  assert.equal(lastBillingCutoff(new Date('2026-12-11T14:00:00Z'), TZ).toISOString(), '2026-12-11T14:00:00.000Z');
  // Summer time (EDT): 9am = 13:00Z.
  assert.equal(lastBillingCutoff(new Date('2026-07-15T12:00:00Z'), TZ).toISOString(), '2026-07-10T13:00:00.000Z');
});

test('the fee rates are the ones in the code: 5% of a payment, 10% to the recipient', () => {
  assert.deepEqual(feesForPayment(20), { paymentFeeUsd: 1, payoutFeeUsd: 2 });
  assert.deepEqual(feesForPayment(33.33), { paymentFeeUsd: 1.67, payoutFeeUsd: 3.33 });
});

test('a confirmed payment creates the two fees once', () => {
  const s = setup();
  s.addUser('ana');
  s.addUser('ben');
  const p = payment('ana', 'ben', 20);
  accrueFees(p, new Date('2026-12-05T12:00:00Z'));
  accrueFees(p, new Date('2026-12-05T12:01:00Z'));
  const fees = directPayFeeCollection.get();
  assert.equal(fees.length, 2);
  assert.deepEqual(fees.map(f => [f.userId, f.kind, f.amountUsd]).sort(), [['ana', 'PAYMENT', 1], ['ben', 'PAYOUT', 2]]);
});

test('Friday billing: banks are charged weekly, small card fees are bundled', async () => {
  const s = setup();
  s.addUser('bank', 'BANK');
  s.addUser('card', 'CARD');
  s.addUser('rec', 'CARD');
  s.addPod(['bank', 'card', 'rec']);
  const sat = new Date('2026-12-05T15:00:00Z');
  accrueFees(payment('bank', 'rec', 20), sat);
  accrueFees(payment('card', 'rec', 20), sat);

  // Before Friday 9am: nothing is billed.
  assert.deepEqual(await billingTick(new Date('2026-12-11T13:00:00Z')), { charged: 0, failed: 0, waived: 0 });
  // Friday 9am: the bank is debited ($1). The card's $1 and the recipient's $4 wait to reach $10.
  const r = await billingTick(new Date('2026-12-11T14:05:00Z'));
  assert.equal(r.charged, 1);
  assert.deepEqual(s.chargesMade, [{ userId: 'bank', amountUsd: 1 }]);
  // The bank debit settles by webhook.
  const charge = directPayFeeChargeCollection.get()[0];
  assert.equal(charge.status, 'PROCESSING');
  settleFeeCharge(charge.stripePaymentIntentId!, 'SUCCEEDED', undefined, new Date('2026-12-14T12:00:00Z'));
  assert.equal(feeSummary(s.users[0], new Date('2026-12-14T12:00:00Z')).paidUsd, 1);

  // 28 days later the bundled card fees are charged anyway.
  await billingTick(new Date('2027-01-08T14:05:00Z'));
  assert.deepEqual(s.chargesMade.slice(1).sort((a, b) => a.userId.localeCompare(b.userId)), [{ userId: 'card', amountUsd: 1 }, { userId: 'rec', amountUsd: 4 }]);
});

test('a returned bank debit makes the fees owed again', async () => {
  const s = setup();
  const u = s.addUser('bank', 'BANK');
  s.addUser('rec');
  s.addPod(['bank', 'rec']);
  accrueFees(payment('bank', 'rec', 20), new Date('2026-12-05T15:00:00Z'));
  await billingTick(new Date('2026-12-11T14:05:00Z'));
  const charge = directPayFeeChargeCollection.get().find(c => c.userId === 'bank')!;
  settleFeeCharge(charge.stripePaymentIntentId!, 'SUCCEEDED');
  settleFeeCharge(charge.stripePaymentIntentId!, 'FAILED', 'R01 insufficient funds');
  assert.equal(charge.status, 'RETURNED');
  assert.equal(u.feesOverdue?.failedCharges, 1);
  assert.equal(feeSummary(u).unbilledUsd, 1);
});

test('a declined charge is retried once after 72 hours, then the account is restricted', async () => {
  const decline = new Set(['ana']);
  const s = setup({ decline, bankStatus: 'succeeded' });
  const ana = s.addUser('ana', 'BANK');
  s.addUser('rec', 'BANK');
  s.addPod(['ana', 'rec']);
  accrueFees(payment('ana', 'rec', 20), new Date('2026-12-05T15:00:00Z'));

  await billingTick(new Date('2026-12-11T14:05:00Z'));
  assert.equal(ana.feesOverdue?.failedCharges, 1);
  assert.equal(feesRestricted(ana), false);
  // Not retried within 72 hours.
  await billingTick(new Date('2026-12-13T14:05:00Z'));
  assert.equal(directPayFeeChargeCollection.get().filter(c => c.userId === 'ana').length, 1);
  // Retried at 72 hours, fails again: restricted.
  await billingTick(new Date('2026-12-14T14:06:00Z'));
  assert.equal(directPayFeeChargeCollection.get().filter(c => c.userId === 'ana').length, 2);
  assert.equal(feesRestricted(ana), true);
  assert.ok(s.notices.some(n => n.userId === 'ana' && /restricted/.test(n.title)));

  // The next Friday it's tried again; this time it works and the restriction lifts.
  decline.delete('ana');
  await billingTick(new Date('2026-12-18T14:05:00Z'));
  assert.equal(ana.feesOverdue, undefined);
  assert.equal(feesRestricted(ana), false);
});

test('no payment method on file counts as a failed charge', async () => {
  const s = setup();
  const ana = s.addUser('ana', null);
  s.addUser('rec');
  const pod = s.addPod(['ana', 'rec']);
  assert.deepEqual(membersWithoutFeeBilling(pod).map(m => m.userId), ['ana']);
  accrueFees(payment('ana', 'rec', 20), new Date('2026-12-05T15:00:00Z'));
  const r = await billingTick(new Date('2026-12-11T14:05:00Z'));
  assert.equal(r.failed, 1);
  assert.equal(ana.feesOverdue?.amountUsd, 1);
  assert.equal(directPayFeeChargeCollection.get()[0].method, 'NONE');
});

test('tiny leftovers are waived once the member has no running pod', async () => {
  const s = setup();
  s.addUser('ana', 'BANK');
  s.addUser('rec', 'BANK');
  s.addPod(['ana', 'rec'], 'COMPLETED');
  accrueFees(payment('ana', 'rec', 5), new Date('2026-12-05T15:00:00Z')); // $0.25 and $0.50
  const r = await billingTick(new Date('2026-12-11T14:05:00Z'));
  assert.equal(r.waived, 1);
  assert.equal(r.charged, 1);
  assert.deepEqual(s.chargesMade, [{ userId: 'rec', amountUsd: 0.5 }]);
});

test('an ambiguous Stripe error is held for an admin, never retried blindly', async () => {
  const s = setup({ throwAmbiguous: true });
  s.addUser('ana', 'CARD');
  s.addUser('rec', 'CARD');
  accrueFees(payment('ana', 'rec', 400), new Date('2026-12-05T15:00:00Z')); // $20 and $40: above the card bundle
  await billingTick(new Date('2026-12-11T14:05:00Z'));
  const held = directPayFeeChargeCollection.get();
  assert.ok(held.every(c => c.status === 'NEEDS_REVIEW'));
  await billingTick(new Date('2026-12-18T14:05:00Z'));
  assert.equal(directPayFeeChargeCollection.get().length, 2, 'no new charge while one is in review');
  const resolved = resolveCharge(held[0].id, 'SUCCEEDED');
  assert.equal(resolved.status, 'SUCCEEDED');
});
