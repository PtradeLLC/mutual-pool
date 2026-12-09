// The Direct Pay safety net (src/server/safetyNet.ts, SAFETY_NET_SPEC.md):
// the weekly fee (billed after each payment), covering missed
// payments, paying recipients, collecting from the member who missed, and the ledger.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { DirectPayment, Pod, User } from '../src/types';
import {
  initSafetyNet, safetyNetChargeCollection, safetyNetPayoutCollection, safetyNetLedgerCollection, safetyNetSettingsCollection,
  safetyNetFeeFor, coverageFor, feeModelOf, accrueSafetyNetFees, safetyNetFeesPaid,
  memberRemoved, safetyNetTick, owedBy, balanceUsd, podShare, adminPayoutAction,
  addMoney, chargeRepayment, KEY_REUSE_WINDOW_MS,
} from '../src/server/safetyNet';
import { initDirectPay, directPayCollection, markSent, DirectPayError } from '../src/server/directPay';
import { initDirectPayFees, directPayFeeCollection, directPayFeeChargeCollection, accrueFees, billingTick } from '../src/server/directPayFees';

const NOW = new Date('2026-12-10T15:00:00Z');

type Opts = { decline?: Set<string>; bank?: boolean; transfer?: 'ok' | 'refuse' | 'unclear' | 'lowBalance' };

function setup(opts: Opts = {}) {
  safetyNetChargeCollection.set([]);
  safetyNetPayoutCollection.set([]);
  safetyNetLedgerCollection.set([]);
  safetyNetSettingsCollection.set([]);
  directPayCollection.set([]);
  directPayFeeCollection.set([]);
  directPayFeeChargeCollection.set([]);
  const users: User[] = [];
  const pods: Pod[] = [];
  const notices: Array<{ userId: string; title: string }> = [];
  const emails: Array<{ to: string; kind: string }> = [];
  const adminAlerts: string[] = [];
  const transfers: Array<{ destinationAccountId: string; amountUsd: number; idempotencyKey: string }> = [];
  const owedAdded: Array<{ defaultId: string; amountUsd: number }> = [];
  const repaid: Array<{ userId: string; amountUsd: number }> = [];
  const accounts = new Map<string, string>();
  const state = { transfer: opts.transfer || 'ok' };
  let n = 0;
  initSafetyNet({
    users: () => users,
    pods: () => pods,
    audit: () => {},
    notify: (userId, _pod, _type, title) => { notices.push({ userId, title }); },
    email: (user, kind) => { if (user) emails.push({ to: user.id, kind }); },
    chat: () => {},
    notifyAdmins: title => { adminAlerts.push(title); },
    incident: () => {},
    charge: async ({ user, billing }) => {
      if (opts.decline?.has(user.id)) throw Object.assign(new Error('Your card was declined.'), { type: 'StripeCardError' });
      return { id: `pi_${++n}`, status: billing.kind === 'BANK' ? 'processing' : 'succeeded' };
    },
    transfer: async req => {
      if (state.transfer === 'refuse') throw Object.assign(new Error('Insufficient funds in Stripe balance'), { type: 'StripeInvalidRequestError' });
      if (state.transfer === 'lowBalance') throw Object.assign(new Error('You have insufficient available funds in your Stripe account.'), { type: 'StripeInvalidRequestError', code: 'balance_insufficient' });
      if (state.transfer === 'unclear') throw Object.assign(new Error('socket hang up'), { type: 'StripeConnectionError' });
      transfers.push(req);
      return { id: `tr_${transfers.length}` };
    },
    payoutAccount: user => accounts.get(user.id) || null,
    addOwed: (defaultId, amountUsd) => { owedAdded.push({ defaultId, amountUsd }); },
    applyRepayment: (userId, amountUsd) => { repaid.push({ userId, amountUsd }); },
    persist: () => {},
    persistNow: async () => true,
  });
  initDirectPay({
    users: () => users, pods: () => pods, audit: () => {}, notify: () => {}, email: () => {}, chat: () => {}, notifyAdmins: () => {},
    recordMissed: () => null, settleMissed: () => {}, onCompleted: () => {}, persist: () => {},
  });
  initDirectPayFees({
    users: () => users, pods: () => pods, audit: () => {}, notify: () => {}, email: () => {}, notifyAdmins: () => {}, incident: () => {},
    charge: async ({ chargeId }) => ({ id: `pi_${chargeId}`, status: 'succeeded' }), persist: () => {}, persistNow: async () => true,
    onSafetyNetFeesPaid: (list, at) => safetyNetFeesPaid(list, at),
  });
  const addUser = (id: string) => {
    const u = { id, displayName: id, email: `${id}@example.test` } as User;
    u.feeBilling = { status: 'ACTIVE', kind: opts.bank ? 'BANK' : 'CARD', paymentMethodId: `pm_${id}`, last4: '4242', addedAt: '2026-01-01T00:00:00Z' };
    users.push(u);
    return u;
  };
  const addPod = (memberIds: string[], over: Partial<Pod> = {}) => {
    const pod = {
      id: `pod_${pods.length + 1}`, name: 'Test pod', status: 'FORMING', paymentRail: 'DIRECT', directPayFeeModel: 'SAFETY_NET',
      depositTier: 10, sizeTier: memberIds.length, currentCycleWeek: 1, totalCycles: memberIds.length,
      members: memberIds.map((userId, i) => ({ userId, displayName: userId, rotationIndex: i, hasReceivedPayout: false })),
      ...over,
    } as unknown as Pod;
    pods.push(pod);
    return pod;
  };
  return { users, pods, notices, emails, adminAlerts, transfers, owedAdded, repaid, accounts, state, addUser, addPod };
}

let pseq = 0;
function payment(pod: Pod, payer: string, recipient: string, week: number, over: Partial<DirectPayment> = {}): DirectPayment {
  const p: DirectPayment = {
    id: `dp_${++pseq}`, podId: pod.id, podName: pod.name, cycleWeek: week, payerUserId: payer, payerName: payer,
    recipientUserId: recipient, recipientName: recipient, amountUsd: Number(pod.depositTier), currency: 'USD', reference: 'MP-TEST', status: 'DUE',
    dueAt: '2026-12-11T05:00:00Z', createdAt: '2026-12-04T15:00:00Z', updatedAt: '2026-12-04T15:00:00Z', ...over,
  };
  directPayCollection.get().push(p);
  return p;
}

test('amounts: 5% of every payment, 90% of a missed payment paid out', () => {
  assert.deepEqual(safetyNetFeeFor({ depositTier: 10, sizeTier: 6 } as Pod), { payments: 5, depositUsd: 10, amountUsd: 2.5 });
  assert.deepEqual(safetyNetFeeFor({ depositTier: 20, sizeTier: 10 } as Pod), { payments: 9, depositUsd: 20, amountUsd: 9 });
  assert.equal(safetyNetFeeFor({ depositTier: 10, sizeTier: 6 } as Pod, 4).amountUsd, 1.5, 'started with 4 members: 3 payments');
  assert.deepEqual(coverageFor(10), { grossUsd: 10, platformFeeUsd: 1, netUsd: 9 });
  assert.deepEqual(coverageFor(33.33), { grossUsd: 33.33, platformFeeUsd: 3.33, netUsd: 30 });
});

test('pods from before the safety net: forming ones switch, running ones keep their terms', () => {
  setup();
  const forming = { id: 'p1', paymentRail: 'DIRECT', status: 'FORMING', members: [] } as unknown as Pod;
  const running = { id: 'p2', paymentRail: 'DIRECT', status: 'ACTIVE', members: [] } as unknown as Pod;
  assert.equal(feeModelOf(forming), 'SAFETY_NET');
  assert.equal(feeModelOf(running), 'PER_PAYMENT');
  forming.status = 'ACTIVE';
  assert.equal(feeModelOf(forming), 'SAFETY_NET', 'the model is fixed once set');
  assert.equal(feeModelOf({ id: 'p3', status: 'FORMING', members: [] } as unknown as Pod), null, 'not a Direct Pay pod');
});

const snFees = () => directPayFeeCollection.get().filter(f => f.kind === 'SAFETY_NET');
// Friday 10:00 ET, after the weekly billing cutoff (09:00 ET).
const FRIDAY = new Date('2026-12-11T15:00:00Z');
// After every deadline in these tests.
const LATER = new Date('2027-01-02T15:00:00Z');

/** Closes `week` for its recipient and opens the next one (what closeWeek does). */
function nextWeek(pod: Pod, week: number) {
  const rec = pod.members[week - 1];
  rec.hasReceivedPayout = true;
  rec.payoutCycleWeek = week;
  pod.currentCycleWeek = week + 1;
  const next = pod.members[week];
  if (!next) return;
  pod.directWeek = { cycleWeek: week + 1, openedAt: NOW.toISOString(), dueAt: '2026-12-31T05:00:00Z' };
  for (const m of pod.members) if (m.userId !== next.userId) payment(pod, m.userId, next.userId, week + 1, { dueAt: '2026-12-31T05:00:00Z' });
}

test('weekly: each payment owes 5% once its deadline passes (or it is marked paid), never before the pod starts', async () => {
  const s = setup();
  for (const id of ['ana', 'ben', 'cy', 'dee', 'eve', 'fay']) s.addUser(id);
  const forming = s.addPod(['ana', 'ben', 'cy', 'dee', 'eve', 'fay']);
  assert.equal(accrueSafetyNetFees(NOW), 0, 'nothing while forming');
  forming.status = 'ACTIVE';
  forming.directWeek = { cycleWeek: 1, openedAt: NOW.toISOString(), dueAt: '2026-12-17T05:00:00Z' };
  for (const m of forming.members.slice(1)) payment(forming, m.userId, 'ana', 1, { dueAt: '2026-12-17T05:00:00Z' });
  directPayCollection.get()[0].status = 'CONFIRMED';
  await safetyNetTick(NOW);
  assert.deepEqual(snFees().map(f => f.userId), ['ben'], 'only the payment already made; the rest are billed after the deadline');
  const afterDeadline = new Date('2026-12-17T05:01:00Z');
  await safetyNetTick(afterDeadline);
  assert.deepEqual(snFees().map(f => [f.userId, f.amountUsd, f.status]), [['ben', 0.5, 'UNBILLED'], ['cy', 0.5, 'UNBILLED'], ['dee', 0.5, 'UNBILLED'], ['eve', 0.5, 'UNBILLED'], ['fay', 0.5, 'UNBILLED']]);
  await safetyNetTick(afterDeadline);
  assert.equal(snFees().length, 5, 'accrued once');
  assert.equal(balanceUsd(), 0, 'nothing in the safety net until it is paid');
});

test('every member pays 5% of each payment they make, whatever their turn, never in advance', async () => {
  const s = setup();
  for (const id of ['ana', 'ben', 'cy', 'dee']) s.addUser(id);
  const pod = s.addPod(['ana', 'ben', 'cy', 'dee'], { status: 'ACTIVE', directWeek: { cycleWeek: 1, openedAt: NOW.toISOString(), dueAt: '2026-12-17T05:00:00Z' } });
  for (const m of pod.members.slice(1)) payment(pod, m.userId, 'ana', 1, { dueAt: '2026-12-17T05:00:00Z' });
  nextWeek(pod, 1); // ana was paid; week 2 (to ben) opens, with ana paying
  await safetyNetTick(new Date('2026-12-17T05:01:00Z'));
  assert.deepEqual(snFees().map(f => f.userId).sort(), ['ben', 'cy', 'dee'], 'week 1 is billed; ana\'s week 2 payment isn\'t due yet');
  assert.ok(!s.notices.some(n => /rest of your safety-net fee/.test(n.title)), 'nothing is billed in advance after a payout');
  nextWeek(pod, 2);
  nextWeek(pod, 3);
  await safetyNetTick(LATER);
  const total = (id: string) => snFees().filter(f => f.userId === id && f.status !== 'WAIVED').reduce((t, f) => t + f.amountUsd, 0);
  assert.deepEqual(['ana', 'ben', 'cy', 'dee'].map(total), [1.5, 1.5, 1.5, 1.5], 'everyone pays 5% of their 3 payments');
  assert.ok(snFees().every(f => f.amountUsd === 0.5), 'one fee per payment');
});

test('fees go into the safety net once paid, on the Friday bill', async () => {
  const s = setup({ bank: true });
  for (const id of ['ana', 'ben', 'cy']) s.addUser(id);
  const pod = s.addPod(['ana', 'ben', 'cy'], { status: 'ACTIVE', directWeek: { cycleWeek: 1, openedAt: NOW.toISOString(), dueAt: '2026-12-17T05:00:00Z' } });
  payment(pod, 'ben', 'ana', 1, { status: 'CONFIRMED' });
  payment(pod, 'cy', 'ana', 1, { status: 'CONFIRMED' });
  await safetyNetTick(NOW);
  await billingTick(FRIDAY);
  assert.deepEqual(snFees().map(f => f.status), ['PAID', 'PAID']);
  assert.equal(balanceUsd(), 1);
  assert.deepEqual(podShare(pod.id), { contributedUsd: 1, usedUsd: 0, recoveredUsd: 0 });
  safetyNetFeesPaid(snFees(), FRIDAY);
  assert.equal(balanceUsd(), 1, 'recorded once');
});

test('a cancelled payment owes no fee; one cancelled after it was accrued is waived', async () => {
  const s = setup();
  for (const id of ['ana', 'ben', 'cy']) s.addUser(id);
  const pod = s.addPod(['ana', 'ben', 'cy'], { status: 'ACTIVE', currentCycleWeek: 2, directWeek: { cycleWeek: 2, openedAt: NOW.toISOString(), dueAt: '2026-12-18T05:00:00Z' } });
  payment(pod, 'cy', 'ana', 1, { late: true, defaultId: 'd1' });
  payment(pod, 'cy', 'ben', 2);
  await safetyNetTick(NOW);
  memberRemoved(pod, pod.members[2], 'd1', NOW); // cy hadn't been paid: their week 2 payment is cancelled
  pod.members = pod.members.filter(m => m.userId !== 'cy');
  await safetyNetTick(NOW);
  assert.deepEqual(snFees().map(f => [f.cycleWeek, f.status]), [[1, 'UNBILLED']], 'the missed week is still owed; the cancelled one never was');
  // A payment marked paid (so its fee was accrued) and then cancelled: the fee is waived.
  const sent = payment(pod, 'ben', 'ana', 3, { status: 'SENT' });
  await safetyNetTick(NOW);
  directPayCollection.set(directPayCollection.get().filter(p => p !== sent));
  await safetyNetTick(NOW);
  assert.equal(snFees().find(f => f.paymentId === sent.id)?.status, 'WAIVED');
});

test('a missed payment is covered once, paid when the recipient has a payout account, and collected from the payer', async () => {
  const s = setup();
  s.addUser('ana'); s.addUser('ben'); s.addUser('cy');
  const pod = s.addPod(['ana', 'ben', 'cy'], { status: 'ACTIVE', currentCycleWeek: 2, directWeek: { cycleWeek: 2, openedAt: NOW.toISOString(), dueAt: '2026-12-18T05:00:00Z' } });
  addMoney(s.users[0], 'SEED', 100, 'launch', NOW);
  // cy missed week 1 (to ana) and hadn't been paid; week 2's payment to ben is still open.
  const missed = payment(pod, 'cy', 'ana', 1, { late: true, defaultId: 'dflt_1' });
  const open = payment(pod, 'cy', 'ben', 2);
  memberRemoved(pod, pod.members[2], 'dflt_1', NOW);
  pod.members = pod.members.filter(m => m.userId !== 'cy');
  assert.ok(!directPayCollection.get().includes(open), 'their later payment is cancelled: the pod just gets smaller');

  let r = await safetyNetTick(NOW);
  assert.equal(r.covered, 1);
  assert.equal(r.waiting, 1, 'ana has no payout account yet');
  assert.equal(missed.status, 'COVERED');
  assert.ok(s.notices.some(x => x.userId === 'ana' && /owes you/.test(x.title)), 'ana is asked to set up a payout account');
  assert.deepEqual(s.owedAdded, [], 'the first missed week is already on the default');
  assert.deepEqual(s.repaid, [{ userId: 'cy', amountUsd: 10 }], 'cy\'s card was charged the $10 straight away');
  assert.equal(owedBy('cy'), 0);

  r = await safetyNetTick(NOW);
  assert.equal(r.covered, 0, 'covered once');
  s.accounts.set('ana', 'acct_ana');
  r = await safetyNetTick(new Date(NOW.getTime() + 60_000));
  assert.equal(r.paid, 1);
  assert.deepEqual(s.transfers.map(t => [t.destinationAccountId, t.amountUsd]), [['acct_ana', 9]]);
  // 100 seeded - 9 paid + 10 repaid.
  assert.equal(balanceUsd(), 101);
  assert.deepEqual(podShare(pod.id), { contributedUsd: 0, usedUsd: 9, recoveredUsd: 0 });

  // The member can't mark a covered payment as paid to the recipient.
  assert.throws(() => markSent(missed.id, s.users[2], { method: 'CASHAPP' }), (e: unknown) => e instanceof DirectPayError && e.code === 'COVERED_BY_SAFETY_NET');
});

test('a member removed after their payout: every later week is covered and owed', async () => {
  const s = setup({ decline: new Set(['ana']) });
  s.addUser('ana'); s.addUser('ben'); s.addUser('cy'); s.addUser('dee');
  s.accounts.set('cy', 'acct_cy');
  s.accounts.set('dee', 'acct_dee');
  const pod = s.addPod(['ana', 'ben', 'cy', 'dee'], { status: 'ACTIVE', currentCycleWeek: 3, directWeek: { cycleWeek: 3, openedAt: NOW.toISOString(), dueAt: '2026-12-18T05:00:00Z' } });
  pod.members[0].hasReceivedPayout = true;
  // ana was paid in week 1, missed week 2 (to ben); week 3's payment to cy is open.
  payment(pod, 'ana', 'ben', 2, { late: true, defaultId: 'dflt_ana' });
  payment(pod, 'ana', 'cy', 3);
  memberRemoved(pod, pod.members[0], 'dflt_ana', NOW);
  pod.members = pod.members.filter(m => m.userId !== 'ana');

  await safetyNetTick(NOW);
  assert.equal(safetyNetPayoutCollection.get().length, 2, 'weeks 2 and 3');
  assert.deepEqual(s.owedAdded, [{ defaultId: 'dflt_ana', amountUsd: 10 }], 'week 3 is added to the default');
  assert.equal(owedBy('ana'), 20, 'the automatic charge was declined');
  assert.ok(s.notices.some(x => x.userId === 'ana' && /couldn't collect/.test(x.title)));

  // Week 4 opens: ana's payment to dee is opened and covered too.
  pod.currentCycleWeek = 4;
  pod.directWeek = { cycleWeek: 4, openedAt: NOW.toISOString(), dueAt: '2026-12-25T05:00:00Z' };
  await safetyNetTick(new Date(NOW.getTime() + 60_000));
  const week4 = safetyNetPayoutCollection.get().find(p => p.cycleWeek === 4);
  assert.equal(week4?.recipientUserId, 'dee');
  assert.equal(owedBy('ana'), 30);
  // Pay now tries again (still declined here) and reports it.
  const retry = await chargeRepayment(s.users[0], 'MEMBER', NOW);
  assert.equal(retry?.status, 'FAILED');
  assert.equal(retry?.amountUsd, 30);
});

test('payouts: a refusal gets a new key, an unclear error keeps it and goes to review after a day', async () => {
  const s = setup({ transfer: 'unclear' });
  s.addUser('ana'); s.addUser('ben');
  s.accounts.set('ben', 'acct_ben');
  const pod = s.addPod(['ana', 'ben', 'cy'], { status: 'ACTIVE', currentCycleWeek: 2, directWeek: { cycleWeek: 2, openedAt: NOW.toISOString(), dueAt: '2026-12-18T05:00:00Z' } });
  payment(pod, 'cy', 'ben', 1, { late: true, defaultId: 'd1' });
  memberRemoved(pod, pod.members[2], 'd1', NOW);
  pod.members = pod.members.filter(m => m.userId !== 'cy');
  await safetyNetTick(NOW);
  const po = safetyNetPayoutCollection.get()[0];
  assert.equal(po.status, 'PROCESSING');
  assert.equal(po.transferKey, `${po.id}_1`);
  await safetyNetTick(new Date(NOW.getTime() + 15 * 60_000));
  assert.equal(po.transferKey, `${po.id}_1`, 'same key after an unclear error');
  await safetyNetTick(new Date(NOW.getTime() + KEY_REUSE_WINDOW_MS + 60 * 60_000));
  assert.equal(po.status, 'NEEDS_REVIEW');
  assert.ok(s.adminAlerts.some(a => /needs review/.test(a)));

  // An admin retries with a new key; Stripe refuses (balance low) and it waits an hour.
  adminPayoutAction(s.users[0], po.id, 'RETRY', {}, NOW);
  s.state.transfer = 'refuse';
  const later = new Date(NOW.getTime() + 2 * KEY_REUSE_WINDOW_MS);
  await safetyNetTick(later);
  assert.equal(po.transferKey, `${po.id}_3`);
  s.state.transfer = 'ok';
  await safetyNetTick(new Date(later.getTime() + 61 * 60_000));
  assert.equal(po.status, 'PAID');
});

test('a recipient without a payout account is reminded every 3 days until it is ready', async () => {
  const s = setup();
  s.addUser('ana'); s.addUser('ben');
  const pod = s.addPod(['ana', 'ben', 'cy'], { status: 'ACTIVE', currentCycleWeek: 2, directWeek: { cycleWeek: 2, openedAt: NOW.toISOString(), dueAt: '2026-12-18T05:00:00Z' } });
  payment(pod, 'cy', 'ben', 1, { late: true, defaultId: 'd1' });
  memberRemoved(pod, pod.members[2], 'd1', NOW);
  pod.members = pod.members.filter(m => m.userId !== 'cy');
  const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);
  const reminders = () => s.emails.filter(e => e.to === 'ben' && e.kind === 'safety_net_payout_waiting').length;

  await safetyNetTick(NOW);
  assert.equal(reminders(), 1, 'emailed straight away');
  assert.ok(s.notices.some(x => x.userId === 'ben' && /owes you \$9\.00/.test(x.title)), 'and told in the app');
  await safetyNetTick(at(24));
  await safetyNetTick(at(71));
  assert.equal(reminders(), 1, 'not again within 3 days');
  await safetyNetTick(at(72));
  assert.equal(reminders(), 2, 'again after 3 days');
  await safetyNetTick(at(144));
  assert.equal(reminders(), 3, 'and every 3 days after that: no deadline');

  s.accounts.set('ben', 'acct_ben');
  const r = await safetyNetTick(at(145));
  assert.equal(r.paid, 1, 'paid as soon as the account is ready');
  await safetyNetTick(at(300));
  assert.equal(reminders(), 3, 'no reminders once paid');
});

test('a low Stripe balance: admins are told, and the payout keeps retrying instead of going to review', async () => {
  const s = setup({ transfer: 'lowBalance' });
  s.addUser('ana'); s.addUser('ben');
  s.accounts.set('ben', 'acct_ben');
  const pod = s.addPod(['ana', 'ben', 'cy'], { status: 'ACTIVE', currentCycleWeek: 2, directWeek: { cycleWeek: 2, openedAt: NOW.toISOString(), dueAt: '2026-12-18T05:00:00Z' } });
  payment(pod, 'cy', 'ben', 1, { late: true, defaultId: 'd1' });
  memberRemoved(pod, pod.members[2], 'd1', NOW);
  pod.members = pod.members.filter(m => m.userId !== 'cy');
  const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000 + 60_000);
  for (let h = 0; h < 6; h++) await safetyNetTick(at(h));
  const po = safetyNetPayoutCollection.get()[0];
  assert.equal(po.status, 'PROCESSING', 'still retrying after 6 refusals');
  assert.equal(po.transferKey, `${po.id}_7`, 'each try gets a new key: nothing moved');
  assert.equal(s.adminAlerts.filter(a => /Stripe balance too low/.test(a)).length, 1, 'one alert a day, not one per try');
  assert.ok(!s.adminAlerts.some(a => /refused by Stripe/.test(a)));
  s.state.transfer = 'ok';
  await safetyNetTick(at(7));
  assert.equal(po.status, 'PAID');
});

test('a withheld payout is never sent, and the payer is not charged for it', async () => {
  const s = setup();
  s.addUser('ana'); s.addUser('ben');
  const pod = s.addPod(['ana', 'ben', 'cy'], { status: 'ACTIVE', currentCycleWeek: 2, directWeek: { cycleWeek: 2, openedAt: NOW.toISOString(), dueAt: '2026-12-18T05:00:00Z' } });
  payment(pod, 'cy', 'ben', 1, { late: true, defaultId: 'd1' });
  memberRemoved(pod, pod.members[2], 'd1', NOW);
  pod.members = pod.members.filter(m => m.userId !== 'cy');
  await safetyNetTick(NOW);
  const po = safetyNetPayoutCollection.get()[0];
  assert.throws(() => adminPayoutAction(s.users[0], po.id, 'WITHHOLD', {}, NOW), /why/);
  adminPayoutAction(s.users[0], po.id, 'WITHHOLD', { reason: 'Members arranged the miss' }, NOW);
  s.accounts.set('ben', 'acct_ben');
  await safetyNetTick(new Date(NOW.getTime() + 60_000));
  assert.equal(s.transfers.length, 0);
  assert.equal(owedBy('cy'), 0);
});

test('admins are alerted when the safety net runs low', async () => {
  const s = setup();
  s.addUser('ana');
  s.addPod(['ana', 'ben', 'cy', 'dee'], { status: 'ACTIVE', depositTier: 50 });
  await safetyNetTick(NOW);
  assert.ok(s.adminAlerts.some(a => /running low/.test(a)), 'worst case is $135, the balance $0');
  addMoney(s.users[0], 'SEED', 200, '', NOW);
  s.adminAlerts.length = 0;
  await safetyNetTick(new Date(NOW.getTime() + 60_000));
  assert.equal(s.adminAlerts.length, 0);
  assert.throws(() => addMoney(s.users[0], 'ADJUSTMENT', -10, '', NOW), /why/);
});

test('safety-net pods no longer accrue the per-payment 5%: only the recipient\'s 10%', () => {
  const s = setup();
  s.addUser('ana'); s.addUser('ben');
  const sn = s.addPod(['ana', 'ben'], { status: 'ACTIVE' });
  const old = s.addPod(['ana', 'ben'], { status: 'ACTIVE', directPayFeeModel: 'PER_PAYMENT' });
  accrueFees(payment(sn, 'ana', 'ben', 1, { status: 'CONFIRMED' }), NOW);
  accrueFees(payment(old, 'ana', 'ben', 1, { status: 'CONFIRMED' }), NOW);
  const kinds = directPayFeeCollection.get().map(f => `${f.podId}:${f.kind}`).sort();
  assert.deepEqual(kinds, [`${old.id}:PAYMENT`, `${old.id}:PAYOUT`, `${sn.id}:PAYOUT`].sort());
});
