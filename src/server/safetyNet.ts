// The Direct Pay safety net (SAFETY_NET_SPEC.md).
//
// Pods on the SAFETY_NET fee model:
//
//   each week ends        every payer owes the 5% safety-net fee on that week's
//                         payment ($0.50 on $10), on the Friday fee bill right
//                         after the Thursday deadline: never in advance
//   payout week ends      the recipient owes the 10% platform fee on what members
//                         confirmed
//
// All of it is billed by directPayFees.ts (Fridays, card bundling, retries).
//   a payment is missed   48h after the deadline the payer is removed and
//                         MutualPool pays the recipient D - 10% from the safety
//                         net, through Stripe Connect. If the payer had already
//                         been paid, every later week they would have paid is
//                         covered the same way.
//   the payer then owes   D per covered payment, to MutualPool. Their fee card or
//                         bank is charged automatically each time a payment is
//                         covered; they can also tap Pay now.
//
// The safety net is one fund owned by MutualPool and shared by every Direct
// Pay pod. It is not a separate bank account: the fees land in MutualPool's
// Stripe balance and payouts are transfers from it. The ledger here is the
// record of what belongs to the safety net; each pod is shown its own share.
// Payouts never wait for the balance: coverage is "automatic and in full", so
// admins are alerted when the balance runs low or goes negative.
//
// Payouts follow the shift-pay rules (shiftPayouts.ts): one Stripe idempotency
// key per attempt, reused after an unclear failure (so Stripe can't pay twice),
// replaced only after a clear refusal; anything still unclear after a day goes
// to an admin.

import crypto from 'crypto';
import { FEES } from '../lib/legal';
import { MAX_POD_SIZE } from '../types';
import type {
  DirectPayment, DirectPayFee, DirectPayFeeModel, FeeBillingMethod, NotificationType, Pod, PodMembership,
  SafetyNetCharge, SafetyNetEntry, SafetyNetPayout, SafetyNetSettings, User,
} from '../types';
import { isDirectPod, directPayCollection, addPaymentFor } from './directPay';
import { directPayFeesEnabled, hasFeeBilling, STRIPE_MIN_CHARGE_USD, directPayFeeCollection, addSafetyNetFee } from './directPayFees';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const SAFETY_NET_RATE = FEES.depositFeeRate;
export const PLATFORM_FEE_RATE = FEES.payoutFeeRate;
/** Suggested starting balance (SAFETY_NET_SPEC.md, decision b). */
export const SUGGESTED_SEED_USD = 1000;
/** How often a recipient is reminded to set up their payout account. */
export const PAYOUT_REMINDER_MS = 3 * DAY_MS;
/** Stripe keeps idempotency keys for 24 hours; after that an unclear payout goes to an admin. */
export const KEY_REUSE_WINDOW_MS = DAY_MS;
const UNCLEAR_RETRY_MS = 10 * 60 * 1000;
const REFUSAL_RETRY_MS = HOUR_MS;
const MAX_REFUSALS = 3;
const LOW_BALANCE_REPEAT_MS = DAY_MS;

const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;
const newId = (prefix: string) => `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

export class SafetyNetError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// State (persisted as safetyNetCharges, safetyNetPayouts, safetyNetLedger,
// safetyNetSettings)
// ---------------------------------------------------------------------------

let charges: SafetyNetCharge[] = [];
let payouts: SafetyNetPayout[] = [];
let ledger: SafetyNetEntry[] = [];
let settings: SafetyNetSettings[] = [];

const collection = <T>(get: () => T[], set: (docs: T[]) => void) => ({ get, set: (docs: T[]) => set(Array.isArray(docs) ? docs : []) });
export const safetyNetChargeCollection = collection(() => charges, d => { charges = d; });
export const safetyNetPayoutCollection = collection(() => payouts, d => { payouts = d; });
export const safetyNetLedgerCollection = collection(() => ledger, d => { ledger = d; });
export const safetyNetSettingsCollection = collection(() => settings, d => { settings = d; });

function currentSettings(): SafetyNetSettings {
  let s = settings.find(x => x && x.id === 'settings');
  if (!s) {
    s = { id: 'settings', lowBalanceAlertUsd: 0 };
    settings = [s];
  }
  return s;
}

// ---------------------------------------------------------------------------
// Dependencies (wired in server.ts)
// ---------------------------------------------------------------------------

export interface SafetyNetDeps {
  users: () => User[];
  pods: () => Pod[];
  audit: (podId: string | undefined, userId: string, userName: string, action: string, message: string, meta?: Record<string, unknown>) => void;
  notify: (userId: string, pod: Pod | null, type: NotificationType, title: string, message: string, metadata?: Record<string, unknown>) => void;
  email: (user: User | undefined, kind: string, subject: string, text: string) => void;
  chat: (pod: Pod, content: string, metadata?: Record<string, unknown>) => void;
  notifyAdmins: (title: string, message: string, metadata?: Record<string, unknown>) => void;
  incident: (code: string, message: string, meta?: Record<string, unknown>) => void;
  /** Charges the member's fee payment method through Stripe (off-session). */
  charge: (req: { user: User; billing: FeeBillingMethod; amountUsd: number; chargeId: string; description: string; metadata: Record<string, string> }) => Promise<{ id: string; status: string }>;
  /** Moves money from MutualPool's Stripe balance to a member's connected account. */
  transfer: (req: { destinationAccountId: string; amountUsd: number; idempotencyKey: string; description: string; metadata: Record<string, string> }) => Promise<{ id: string }>;
  /** The member's Stripe Connect account id when it can receive transfers, else null. */
  payoutAccount: (user: User) => string | null;
  /** A covered payment beyond the first missed week adds to the member's default. */
  addOwed: (defaultId: string, amountUsd: number, ref: string) => void;
  /** A repayment arrived: settle that much of the member's missed-payment defaults. */
  applyRepayment: (userId: string, amountUsd: number, ref: string) => void;
  persist: () => void;
  /** Makes the state durable before Stripe is asked to move money. */
  persistNow: () => Promise<boolean>;
}

let deps: SafetyNetDeps | null = null;
export function initSafetyNet(d: SafetyNetDeps): void { deps = d; }
function need(): SafetyNetDeps {
  if (!deps) throw new Error('safetyNet not initialised');
  return deps;
}
const userById = (id: string) => need().users().find(u => u && u.id === id);
const podById = (id: string) => need().pods().find(p => p && p.id === id) || null;

// ---------------------------------------------------------------------------
// Fee model and amounts
// ---------------------------------------------------------------------------

/**
 * The pod's fee model. Pods from before the safety net have none recorded:
 * those already running keep PER_PAYMENT (the terms they joined under), and
 * those still forming switch to SAFETY_NET.
 */
export function feeModelOf(pod?: Pod | null): DirectPayFeeModel | null {
  if (!pod || !isDirectPod(pod)) return null;
  if (!pod.directPayFeeModel) pod.directPayFeeModel = pod.status === 'FORMING' ? 'SAFETY_NET' : 'PER_PAYMENT';
  return pod.directPayFeeModel;
}

export function usesSafetyNet(pod?: Pod | null): boolean {
  return feeModelOf(pod) === 'SAFETY_NET';
}

/** One member's safety-net fees over the whole pod: 5% of each of the payments they will make. */
export function safetyNetFeeFor(pod: Pick<Pod, 'depositTier' | 'sizeTier'>, memberCount?: number): { payments: number; amountUsd: number; depositUsd: number } {
  const members = Math.max(2, Math.min(memberCount ?? (Number(pod.sizeTier) || 2), MAX_POD_SIZE));
  const depositUsd = Number(pod.depositTier) || 0;
  const payments = members - 1;
  return { payments, depositUsd, amountUsd: round2(depositUsd * SAFETY_NET_RATE * payments) };
}

/** The net amount the safety net pays for one missed payment of `grossUsd`. */
export function coverageFor(grossUsd: number): { grossUsd: number; platformFeeUsd: number; netUsd: number } {
  const gross = round2(grossUsd);
  const platformFeeUsd = round2(gross * PLATFORM_FEE_RATE);
  return { grossUsd: gross, platformFeeUsd, netUsd: round2(gross - platformFeeUsd) };
}

// ---------------------------------------------------------------------------
// Ledger
// ---------------------------------------------------------------------------

function record(kind: SafetyNetEntry['kind'], amountUsd: number, extra: Omit<Partial<SafetyNetEntry>, 'id' | 'kind' | 'amountUsd' | 'at'> = {}, now = new Date()): SafetyNetEntry {
  const e: SafetyNetEntry = { id: newId('sne'), kind, amountUsd: round2(amountUsd), at: now.toISOString(), ...extra };
  ledger.push(e);
  return e;
}

export function balanceUsd(): number {
  return round2(ledger.reduce((s, e) => s + (Number(e.amountUsd) || 0), 0));
}

/** One pod's share of the safety net: what its members paid in and what it used. */
export function podShare(podId: string) {
  const mine = ledger.filter(e => e.podId === podId);
  const sum = (kind: SafetyNetEntry['kind']) => round2(mine.filter(e => e.kind === kind).reduce((s, e) => s + e.amountUsd, 0));
  const contributedUsd = round2(sum('FEE_IN') + sum('REFUND'));
  const usedUsd = round2(-sum('PAYOUT')) + 0; // + 0 turns -0 into 0
  const recoveredUsd = sum('RECOVERY');
  return { contributedUsd, usedUsd, recoveredUsd };
}

// ---------------------------------------------------------------------------
// Charges (safety-net fees and repayments)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// The safety-net fee: 5% of each payment, billed the Friday after it
// (DirectPayFee kind SAFETY_NET, billed by directPayFees.ts on Fridays)
// ---------------------------------------------------------------------------

const weeklyFeeId = (paymentId: string) => `fee_${paymentId}_SAFETY_NET`;
export const weeklyFeeUsd = (amountUsd: number) => round2(amountUsd * SAFETY_NET_RATE);

function safetyNetFees(): DirectPayFee[] {
  return directPayFeeCollection.get().filter(f => f && f.kind === 'SAFETY_NET');
}

/**
 * Accrues safety-net fees. Idempotent; runs every tick.
 *  - each payment owes 5% from its payer once its deadline has passed (or it
 *    was marked paid), so it's billed on the Friday after the member paid:
 *    for a week the safety net covered, never in advance. A missed payment
 *    still owes it;
 *  - a fee whose payment was cancelled before it was billed is waived.
 * Returns how many fees changed.
 */
export function accrueSafetyNetFees(now: Date = new Date()): number {
  if (!deps || !directPayFeesEnabled()) return 0;
  const d = need();
  const nowIso = now.toISOString();
  const all = directPayFeeCollection.get();
  const existing = new Set(all.map(f => f.id));
  const payments = directPayCollection.get();
  const paymentIds = new Set(payments.map(p => p.id));
  const pods = new Map(d.pods().filter(Boolean).map(p => [p.id, p]));
  let changed = 0;
  for (const p of payments) {
    const pod = pods.get(p.podId);
    if (!pod || pod.reviewSample || !usesSafetyNet(pod) || pod.status === 'FORMING') continue;
    // App-store reviewer and sample members are never billed.
    const payer = d.users().find(u => u?.id === p.payerUserId);
    if (payer?.reviewAccount || payer?.reviewSample) continue;
    const id = weeklyFeeId(p.id);
    if (existing.has(id)) continue;
    // Still open and before its deadline: billed after the week, not before.
    if (p.status === 'DUE' && !p.late && now.getTime() < new Date(p.dueAt).getTime()) continue;
    const fee = addSafetyNetFee({
      id, userId: p.payerUserId, userName: p.payerName, podId: pod.id, podName: pod.name, cycleWeek: p.cycleWeek,
      paymentId: p.id, baseUsd: p.amountUsd, amountUsd: weeklyFeeUsd(p.amountUsd),
    }, now);
    if (fee) { existing.add(id); changed += 1; }
  }
  for (const f of all) {
    if (!f || f.kind !== 'SAFETY_NET' || f.status !== 'UNBILLED' || paymentIds.has(f.paymentId)) continue;
    f.status = 'WAIVED';
    f.waivedReason = 'The payment was cancelled';
    f.updatedAt = nowIso;
    changed += 1;
  }
  return changed;
}

/** Ledger: safety-net fees billed and paid go into the safety net (directPayFees.ts hook). */
export function safetyNetFeesPaid(fees: DirectPayFee[], now: Date = new Date()): void {
  for (const f of fees) {
    if (f.kind !== 'SAFETY_NET' || feeNetInUsd(f.id) > 0.005) continue;
    record('FEE_IN', f.amountUsd, { podId: f.podId, userId: f.userId, ref: f.id }, now);
  }
}

/** Ledger: a paid fee bill was returned by the bank; it's billed again later. */
export function safetyNetFeesReturned(fees: DirectPayFee[], now: Date = new Date()): void {
  for (const f of fees) {
    const net = feeNetInUsd(f.id);
    if (net > 0.005) record('ADJUSTMENT', -net, { podId: f.podId, userId: f.userId, ref: f.id, note: 'Returned: safety-net fee payment returned by the bank' }, now);
  }
}

function feeNetInUsd(feeId: string): number {
  return round2(ledger.filter(e => e.ref === feeId && (e.kind === 'FEE_IN' || (e.kind === 'ADJUSTMENT' && e.note?.startsWith('Returned')))).reduce((t, e) => t + e.amountUsd, 0));
}

/** What the member has paid and owes in safety-net fees for a pod. */
function myFeesIn(podId: string, userId: string) {
  const mine = safetyNetFees().filter(f => f.podId === podId && f.userId === userId);
  const sum = (list: DirectPayFee[]) => round2(list.reduce((t, f) => t + f.amountUsd, 0));
  return {
    paidUsd: sum(mine.filter(f => f.status === 'PAID')),
    dueUsd: sum(mine.filter(f => f.status === 'UNBILLED' || f.status === 'BILLING')),
  };
}

function chargeCount(userId: string): number {
  return charges.filter(c => c.kind === 'REPAYMENT' && c.userId === userId).length;
}

async function runCharge(c: SafetyNetCharge, user: User, description: string): Promise<SafetyNetCharge> {
  const d = need();
  const billing = user.feeBilling!;
  charges.push(c);
  // The record must be durable before Stripe is asked to charge.
  if (!(await d.persistNow())) {
    charges = charges.filter(x => x.id !== c.id);
    throw new SafetyNetError(503, 'BILLING_UNAVAILABLE', 'Payments are temporarily unavailable. Nothing was charged; please try again shortly.');
  }
  try {
    const r = await d.charge({
      user, billing, amountUsd: c.amountUsd, chargeId: c.id, description,
      metadata: { kind: 'safety_net', chargeId: c.id, chargeKind: c.kind, userId: user.id },
    });
    c.stripePaymentIntentId = r.id;
    c.updatedAt = new Date().toISOString();
    if (r.status === 'succeeded') settle(c, 'SUCCEEDED', undefined, new Date());
    else if (r.status === 'canceled' || r.status === 'requires_payment_method' || r.status === 'requires_action') settle(c, 'FAILED', r.status === 'requires_action' ? 'Your bank or card asked for extra confirmation. Try another card or a bank account.' : `Stripe status ${r.status}`, new Date());
    // 'processing' (bank payments): settled by the webhook in a few business days.
  } catch (err: any) {
    const piId = err?.raw?.payment_intent?.id || err?.payment_intent?.id;
    if (piId) c.stripePaymentIntentId = piId;
    const message = String(err?.message || err).slice(0, 300);
    const definitelyRejected = ['StripeCardError', 'StripeInvalidRequestError', 'StripePermissionError', 'StripeAuthenticationError'].includes(err?.type)
      || (typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 500 && err.statusCode !== 408 && err.statusCode !== 429);
    if (definitelyRejected) {
      settle(c, 'FAILED', message, new Date());
    } else {
      c.status = 'NEEDS_REVIEW';
      c.failureReason = message;
      c.updatedAt = new Date().toISOString();
      d.incident('safety_net_charge_needs_review', `Safety-net ${c.kind.toLowerCase()} charge ${c.id} for ${user.displayName} (${money(c.amountUsd)}) got an unclear Stripe error: ${message}`, { chargeId: c.id });
      d.notifyAdmins('Safety-net charge needs review', `Stripe didn't confirm the ${money(c.amountUsd)} repayment charge for ${user.displayName}. Check it in Stripe and resolve it in Admin Ops.`, { chargeId: c.id });
    }
  }
  d.audit(c.podId, user.id, user.displayName, 'SAFETY_NET_REPAYMENT_CHARGED',
    `Repayment of missed payments covered by the safety net: ${money(c.amountUsd)} to ${billing.kind === 'BANK' ? 'bank' : 'card'} ••••${billing.last4 || '????'}: ${c.status}.`,
    { chargeId: c.id, amountUsd: c.amountUsd, status: c.status, paymentIntentId: c.stripePaymentIntentId, trigger: c.trigger });
  d.persist();
  return c;
}

function settle(c: SafetyNetCharge, outcome: 'SUCCEEDED' | 'FAILED', reason: string | undefined, now: Date): void {
  const d = need();
  const user = userById(c.userId);
  const nowIso = now.toISOString();
  if (outcome === 'SUCCEEDED') {
    if (c.status === 'SUCCEEDED') return;
    c.status = 'SUCCEEDED';
    c.settledAt = nowIso;
    c.updatedAt = nowIso;
    delete c.failureReason;
    record('RECOVERY', c.amountUsd, { userId: c.userId, ref: c.id }, now);
    d.applyRepayment(c.userId, c.amountUsd, c.id);
    if (user) d.notify(user.id, null, 'STATUS_CHANGE', `Thanks: ${money(c.amountUsd)} repaid`,
      `You repaid ${money(c.amountUsd)} that MutualPool's safety net paid for your missed payments.${owedBy(user.id) <= 0.005 ? ' You owe nothing now.' : ` You still owe ${money(owedBy(user.id))}.`}`, { chargeId: c.id });
    return;
  }
  if (c.status === 'FAILED') return;
  const wasSucceeded = c.status === 'SUCCEEDED';
  c.status = 'FAILED';
  c.failureReason = (reason || 'Declined').slice(0, 300);
  c.updatedAt = nowIso;
  if (wasSucceeded) {
    // A bank payment returned after it had cleared: undo it.
    record('ADJUSTMENT', -c.amountUsd, { userId: c.userId, ref: c.id, note: 'Repayment returned by the bank' }, now);
    d.notifyAdmins('Safety-net repayment returned', `${c.userName}'s ${money(c.amountUsd)} repayment was returned after it cleared. Review the member in Admin Ops.`, { chargeId: c.id });
  }
  if (!user) return;
  d.notify(user.id, null, 'PAYMENT_FAILED', 'We couldn\'t collect what you owe',
    `We couldn't charge ${money(c.amountUsd)} for the missed payments MutualPool's safety net covered: ${c.failureReason} Update your card or bank in "How you pay and get paid" and tap Pay now. Your account stays restricted until it's repaid.`,
    { chargeId: c.id });
}

/** Stripe webhook for a safety-net charge. True when handled (or not ours). */
export function settleCharge(paymentIntentId: string, outcome: 'SUCCEEDED' | 'FAILED', reason?: string, now: Date = new Date()): boolean {
  const c = charges.find(x => x.stripePaymentIntentId === paymentIntentId);
  if (!c) return true;
  settle(c, outcome, reason, now);
  need().persist();
  return true;
}

export function isSafetyNetCharge(paymentIntentId: string): boolean {
  return charges.some(c => c.stripePaymentIntentId === paymentIntentId);
}

/** A charge was refunded or disputed at Stripe. Our own refunds are already recorded. */
export function chargeReversed(paymentIntentId: string, eventType: string, amountUsd: number, reason?: string): boolean {
  const c = charges.find(x => x.stripePaymentIntentId === paymentIntentId);
  if (!c) return true;
  if (eventType === 'charge.refunded' && amountUsd <= c.refundedUsd + 0.005) return true;
  need().notifyAdmins(eventType === 'charge.refunded' ? 'Safety-net charge refunded outside MutualPool' : 'Safety-net charge disputed',
    `${c.userName}'s ${money(c.amountUsd)} repayment was ${eventType === 'charge.refunded' ? 'refunded in Stripe' : 'disputed'}${reason ? ` (${reason})` : ''}. Record an adjustment in Admin Ops if the safety net should change.`,
    { chargeId: c.id });
  return true;
}

/** An admin settles a charge Stripe didn't confirm, after checking the Stripe dashboard. */
export function resolveCharge(chargeId: string, outcome: unknown, now: Date = new Date()): SafetyNetCharge {
  const c = charges.find(x => x.id === chargeId);
  if (!c) throw new SafetyNetError(404, 'CHARGE_NOT_FOUND', 'Charge not found.');
  if (c.status !== 'NEEDS_REVIEW') throw new SafetyNetError(409, 'NOT_IN_REVIEW', `This charge is ${c.status.toLowerCase()}.`);
  if (outcome !== 'SUCCEEDED' && outcome !== 'FAILED') throw new SafetyNetError(400, 'INVALID_OUTCOME', 'outcome must be SUCCEEDED or FAILED.');
  c.status = 'PROCESSING';
  settle(c, outcome, outcome === 'FAILED' ? 'Not charged (confirmed by MutualPool)' : undefined, now);
  need().persist();
  return c;
}

// ---------------------------------------------------------------------------
// What a member owes the safety net, and repayments
// ---------------------------------------------------------------------------

/** Covered payments (not withheld) minus what the member has repaid. */
export function owedBy(userId: string): number {
  const covered = payouts.filter(p => p.payerUserId === userId && p.status !== 'WITHHELD').reduce((s, p) => s + p.grossUsd, 0);
  const repaid = charges.filter(c => c.kind === 'REPAYMENT' && c.userId === userId && c.status === 'SUCCEEDED').reduce((s, c) => s + c.amountUsd, 0);
  return round2(Math.max(0, covered - repaid));
}

function repaymentInFlight(userId: string): boolean {
  return charges.some(c => c.kind === 'REPAYMENT' && c.userId === userId && (c.status === 'PROCESSING' || c.status === 'NEEDS_REVIEW'));
}

/** Charges what the member owes the safety net to their fee payment method. */
export async function chargeRepayment(user: User, trigger: 'AUTO' | 'MEMBER', now: Date = new Date()): Promise<SafetyNetCharge | null> {
  const owed = owedBy(user.id);
  if (owed <= 0.005) {
    if (trigger === 'MEMBER') throw new SafetyNetError(400, 'NOTHING_OWED', 'You don\'t owe the safety net anything.');
    return null;
  }
  if (repaymentInFlight(user.id)) {
    if (trigger === 'MEMBER') throw new SafetyNetError(409, 'CHARGE_IN_PROGRESS', 'A repayment is already processing. Bank payments usually settle within a few days.');
    return null;
  }
  if (owed < STRIPE_MIN_CHARGE_USD) {
    if (trigger === 'MEMBER') throw new SafetyNetError(400, 'BELOW_MINIMUM', `You owe ${money(owed)}, below the smallest amount we can charge. Contact support to settle it.`);
    return null;
  }
  if (!hasFeeBilling(user)) {
    if (trigger === 'MEMBER') throw new SafetyNetError(400, 'NO_FEE_METHOD', 'Add a card or bank in "How you pay and get paid" first.');
    return null;
  }
  const nowIso = now.toISOString();
  const c: SafetyNetCharge = {
    id: `snrep_${user.id}_${chargeCount(user.id) + 1}`,
    kind: 'REPAYMENT', userId: user.id, userName: user.displayName, amountUsd: owed, refundedUsd: 0,
    method: user.feeBilling!.kind, last4: user.feeBilling!.last4, status: 'PROCESSING', trigger,
    createdAt: nowIso, updatedAt: nowIso,
  };
  return runCharge(c, user, 'MutualPool: repayment of missed pod payments covered by the safety net');
}

// ---------------------------------------------------------------------------
// Coverage
// ---------------------------------------------------------------------------

/**
 * A member of a safety-net pod was removed for a missed payment (call before
 * they leave the rotation). If they hadn't been paid yet, their other open
 * payments are cancelled: the pod just gets smaller. If they had, every later
 * week is covered by the safety net and owed by them.
 */
export function memberRemoved(pod: Pod, member: PodMembership, defaultId: string, now: Date = new Date()): { cancelledWeeks: number[] } {
  if (!usesSafetyNet(pod)) return { cancelledWeeks: [] };
  const paidOut = Boolean(member.hasReceivedPayout);
  const list = pod.safetyNetDefaulters || (pod.safetyNetDefaulters = []);
  if (!list.some(x => x.userId === member.userId)) {
    list.push({ userId: member.userId, displayName: member.displayName, paidOut, removedAt: now.toISOString(), removedInWeek: pod.currentCycleWeek || 1, defaultId });
  }
  if (!paidOut) {
    const all = directPayCollection.get();
    const cancel = all.filter(p => p.podId === pod.id && p.payerUserId === member.userId && p.status === 'DUE' && !p.late && !p.defaultId);
    if (cancel.length) {
      directPayCollection.set(all.filter(p => !cancel.includes(p)));
      need().audit(pod.id, 'SYSTEM', 'MutualPool Safety Net', 'DIRECT_PAY_PAYMENT_CANCELLED',
        `${member.displayName} was removed before their payout, so their ${cancel.length} open payment(s) (week ${cancel.map(p => p.cycleWeek).join(', ')}) were cancelled.`, { userId: member.userId });
    }
    return { cancelledWeeks: cancel.map(p => p.cycleWeek) };
  }
  return { cancelledWeeks: [] };
}

function cover(pod: Pod, p: DirectPayment, now: Date): SafetyNetPayout | null {
  const d = need();
  const id = `snpay_${p.id}`;
  if (payouts.some(x => x.id === id)) return null;
  const defaulter = (pod.safetyNetDefaulters || []).find(x => x.userId === p.payerUserId);
  const amounts = coverageFor(p.amountUsd);
  const nowIso = now.toISOString();
  const payout: SafetyNetPayout = {
    id, podId: pod.id, podName: pod.name, cycleWeek: p.cycleWeek, paymentId: p.id,
    recipientUserId: p.recipientUserId, recipientName: p.recipientName,
    payerUserId: p.payerUserId, payerName: p.payerName,
    defaultId: p.defaultId || defaulter?.defaultId,
    ...amounts, status: 'AWAITING_ACCOUNT', transferKey: `${id}_1`, attempts: 0,
    createdAt: nowIso, updatedAt: nowIso,
  };
  payouts.push(payout);
  p.status = 'COVERED';
  p.late = true;
  p.lateAt = p.lateAt || nowIso;
  p.safetyNetPayoutId = id;
  p.coveredAt = nowIso;
  p.updatedAt = nowIso;
  // The first missed week is already on the member's default; later weeks add to it.
  if (!p.defaultId && payout.defaultId) d.addOwed(payout.defaultId, amounts.grossUsd, id);
  d.notify(p.recipientUserId, pod, 'PAYOUT_READY', `The safety net is paying you ${money(amounts.netUsd)}`,
    `${p.payerName} missed their week ${p.cycleWeek} payment in "${pod.name}", so MutualPool's safety net is paying you ${money(amounts.netUsd)} (${money(amounts.grossUsd)} less the ${Math.round(PLATFORM_FEE_RATE * 100)}% platform fee).`, { payoutId: id, podId: pod.id });
  d.chat(pod, `${p.payerName}'s week ${p.cycleWeek} payment to ${p.recipientName} was missed, so MutualPool's safety net is paying ${p.recipientName} instead.`, { kind: 'safety_net_covered', cycleWeek: p.cycleWeek });
  d.audit(pod.id, 'SYSTEM', 'MutualPool Safety Net', 'SAFETY_NET_COVERED',
    `Safety net covers ${p.payerName}'s week ${p.cycleWeek} payment of ${money(amounts.grossUsd)} to ${p.recipientName}: pays ${money(amounts.netUsd)} after the platform fee. ${p.payerName} owes ${money(amounts.grossUsd)} to MutualPool.`,
    { payoutId: id, paymentId: p.id, grossUsd: amounts.grossUsd, netUsd: amounts.netUsd, payerUserId: p.payerUserId });
  return payout;
}

/** Finds missed payments in safety-net pods and covers them. Returns the payers who now owe more. */
function coverMissed(now: Date): Set<string> {
  const owing = new Set<string>();
  const payments = directPayCollection.get();
  for (const pod of need().pods()) {
    if (!pod || !usesSafetyNet(pod) || !(pod.safetyNetDefaulters || []).length) continue;
    const defaulters = pod.safetyNetDefaulters!;
    // A member who had been paid still owes every later week: open their payment for this week.
    const week = pod.directWeek?.cycleWeek;
    if (pod.status === 'ACTIVE' && week) {
      for (const x of defaulters) {
        if (!x.paidOut || week <= x.removedInWeek) continue;
        if (payments.some(p => p.podId === pod.id && p.cycleWeek === week && p.payerUserId === x.userId)) continue;
        addPaymentFor(pod, week, { userId: x.userId, displayName: x.displayName }, now);
      }
    }
    for (const p of directPayCollection.get()) {
      if (p.podId !== pod.id || p.status !== 'DUE') continue;
      const x = defaulters.find(y => y.userId === p.payerUserId);
      if (!x || pod.members.some(m => m && m.userId === p.payerUserId)) continue;
      if (!p.defaultId && !x.paidOut) continue;
      if (cover(pod, p, now)) owing.add(p.payerUserId);
    }
  }
  return owing;
}

// ---------------------------------------------------------------------------
// Payouts
// ---------------------------------------------------------------------------

function remindRecipient(po: SafetyNetPayout, now: Date): void {
  const d = need();
  if (po.lastReminderAt && now.getTime() - new Date(po.lastReminderAt).getTime() < PAYOUT_REMINDER_MS) return;
  po.lastReminderAt = now.toISOString();
  po.updatedAt = po.lastReminderAt;
  const waiting = round2(payouts.filter(x => x.recipientUserId === po.recipientUserId && x.status === 'AWAITING_ACCOUNT').reduce((s, x) => s + x.netUsd, 0));
  const user = userById(po.recipientUserId);
  d.notify(po.recipientUserId, podById(po.podId), 'PAYOUT_READY', `MutualPool owes you ${money(waiting)}`,
    `The safety net is holding ${money(waiting)} for you (missed payments in your pod). Set up your Stripe payout account in "How you pay and get paid" to receive it. It's paid automatically as soon as the account is ready.`, { payoutId: po.id });
  d.email(user, 'safety_net_payout_waiting', `MutualPool owes you ${money(waiting)}`,
    `A member of your pod missed a payment to you, so MutualPool's safety net is paying you ${money(waiting)} instead.\n\nTo receive it, open MutualPool, go to "How you pay and get paid" and set up your Stripe payout account (a few minutes: your name, date of birth and bank account). We pay it automatically as soon as the account is ready. There's no deadline.`);
}

async function processPayout(po: SafetyNetPayout, now: Date): Promise<'PAID' | 'WAITING' | 'FAILED' | 'SKIPPED'> {
  const d = need();
  if (po.status !== 'AWAITING_ACCOUNT' && po.status !== 'PROCESSING') return 'SKIPPED';
  const t = now.getTime();
  if (po.lastAttemptAt) {
    const wait = po.failureReason?.startsWith('Refused') ? REFUSAL_RETRY_MS : UNCLEAR_RETRY_MS;
    if (t - new Date(po.lastAttemptAt).getTime() < wait) return 'SKIPPED';
  }
  const recipient = userById(po.recipientUserId);
  const account = recipient ? d.payoutAccount(recipient) : null;
  if (!account) {
    if (po.status === 'PROCESSING' && po.attempts > 0) return 'SKIPPED'; // an attempt is outstanding; keep its key
    po.status = 'AWAITING_ACCOUNT';
    remindRecipient(po, now);
    return 'WAITING';
  }
  // An unclear attempt can only be retried with the same key, and only while Stripe keeps it.
  if (po.status === 'PROCESSING' && po.firstAttemptAt && t - new Date(po.firstAttemptAt).getTime() > KEY_REUSE_WINDOW_MS) {
    po.status = 'NEEDS_REVIEW';
    po.updatedAt = now.toISOString();
    d.notifyAdmins('Safety-net payout needs review', `The ${money(po.netUsd)} safety-net payout to ${po.recipientName} ("${po.podName}", week ${po.cycleWeek}) wasn't confirmed by Stripe within a day. Check Stripe for transfers with key ${po.transferKey}, then mark it paid or retry it in Admin Ops.`, { payoutId: po.id });
    return 'FAILED';
  }
  const nowIso = now.toISOString();
  po.status = 'PROCESSING';
  po.attempts += 1;
  po.lastAttemptAt = nowIso;
  po.firstAttemptAt = po.firstAttemptAt || nowIso;
  po.updatedAt = nowIso;
  if (!(await d.persistNow())) {
    po.attempts -= 1;
    return 'SKIPPED';
  }
  try {
    const r = await d.transfer({
      destinationAccountId: account, amountUsd: po.netUsd, idempotencyKey: po.transferKey,
      description: `MutualPool safety net: ${po.payerName}'s missed week ${po.cycleWeek} payment ("${po.podName}")`,
      metadata: { kind: 'safety_net_payout', payoutId: po.id, podId: po.podId, paymentId: po.paymentId },
    });
    po.status = 'PAID';
    po.transferId = r.id;
    po.paidAt = new Date().toISOString();
    po.updatedAt = po.paidAt;
    delete po.failureReason;
    record('PAYOUT', -po.netUsd, { podId: po.podId, userId: po.recipientUserId, ref: po.id }, now);
    d.notify(po.recipientUserId, podById(po.podId), 'PAYOUT_RECEIVED', `Safety net paid you ${money(po.netUsd)}`,
      `MutualPool's safety net sent you ${money(po.netUsd)} for ${po.payerName}'s missed week ${po.cycleWeek} payment in "${po.podName}". It reaches your bank on Stripe's normal payout schedule.`, { payoutId: po.id });
    d.audit(po.podId, 'SYSTEM', 'MutualPool Safety Net', 'SAFETY_NET_PAID', `Paid ${po.recipientName} ${money(po.netUsd)} from the safety net for ${po.payerName}'s week ${po.cycleWeek} payment (transfer ${r.id}).`, { payoutId: po.id, transferId: r.id });
    return 'PAID';
  } catch (err: any) {
    const message = String(err?.message || err).slice(0, 300);
    const refused = ['StripeInvalidRequestError', 'StripePermissionError', 'StripeAuthenticationError', 'StripeCardError'].includes(err?.type)
      || (typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 500 && err.statusCode !== 408 && err.statusCode !== 429);
    po.updatedAt = new Date().toISOString();
    if (refused) {
      // Nothing moved: the next attempt gets a new key.
      const n = Number(po.transferKey.split('_').pop()) || 1;
      po.transferKey = `${po.id}_${n + 1}`;
      delete po.firstAttemptAt;
      if (err?.code === 'balance_insufficient') {
        // Not the recipient's problem: retry hourly until MutualPool adds money to Stripe.
        po.failureReason = 'Refused: MutualPool\'s Stripe balance is too low';
        stripeBalanceLow(now);
        return 'FAILED';
      }
      po.failureReason = `Refused: ${message}`;
      const refusals = (po.refusals || 0) + 1;
      po.refusals = refusals;
      if (refusals >= MAX_REFUSALS) {
        po.status = 'NEEDS_REVIEW';
        d.notifyAdmins('Safety-net payout refused by Stripe', `Stripe refused the ${money(po.netUsd)} safety-net payout to ${po.recipientName} ${refusals} times (last: ${message}). If MutualPool's Stripe balance is low, add funds, then retry it in Admin Ops.`, { payoutId: po.id });
      }
    } else {
      po.failureReason = `Unclear: ${message}`;
      d.incident('safety_net_payout_unclear', `Safety-net payout ${po.id} got an unclear Stripe error: ${message}`, { payoutId: po.id });
    }
    return 'FAILED';
  }
}

/** Safety-net payouts are sent from MutualPool's Stripe balance; tell admins (daily) when it's too low. */
function stripeBalanceLow(now: Date): void {
  const s = currentSettings();
  if (s.lastStripeLowAlertAt && now.getTime() - new Date(s.lastStripeLowAlertAt).getTime() < LOW_BALANCE_REPEAT_MS) return;
  s.lastStripeLowAlertAt = now.toISOString();
  const waiting = payouts.filter(p => p.status === 'PROCESSING' && p.failureReason?.includes('Stripe balance is too low'));
  need().notifyAdmins('🚨 Stripe balance too low for safety-net payouts',
    `Stripe refused ${waiting.length} safety-net payout(s) totalling ${money(round2(waiting.reduce((t, p) => t + p.netUsd, 0)))} because MutualPool's available Stripe balance is too low. Add funds in the Stripe Dashboard (Balances → Add funds), then record them in Admin Ops → Safety net. Payouts retry every hour and go out once the money is available.`,
    { payoutIds: waiting.map(p => p.id) });
}

// ---------------------------------------------------------------------------
// Tick
// ---------------------------------------------------------------------------

/** The most one pod could need if its first recipient stopped paying (the low-balance default). */
export function largestWorstCaseUsd(): number {
  let worst = 0;
  for (const pod of need().pods()) {
    if (!pod || !usesSafetyNet(pod) || (pod.status !== 'ACTIVE' && pod.status !== 'FORMING')) continue;
    const n = pod.status === 'ACTIVE' ? pod.members.length : Math.min(Number(pod.sizeTier) || 0, MAX_POD_SIZE);
    worst = Math.max(worst, coverageFor((Number(pod.depositTier) || 0) * Math.max(0, n - 1)).netUsd);
  }
  return round2(worst);
}

function checkBalance(now: Date): void {
  const s = currentSettings();
  const balance = balanceUsd();
  const threshold = s.lowBalanceAlertUsd > 0 ? s.lowBalanceAlertUsd : largestWorstCaseUsd();
  if (threshold <= 0 && balance >= 0) return;
  if (balance >= threshold) {
    delete s.lastLowAlertAt;
    delete s.lastLowAlertBalanceUsd;
    return;
  }
  const last = s.lastLowAlertAt ? new Date(s.lastLowAlertAt).getTime() : 0;
  const crossedZero = balance < 0 && (s.lastLowAlertBalanceUsd === undefined || s.lastLowAlertBalanceUsd >= 0);
  if (!crossedZero && now.getTime() - last < LOW_BALANCE_REPEAT_MS) return;
  s.lastLowAlertAt = now.toISOString();
  s.lastLowAlertBalanceUsd = balance;
  need().notifyAdmins(balance < 0 ? '🚨 Safety net is below zero' : 'Safety net is running low',
    `The safety net holds ${money(balance)}, below the ${money(threshold)} alert level${s.lowBalanceAlertUsd > 0 ? '' : ' (the largest pod\'s worst case)'}. Payouts are sent from MutualPool's Stripe balance: add funds in Stripe (Balances → Add funds), then record them in Admin Ops → Safety net.`, { balanceUsd: balance, thresholdUsd: threshold });
}

let running = false;

/** Runs every minute: accrues safety-net fees, covers missed payments, pays recipients, collects from members who missed. */
export async function safetyNetTick(now: Date = new Date()): Promise<{ covered: number; paid: number; waiting: number }> {
  const out = { covered: 0, paid: 0, waiting: 0 };
  if (running || !deps) return out;
  running = true;
  try {
    for (const pod of need().pods()) {
      if (!pod || !isDirectPod(pod)) continue;
      const wasUnset = !pod.directPayFeeModel;
      // A pod still forming when the safety net launched: tell its members once.
      if (feeModelOf(pod) === 'SAFETY_NET' && wasUnset && pod.status === 'FORMING' && directPayFeesEnabled()) {
        const weekly = weeklyFeeUsd(Number(pod.depositTier) || 0);
        for (const m of pod.members || []) {
          if (!m) continue;
          need().notify(m.userId, pod, 'STATUS_CHANGE', `"${pod.name}" now has a safety net`,
            `If anyone misses a payment, MutualPool's safety net pays the recipient. In return, each member pays a 5% safety-net fee on each payment (${money(weekly)} a week), billed the Friday after each payment with MutualPool's other fees. Nothing is charged before the pod starts.`, { podId: pod.id });
        }
        need().persist();
      }
    }
    if (accrueSafetyNetFees(now)) need().persist();
    const before = payouts.length;
    const owing = coverMissed(now);
    out.covered = payouts.length - before;
    if (out.covered) need().persist();
    for (const po of payouts.filter(x => x.status === 'AWAITING_ACCOUNT' || x.status === 'PROCESSING')) {
      const r = await processPayout(po, now);
      if (r === 'PAID') out.paid += 1;
      if (r === 'WAITING') out.waiting += 1;
    }
    // Collect from each member whose missed payment was just covered (once per covered week).
    for (const userId of owing) {
      const user = userById(userId);
      if (!user) continue;
      try {
        await chargeRepayment(user, 'AUTO', now);
      } catch (err) {
        if (!(err instanceof SafetyNetError)) throw err;
      }
    }
    checkBalance(now);
    if (out.paid || out.waiting) need().persist();
  } finally {
    running = false;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Admin actions
// ---------------------------------------------------------------------------

export function addMoney(admin: User, kind: unknown, amountUsd: unknown, note: unknown, now: Date = new Date()): SafetyNetEntry {
  const k = kind === 'ADJUSTMENT' ? 'ADJUSTMENT' : 'SEED';
  const amount = round2(Number(amountUsd));
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1_000_000) throw new SafetyNetError(400, 'INVALID_AMOUNT', 'Enter an amount.');
  if (k === 'SEED' && amount < 0) throw new SafetyNetError(400, 'INVALID_AMOUNT', 'Money added must be positive. Use an adjustment to take money out.');
  const text = typeof note === 'string' ? note.trim().slice(0, 300) : '';
  if (k === 'ADJUSTMENT' && !text) throw new SafetyNetError(400, 'NOTE_REQUIRED', 'Say why the balance is being adjusted.');
  const e = record(k, amount, { by: admin.displayName, note: text || 'MutualPool funds added', userId: admin.id }, now);
  need().audit(undefined, admin.id, admin.displayName, k === 'SEED' ? 'SAFETY_NET_SEEDED' : 'SAFETY_NET_ADJUSTED', `${k === 'SEED' ? 'Added' : 'Adjusted'} ${money(amount)} ${k === 'SEED' ? 'to' : 'in'} the safety net${text ? `: ${text}` : ''}. Balance ${money(balanceUsd())}.`, { entryId: e.id, amountUsd: amount });
  need().persist();
  return e;
}

export function setLowBalanceAlert(admin: User, amountUsd: unknown): SafetyNetSettings {
  const amount = round2(Number(amountUsd));
  if (!Number.isFinite(amount) || amount < 0) throw new SafetyNetError(400, 'INVALID_AMOUNT', 'Enter 0 (use the largest pod\'s worst case) or a positive amount.');
  const s = currentSettings();
  s.lowBalanceAlertUsd = amount;
  delete s.lastLowAlertAt;
  need().audit(undefined, admin.id, admin.displayName, 'SAFETY_NET_SETTINGS', `Safety-net low-balance alert set to ${amount > 0 ? money(amount) : 'the largest pod\'s worst case'}.`, { lowBalanceAlertUsd: amount });
  need().persist();
  return s;
}

function payoutOr404(id: string): SafetyNetPayout {
  const po = payouts.find(x => x.id === id);
  if (!po) throw new SafetyNetError(404, 'PAYOUT_NOT_FOUND', 'Payout not found.');
  return po;
}

/** Admin actions on a payout: WITHHOLD (suspected fraud), RELEASE, RETRY (new key), MARK_PAID (found in Stripe). */
export function adminPayoutAction(admin: User, id: string, action: unknown, input: { reason?: unknown; transferId?: unknown } = {}, now: Date = new Date()): SafetyNetPayout {
  const po = payoutOr404(id);
  const reason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 300) : '';
  const nowIso = now.toISOString();
  if (action === 'WITHHOLD') {
    if (po.status === 'PAID') throw new SafetyNetError(409, 'ALREADY_PAID', 'This payout was already paid. Record an adjustment instead.');
    if (!reason) throw new SafetyNetError(400, 'REASON_REQUIRED', 'Say why the payout is withheld.');
    po.status = 'WITHHELD';
    po.withheldReason = reason;
  } else if (action === 'RELEASE') {
    if (po.status !== 'WITHHELD') throw new SafetyNetError(409, 'NOT_WITHHELD', 'This payout isn\'t withheld.');
    po.status = 'AWAITING_ACCOUNT';
    delete po.withheldReason;
    delete po.lastAttemptAt;
  } else if (action === 'RETRY') {
    if (po.status !== 'NEEDS_REVIEW') throw new SafetyNetError(409, 'NOT_IN_REVIEW', 'Only payouts in review can be retried.');
    const n = Number(po.transferKey.split('_').pop()) || 1;
    po.transferKey = `${po.id}_${n + 1}`;
    po.status = 'AWAITING_ACCOUNT';
    delete po.refusals;
    delete po.lastAttemptAt;
    delete po.firstAttemptAt;
    delete po.failureReason;
  } else if (action === 'MARK_PAID') {
    if (po.status !== 'NEEDS_REVIEW' && po.status !== 'PROCESSING') throw new SafetyNetError(409, 'NOT_IN_REVIEW', 'Only payouts in progress or in review can be marked paid.');
    const transferId = typeof input.transferId === 'string' ? input.transferId.trim() : '';
    if (!/^tr_[A-Za-z0-9]+$/.test(transferId)) throw new SafetyNetError(400, 'TRANSFER_ID_REQUIRED', 'Enter the Stripe transfer id (tr_…).');
    po.status = 'PAID';
    po.transferId = transferId;
    po.paidAt = nowIso;
    delete po.failureReason;
    record('PAYOUT', -po.netUsd, { podId: po.podId, userId: po.recipientUserId, ref: po.id, note: 'Confirmed in Stripe by an admin' }, now);
  } else {
    throw new SafetyNetError(400, 'INVALID_ACTION', 'action must be WITHHOLD, RELEASE, RETRY or MARK_PAID.');
  }
  po.updatedAt = nowIso;
  need().audit(po.podId, admin.id, admin.displayName, 'SAFETY_NET_PAYOUT_ADMIN', `${String(action)} on the ${money(po.netUsd)} safety-net payout to ${po.recipientName} (week ${po.cycleWeek})${reason ? `: ${reason}` : ''}.`, { payoutId: po.id, action });
  need().persist();
  return po;
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

const payoutRow = (p: SafetyNetPayout) => ({
  id: p.id, podId: p.podId, podName: p.podName, cycleWeek: p.cycleWeek, payerName: p.payerName, recipientName: p.recipientName,
  grossUsd: p.grossUsd, platformFeeUsd: p.platformFeeUsd, netUsd: p.netUsd, status: p.status, createdAt: p.createdAt, paidAt: p.paidAt || null,
});

/** The member's side: money waiting for them, and what they owe. (Fees are in the fee summary.) */
export function memberView(user: User) {
  const toMe = payouts.filter(p => p.recipientUserId === user.id);
  const repayments = charges.filter(c => c.userId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    owedUsd: owedBy(user.id),
    repaymentInFlight: repaymentInFlight(user.id),
    hasPayoutAccount: Boolean(need().payoutAccount(user)),
    waitingUsd: round2(toMe.filter(p => p.status === 'AWAITING_ACCOUNT').reduce((s, p) => s + p.netUsd, 0)),
    payoutsToMe: toMe.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10).map(payoutRow),
    repayments: repayments.slice(0, 5).map(c => ({ id: c.id, amountUsd: c.amountUsd, status: c.status, createdAt: c.createdAt, failureReason: c.failureReason || null })),
  };
}

/** What the pod page shows about the safety net. */
export function podView(pod: Pod, viewer: User) {
  if (!isDirectPod(pod)) return null;
  const model = feeModelOf(pod);
  if (model !== 'SAFETY_NET') return { model };
  const total = safetyNetFeeFor(pod, pod.status === 'FORMING' ? undefined : pod.members.length);
  return {
    model,
    ratePct: SAFETY_NET_RATE * 100,
    weeklyFeeUsd: weeklyFeeUsd(Number(pod.depositTier) || 0),
    totalPerMemberUsd: total.amountUsd,
    payments: total.payments,
    feesEnabled: directPayFeesEnabled(),
    mine: myFeesIn(pod.id, viewer.id),
    share: podShare(pod.id),
    covered: payouts.filter(p => p.podId === pod.id).map(payoutRow),
  };
}

export function adminView() {
  const s = currentSettings();
  const owedUsers = Array.from(new Set(payouts.map(p => p.payerUserId))).map(userId => ({ userId, displayName: payouts.find(p => p.payerUserId === userId)?.payerName || userId, owedUsd: owedBy(userId) })).filter(x => x.owedUsd > 0);
  const sum = (kind: SafetyNetEntry['kind']) => round2(ledger.filter(e => e.kind === kind).reduce((t, e) => t + e.amountUsd, 0));
  return {
    balanceUsd: balanceUsd(),
    totals: { feesUsd: sum('FEE_IN'), refundsUsd: sum('REFUND'), payoutsUsd: sum('PAYOUT'), recoveriesUsd: sum('RECOVERY'), seededUsd: sum('SEED'), adjustmentsUsd: sum('ADJUSTMENT') },
    lowBalanceAlertUsd: s.lowBalanceAlertUsd,
    largestWorstCaseUsd: largestWorstCaseUsd(),
    suggestedSeedUsd: SUGGESTED_SEED_USD,
    payoutsNeedingAttention: payouts.filter(p => p.status === 'NEEDS_REVIEW' || p.status === 'AWAITING_ACCOUNT' || p.status === 'WITHHELD' || p.status === 'PROCESSING')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(p => ({ ...payoutRow(p), failureReason: p.failureReason || null, withheldReason: p.withheldReason || null, transferKey: p.transferKey, attempts: p.attempts })),
    recentPayouts: payouts.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 25).map(payoutRow),
    chargesNeedingReview: charges.filter(c => c.status === 'NEEDS_REVIEW'),
    owedUsers,
    recentEntries: ledger.slice().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40),
  };
}
