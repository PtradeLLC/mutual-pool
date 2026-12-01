// Bank-payments rail and weekly pod engine against a fake provider (no network).
import test from 'node:test';
import assert from 'node:assert/strict';

import * as rail from '../src/server/bankRail';
import * as podsEngine from '../src/server/bankPods';
import { contributionAmounts } from '../src/lib/contributionFees';
import type { Pod, User } from '../src/types';

// --- Fake provider -----------------------------------------------------------------
type Sent = { kind: 'contribution' | 'cover'; payerId?: string; recipientId: string; debitUsd?: number; amountUsd?: number; ref: string; key: string };
const sent: Sent[] = [];
const statusByRef = new Map<string, rail.TransferResult>();
const ready = new Set<string>();
const byKey = new Map<string, string>();
let seq = 0;

const fake: rail.RailProvider = {
  id: 'fake',
  configured: () => true,
  environment: () => 'sandbox',
  canContribute: u => ready.has(u.id),
  canReceive: u => ready.has(u.id),
  async startContribution({ payer, recipient, amounts, idempotencyKey }) {
    const replay = byKey.get(idempotencyKey);
    if (replay) return { providerRef: replay };
    const ref = `fx_${++seq}`;
    byKey.set(idempotencyKey, ref);
    sent.push({ kind: 'contribution', payerId: payer.id, recipientId: recipient.id, debitUsd: amounts.debitUsd, ref, key: idempotencyKey });
    return { providerRef: ref };
  },
  async startReserveCover({ recipient, amountUsd, idempotencyKey }) {
    const ref = `fx_${++seq}`;
    sent.push({ kind: 'cover', recipientId: recipient.id, amountUsd, ref, key: idempotencyKey });
    return { providerRef: ref };
  },
  async getTransfer(t) {
    return statusByRef.get(t.providerRef) || { status: 'pending' };
  },
};

const users: User[] = [];
function makeUser(id: string, name: string, isReady = true): User {
  const u = { id, displayName: name, email: `${id}@example.com` } as User;
  users.push(u);
  if (isReady) ready.add(id);
  return u;
}

const member = (u: User, podId: string, idx: number) => ({ id: `pm_${u.id}`, podId, userId: u.id, displayName: u.displayName, rotationIndex: idx, hasReceivedPayout: false, delinquencyStatus: 'CLEAN' }) as any;

test('contribution amounts: 5% non-refundable reserve fee on top, 10% platform fee off the payout', () => {
  const a = contributionAmounts(20);
  assert.deepEqual(a, { depositUsd: 20, reserveFeeUsd: 1, platformFeeUsd: 2, debitUsd: 21, recipientNetUsd: 18, mutualPoolUsd: 3 });
  assert.throws(() => contributionAmounts(0));
});

test('the rail is off with no provider, and in production unless BANK_RAIL_ENABLED=true', () => {
  const env = process.env.NODE_ENV;
  const flag = process.env.BANK_RAIL_ENABLED;
  try {
    rail.setRailProvider(null);
    assert.equal(rail.railEnabled(), false);
    assert.deepEqual(rail.railStatus(), { enabled: false, provider: null, env: null });
    rail.setRailProvider(fake);
    process.env.NODE_ENV = 'production';
    delete process.env.BANK_RAIL_ENABLED;
    assert.equal(rail.railEnabled(), false, 'keys alone never switch production on');
    assert.equal(rail.paymentsReady(makeUser('usr_gate', 'Gate')), false);
    process.env.BANK_RAIL_ENABLED = 'true';
    assert.equal(rail.railEnabled(), true);
  } finally {
    if (env === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = env;
    if (flag === undefined) delete process.env.BANK_RAIL_ENABLED; else process.env.BANK_RAIL_ENABLED = flag;
    rail.setRailProvider(fake);
  }
});

test('weekly engine: Thursday debits everyone but the recipient, a failure is covered by the reserve, Friday closes the week', async () => {
  rail.setRailProvider(fake);
  const a = makeUser('usr_pa', 'Alice');
  const b = makeUser('usr_pb', 'Bob');
  const c = makeUser('usr_pc', 'Cara');
  const notes: Array<{ userId: string; title: string }> = [];
  const completed: string[] = [];
  const pods: Pod[] = [];
  rail.initRail({ users: () => users, persist: () => {}, audit: () => {}, onContributionFailed: r => podsEngine.handleFailedContribution(r, pods) });
  podsEngine.initBankPods({
    users: () => users,
    audit: () => {},
    notify: (userId, _pod, title) => { notes.push({ userId, title }); },
    onCompleted: pod => { completed.push(pod.id); },
    persist: () => {},
  });
  const pod = { id: 'pod_eng', name: 'Engine Pod', status: 'ACTIVE', paymentRail: 'BANK', depositTier: 20, currentCycleWeek: 1, totalCycles: 3, members: [member(a, 'pod_eng', 0), member(b, 'pod_eng', 1), member(c, 'pod_eng', 2)] } as unknown as Pod;
  pods.push(pod);

  assert.equal(podsEngine.isBankPod(pod), true);
  assert.equal(podsEngine.membersNotReady(pod).length, 0);

  // Week 1: Alice receives; Bob and Cara pay her $21.00 each.
  const before = sent.length;
  const thu = await podsEngine.startWeekContributions(pods);
  assert.equal(thu.transfers, 2);
  assert.equal(thu.failed, 0);
  const week1 = sent.slice(before);
  assert.deepEqual(week1.map(x => x.payerId).sort(), [b.id, c.id]);
  assert.ok(week1.every(x => x.recipientId === a.id && x.debitUsd === 21));
  // Running Thursday again does not debit twice.
  await podsEngine.startWeekContributions(pods);
  assert.equal(sent.length, before + 2);

  // Bob's debit bounces (R01): the reserve pays Alice $18.00 and Bob is marked.
  const bobs = rail.podTransfers('pod_eng').find(t => t.payerUserId === b.id && t.kind === 'CONTRIBUTION')!;
  statusByRef.set(bobs.providerRef, { status: 'failed', failureCode: 'R01', failureReason: 'Insufficient funds' });
  await rail.reconcilePendingTransfers();
  assert.equal(bobs.status, 'failed');
  assert.equal(bobs.failureCode, 'R01');
  const cover = rail.podTransfers('pod_eng').find(t => t.kind === 'RESERVE_COVER')!;
  assert.ok(cover, 'reserve cover created');
  assert.equal(cover.amountUsd, 18);
  assert.equal(cover.payerUserId, b.id);
  assert.equal(bobs.coveredByTransferId, cover.id);
  assert.equal(sent.at(-1)!.kind, 'cover');
  assert.equal(sent.at(-1)!.recipientId, a.id);
  assert.equal(pod.members.find(m => m.userId === b.id)!.delinquencyStatus, 'DELINQUENT');
  assert.ok(notes.some(n => n.userId === b.id && /missed/.test(n.title)));
  // The same failure reported again (webhook + poll) changes nothing.
  assert.equal(await rail.applyTransferResult('fake', bobs.providerRef, { status: 'failed', failureCode: 'R01' }), false);
  assert.equal(rail.podTransfers('pod_eng').filter(t => t.kind === 'RESERVE_COVER').length, 1);

  // Friday: Alice marked paid, pod moves to week 2.
  const fri = await podsEngine.finishWeek(pods);
  assert.equal(fri.podsEvaluated, 1);
  assert.equal(pod.members.find(m => m.userId === a.id)!.hasReceivedPayout, true);
  assert.equal(pod.currentCycleWeek, 2);
  assert.ok(notes.some(n => n.userId === a.id && /payout/.test(n.title)));

  // Weeks 2 and 3 complete the pod.
  for (let w = 2; w <= 3; w++) {
    await podsEngine.startWeekContributions(pods);
    await podsEngine.finishWeek(pods);
  }
  assert.equal(pod.status, 'COMPLETED');
  assert.deepEqual(completed, ['pod_eng']);
  assert.equal(podsEngine.weekRecipient(pod, 3)!.userId, c.id);
});

test('a member who is not set up can not be debited: the reserve covers them', async () => {
  rail.setRailProvider(fake);
  const pods: Pod[] = [];
  rail.initRail({ users: () => users, persist: () => {}, audit: () => {} });
  podsEngine.initBankPods({ users: () => users, audit: () => {}, notify: () => {}, onCompleted: () => {}, persist: () => {} });
  const r = makeUser('usr_r2', 'Rita');
  const s = makeUser('usr_s2', 'Sam', false); // never set up payments
  const pod = { id: 'pod_ns', name: 'Not Set Up', status: 'ACTIVE', paymentRail: 'BANK', depositTier: 10, currentCycleWeek: 1, totalCycles: 2,
    members: [member(r, 'pod_ns', 0), member(s, 'pod_ns', 1)] } as unknown as Pod;
  pods.push(pod);
  assert.deepEqual(podsEngine.membersNotReady(pod).map(m => m.userId), [s.id]);
  const thu = await podsEngine.startWeekContributions(pods);
  assert.equal(thu.failed, 1);
  const cover = rail.podTransfers('pod_ns').find(t => t.kind === 'RESERVE_COVER')!;
  assert.equal(cover.amountUsd, 9, '$10 less the 10% platform fee');
  assert.equal(pod.members[1].delinquencyStatus, 'DELINQUENT');
});

test('ledger pods are left alone by the bank engine', async () => {
  rail.setRailProvider(fake);
  const before = sent.length;
  const pod = { id: 'pod_ledger', name: 'Ledger Pod', status: 'ACTIVE', depositTier: 20, currentCycleWeek: 1, totalCycles: 2, members: [] } as unknown as Pod;
  assert.equal(podsEngine.isBankPod(pod), false);
  const out = await podsEngine.startWeekContributions([pod]);
  assert.equal(out.podsEvaluated, 0);
  assert.equal(sent.length, before);
});
