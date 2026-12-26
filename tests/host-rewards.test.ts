// Host Reward for Direct Pay pods (src/server/hostRewards.ts, SAFETY_NET_SPEC.md
// section 13): 3% of each payment a recipient confirms, out of the 10% platform
// fee, earned once that fee is paid, paid to the host monthly and when the pod ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { DirectPayment, Pod, User } from '../src/types';
import { initDirectPay, directPayCollection } from '../src/server/directPay';
import { initDirectPayFees, directPayFeeCollection, directPayFeeChargeCollection, accrueFees, billingTick } from '../src/server/directPayFees';
import {
  initHostRewards, hostRewardCollection, hostRewardPayoutCollection, payoutFeesPaid, payoutFeesReturned, hostRewardTick, memberView,
  earningsByPod, paidInYearUsd,
} from '../src/server/hostRewards';

const NOW = new Date('2026-12-10T15:00:00Z');
const FRIDAY = new Date('2026-12-11T15:00:00Z');

function setup() {
  directPayCollection.set([]);
  directPayFeeCollection.set([]);
  directPayFeeChargeCollection.set([]);
  hostRewardCollection.set([]);
  hostRewardPayoutCollection.set([]);
  const users: User[] = [];
  const pods: Pod[] = [];
  const notices: Array<{ userId: string; title: string }> = [];
  const transfers: Array<{ destinationAccountId: string; amountUsd: number; idempotencyKey: string }> = [];
  const accounts = new Map<string, string>();
  const restricted = new Set<string>();
  const needTax = new Set<string>();
  initDirectPay({
    users: () => users, pods: () => pods, audit: () => {}, notify: () => {}, email: () => {}, chat: () => {}, notifyAdmins: () => {},
    recordMissed: () => null, settleMissed: () => {}, onCompleted: () => {}, persist: () => {},
  });
  initDirectPayFees({
    users: () => users, pods: () => pods, audit: () => {}, notify: () => {}, email: () => {}, notifyAdmins: () => {}, incident: () => {},
    charge: async ({ chargeId }) => ({ id: `pi_${chargeId}`, status: 'succeeded' }), persist: () => {}, persistNow: async () => true,
    onPayoutFeesPaid: (list, at) => payoutFeesPaid(list, at),
    onPayoutFeesReturned: (list, at) => payoutFeesReturned(list, at),
  });
  initHostRewards({
    users: () => users, pods: () => pods, audit: () => {}, email: () => {}, notifyAdmins: () => {}, incident: () => {},
    notify: (userId, _type, title) => { notices.push({ userId, title }); },
    transfer: async req => { transfers.push(req); return { id: `tr_${transfers.length}` }; },
    payoutAccount: u => accounts.get(u.id) || null,
    ineligibleReason: host => (restricted.has(host.id) ? 'The host\'s account was restricted (a missed payment)' : null),
    needsTaxForm: host => needTax.has(host.id),
    persist: () => {}, persistNow: async () => true,
  });
  for (const id of ['ana', 'ben', 'cy']) {
    users.push({ id, displayName: id, email: `${id}@example.test`, feeBilling: { status: 'ACTIVE', kind: 'BANK', paymentMethodId: `pm_${id}`, last4: '6789', addedAt: '2026-01-01T00:00:00Z' } } as User);
  }
  // ana created the pod and takes the last week; ben is paid in week 1, cy in week 2.
  const pod = {
    id: 'pod_1', name: 'Test pod', status: 'ACTIVE', paymentRail: 'DIRECT', directPayFeeModel: 'SAFETY_NET', hostType: 'USER',
    createdBy: 'ana', creatorName: 'ana', depositTier: 20, sizeTier: 3, currentCycleWeek: 1, totalCycles: 3,
    members: [['ben', 0], ['cy', 1], ['ana', 2]].map(([userId, i]) => ({ userId, displayName: userId, rotationIndex: i, hasReceivedPayout: false })),
  } as unknown as Pod;
  pods.push(pod);
  let n = 0;
  const confirmed = (payer: string, recipient: string, week: number) => {
    const p = {
      id: `dp_${++n}`, podId: pod.id, podName: pod.name, cycleWeek: week, payerUserId: payer, payerName: payer, recipientUserId: recipient, recipientName: recipient,
      amountUsd: 20, currency: 'USD', reference: 'MP', status: 'CONFIRMED', dueAt: '2026-12-11T05:00:00Z', createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(),
    } as DirectPayment;
    directPayCollection.get().push(p);
    accrueFees(p, NOW);
    return p;
  };
  return { users, pods, pod, notices, transfers, accounts, restricted, needTax, confirmed };
}

const rewards = () => hostRewardCollection.get();

test('the host earns 3% of each payment once the platform fee is paid; nothing on their own week', async () => {
  const s = setup();
  s.confirmed('cy', 'ben', 1);
  s.confirmed('ana', 'ben', 1);
  s.confirmed('ben', 'ana', 3); // ana's own payout week
  assert.equal(rewards().length, 0, 'nothing until the fee is collected');
  await billingTick(FRIDAY);
  assert.deepEqual(rewards().map(r => [r.hostUserId, r.amountUsd, r.status]), [['ana', 0.6, 'EARNED'], ['ana', 0.6, 'EARNED']], '3% of each $20 ben received');
  assert.equal(memberView(s.users[0])?.earnedUsd, 1.2);
  assert.equal(memberView(s.users[1]), null, 'ben hosts nothing');
  payoutFeesPaid(directPayFeeCollection.get(), FRIDAY);
  assert.equal(rewards().filter(r => r.status !== 'VOID').length, 2, 'earned once per fee');
});

test('no reward while the host is restricted, after they left, or in a MutualPool-hosted pod', async () => {
  const s = setup();
  s.restricted.add('ana');
  s.confirmed('cy', 'ben', 1);
  await billingTick(FRIDAY);
  assert.deepEqual(rewards().map(r => [r.status, r.voidReason]), [['VOID', 'The host\'s account was restricted (a missed payment)']]);

  const t = setup();
  t.pod.members = t.pod.members.filter(m => m.userId !== 'ana');
  t.confirmed('cy', 'ben', 1);
  await billingTick(FRIDAY);
  assert.equal(rewards().length, 0, 'the creator left the pod');

  const u = setup();
  u.pod.hostType = 'MUTUALPOOL';
  u.confirmed('cy', 'ben', 1);
  await billingTick(FRIDAY);
  assert.equal(rewards().length, 0);
});

test('a returned fee: an unpaid reward is voided; a paid one is taken back from the next payment', async () => {
  const s = setup();
  s.confirmed('cy', 'ben', 1);
  await billingTick(FRIDAY);
  const fee = directPayFeeCollection.get().find(f => f.kind === 'PAYOUT')!;
  payoutFeesReturned([fee], FRIDAY);
  assert.equal(rewards()[0].status, 'VOID');

  const t = setup();
  t.accounts.set('ana', 'acct_ana');
  t.confirmed('cy', 'ben', 1);
  await billingTick(FRIDAY);
  t.pod.status = 'COMPLETED';
  await hostRewardTick(FRIDAY);
  assert.deepEqual(t.transfers.map(x => x.amountUsd), [0.6]);
  const paidFee = directPayFeeCollection.get().find(f => f.kind === 'PAYOUT')!;
  payoutFeesReturned([paidFee], FRIDAY);
  payoutFeesReturned([paidFee], FRIDAY);
  assert.deepEqual(rewards().filter(r => r.kind === 'CLAWBACK').map(r => [r.amountUsd, r.status]), [[-0.6, 'EARNED']], 'taken back once');
  await hostRewardTick(new Date('2027-01-05T15:00:00Z'));
  assert.equal(t.transfers.length, 1, 'nothing to pay while the clawback cancels it out');
});

test('paid monthly and when the pod ends; waits for a payout account, then pays once', async () => {
  const s = setup();
  s.confirmed('cy', 'ben', 1);
  s.confirmed('ana', 'ben', 1);
  await billingTick(FRIDAY);
  await hostRewardTick(new Date('2026-12-20T15:00:00Z'));
  assert.equal(hostRewardPayoutCollection.get().length, 0, 'not until the month is over');
  const jan = new Date('2027-01-02T15:00:00Z');
  await hostRewardTick(jan);
  const po = hostRewardPayoutCollection.get()[0];
  assert.equal(po.status, 'AWAITING_ACCOUNT');
  assert.equal(po.amountUsd, 1.2);
  assert.ok(s.notices.some(n => n.userId === 'ana' && /Host Reward/.test(n.title)), 'asked to set up a payout account');
  s.accounts.set('ana', 'acct_ana');
  await hostRewardTick(new Date(jan.getTime() + 60_000));
  await hostRewardTick(new Date(jan.getTime() + 120_000));
  assert.deepEqual(s.transfers.map(x => [x.destinationAccountId, x.amountUsd]), [['acct_ana', 1.2]]);
  assert.ok(rewards().every(r => r.status === 'PAID'));
  assert.equal(memberView(s.users[0])?.paidUsd, 1.2);

  // A pod that ends pays at once, without waiting for the month.
  s.confirmed('ben', 'cy', 2);
  await billingTick(new Date('2027-01-08T15:00:00Z'));
  s.pod.status = 'COMPLETED';
  await hostRewardTick(new Date('2027-01-08T16:00:00Z'));
  assert.deepEqual(s.transfers.map(x => x.amountUsd), [1.2, 0.6]);
});

test('creator pools: a host who is not a member earns too, and is paid only once their W-9 is on file', async () => {
  const s = setup();
  s.users.push({ id: 'rae', displayName: 'Rae', email: 'rae@example.test' } as User);
  Object.assign(s.pod, { createdBy: 'pool:1', creatorPoolId: '1', creatorId: 'rae', creatorName: 'Rae' });
  s.accounts.set('rae', 'acct_rae');
  s.needTax.add('rae');
  s.confirmed('cy', 'ben', 1);
  await billingTick(FRIDAY);
  assert.deepEqual(rewards().map(r => [r.hostUserId, r.amountUsd]), [['rae', 0.6]]);
  assert.equal(earningsByPod('rae').get('pod_1'), 0.6);
  const jan = new Date('2027-01-02T15:00:00Z');
  await hostRewardTick(jan);
  await hostRewardTick(new Date(jan.getTime() + 60_000));
  assert.equal(s.transfers.length, 0, 'waits for the tax form');
  assert.equal(s.notices.filter(n => n.userId === 'rae' && /tax|W-9/i.test(n.title)).length, 1, 'asked once, not every tick');
  s.needTax.clear();
  await hostRewardTick(new Date(jan.getTime() + 120_000));
  assert.deepEqual(s.transfers.map(x => [x.destinationAccountId, x.amountUsd]), [['acct_rae', 0.6]]);
  const year = new Date(hostRewardPayoutCollection.get()[0].paidAt!).getUTCFullYear(); // the real send time
  assert.equal(paidInYearUsd('rae', year, () => true), 0.6);
  assert.equal(paidInYearUsd('rae', year + 1, () => true), 0, 'counted in the year it was paid');
  assert.equal(paidInYearUsd('rae', year, () => false), 0);
});
