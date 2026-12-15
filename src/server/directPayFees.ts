// Direct Pay fees: how MutualPool bills its own fees when members pay each
// other directly (TRACKING_ONLY_PLAN.md, section 4).
//
// The contributions never pass through MutualPool, so its fees are charged
// separately, through Stripe, to a card or bank the member adds for that
// purpose. The rates are the ones in FEES (src/lib/legal.ts):
//
//   payer      5% of each payment they make   ($1.00 on a $20 payment)
//   recipient 10% of each payment they receive ($18.00 on a $180 week)
//
// Pods on the SAFETY_NET fee model (SAFETY_NET_SPEC.md) accrue the recipient's
// 10% here as before; their 5% is the safety-net fee (kind SAFETY_NET), accrued
// by src/server/safetyNet.ts once each payment's deadline has passed, and
// billed here with everything else.
//
// PER_PAYMENT pods: a fee is owed only once the payment is CONFIRMED (by the
// recipient, or by an admin after a review), so nobody pays a fee on money
// that never moved. Fees
// are billed together every Friday morning (DIRECT_PAY_TIMEZONE) for the
// payments confirmed before then. Cards are bundled until they reach
// DIRECT_PAY_CARD_BUNDLE_MIN_USD (or 28 days), so card fees don't eat a $1 fee.
//
// A failed charge: the member is told, it's retried once 72 hours later, and
// if that fails too the account is restricted (no creating, joining or
// starting pods) until the fees are paid. Paying them lifts it at once.
//
// MutualPool never charges a member to pay another member: Stripe only ever
// collects MutualPool's own fees.

import crypto from 'crypto';
import { FEES } from '../lib/legal';
import type { DirectPayFee, DirectPayFeeCharge, DirectPayment, FeeBillingMethod, NotificationType, Pod, User } from '../types';
import { DIRECT_PAY_TIMEZONE, isDirectPod, localMidnight, tzParts } from './directPay';

const env: Record<string, string | undefined> = typeof process !== 'undefined' && process.env ? process.env : {};
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Fees are on unless DIRECT_PAY_FEES=off (e.g. a fee-free beta). */
export function directPayFeesEnabled(): boolean {
  return String(env.DIRECT_PAY_FEES || 'on').toLowerCase() !== 'off';
}

export const DIRECT_PAY_FEE_RATES = { payment: FEES.depositFeeRate, payout: FEES.payoutFeeRate } as const;
/** Weekly billing runs at this local hour on Friday, after Thursday's deadline. */
export const BILLING_HOUR = 9;
/** Stripe's smallest USD charge. */
export const STRIPE_MIN_CHARGE_USD = 0.5;
const numEnv = (name: string, fallback: number) => {
  const n = Number(env[name]);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};
/** Card fees are bundled until they reach this (or are 28 days old). */
export const CARD_BUNDLE_MIN_USD = numEnv('DIRECT_PAY_CARD_BUNDLE_MIN_USD', 10);
export const CARD_BUNDLE_MAX_AGE_MS = 28 * DAY_MS;
/** A failed charge is retried once, this long after it failed. */
export const FEE_RETRY_MS = 72 * HOUR_MS;

export class FeeError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) => `$${n.toFixed(2)}`;
const pct = (r: number) => `${Math.round(r * 1000) / 10}%`;

// ---------------------------------------------------------------------------
// Schedule (pure)
// ---------------------------------------------------------------------------

function fridayAt(y: number, m: number, d: number, tz: string): Date {
  return new Date(localMidnight(y, m, d, tz).getTime() + BILLING_HOUR * HOUR_MS);
}

/** The most recent Friday billing time (09:00 local) at or before `now`. */
export function lastBillingCutoff(now: Date, tz: string = DIRECT_PAY_TIMEZONE): Date {
  const p = tzParts(now, tz);
  const dow = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  const back = (dow - 5 + 7) % 7;
  for (const extra of [0, 7]) {
    const f = new Date(Date.UTC(p.y, p.m - 1, p.d - back - extra));
    const at = fridayAt(f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate(), tz);
    if (at.getTime() <= now.getTime()) return at;
  }
  return new Date(now.getTime() - 7 * DAY_MS);
}

/** The next Friday billing time after `now`. */
export function nextBillingAt(now: Date, tz: string = DIRECT_PAY_TIMEZONE): Date {
  const last = lastBillingCutoff(now, tz);
  const p = tzParts(last, tz);
  const f = new Date(Date.UTC(p.y, p.m - 1, p.d + 7));
  return fridayAt(f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate(), tz);
}

/** The fees one confirmed payment creates. */
export function feesForPayment(amountUsd: number): { paymentFeeUsd: number; payoutFeeUsd: number } {
  return {
    paymentFeeUsd: round2(amountUsd * DIRECT_PAY_FEE_RATES.payment),
    payoutFeeUsd: round2(amountUsd * DIRECT_PAY_FEE_RATES.payout),
  };
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let fees: DirectPayFee[] = [];
let charges: DirectPayFeeCharge[] = [];
/** Persisted as `directPayFees` and `directPayFeeCharges`. */
export const directPayFeeCollection = {
  get: (): DirectPayFee[] => fees,
  set: (docs: DirectPayFee[]): void => { fees = Array.isArray(docs) ? docs : []; },
};
export const directPayFeeChargeCollection = {
  get: (): DirectPayFeeCharge[] => charges,
  set: (docs: DirectPayFeeCharge[]): void => { charges = Array.isArray(docs) ? docs : []; },
};

export interface ChargeRequest {
  user: User;
  billing: FeeBillingMethod;
  amountUsd: number;
  chargeId: string;
  description: string;
  metadata: Record<string, string>;
}

export interface FeeDeps {
  users: () => User[];
  pods: () => Pod[];
  audit: (userId: string, userName: string, action: string, message: string, meta?: Record<string, unknown>) => void;
  notify: (userId: string, type: NotificationType, title: string, message: string, metadata?: Record<string, unknown>) => void;
  email: (user: User | undefined, kind: string, subject: string, text: string) => void;
  notifyAdmins: (title: string, message: string, metadata?: Record<string, unknown>) => void;
  incident: (code: string, message: string, meta?: Record<string, unknown>) => void;
  /** Charges the member's fee payment method through Stripe (off-session). */
  charge: (req: ChargeRequest) => Promise<{ id: string; status: string }>;
  /** Safety-net fees were paid (they go into the safety net), or a paid charge was returned. */
  onSafetyNetFeesPaid?: (fees: DirectPayFee[], now: Date) => void;
  onSafetyNetFeesReturned?: (fees: DirectPayFee[], now: Date) => void;
  /** Platform (PAYOUT) fees were paid, or a paid charge was returned (the host's 3%: hostRewards.ts). */
  onPayoutFeesPaid?: (fees: DirectPayFee[], now: Date) => void;
  onPayoutFeesReturned?: (fees: DirectPayFee[], now: Date) => void;
  persist: () => void;
  /** Makes the state durable before Stripe is asked to charge. */
  persistNow: () => Promise<boolean>;
}

let deps: FeeDeps | null = null;
export function initDirectPayFees(d: FeeDeps): void { deps = d; }
function need(): FeeDeps {
  if (!deps) throw new Error('directPayFees not initialised');
  return deps;
}
const userById = (id: string) => need().users().find(u => u && u.id === id);

export function feesFor(userId: string): DirectPayFee[] {
  return fees.filter(f => f.userId === userId);
}
export function chargesFor(userId: string): DirectPayFeeCharge[] {
  return charges.filter(c => c.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function inRunningDirectPod(userId: string): boolean {
  return need().pods().some(p => p && isDirectPod(p) && (p.status === 'ACTIVE' || p.status === 'FORMING') && p.members.some(m => m && m.userId === userId));
}

/** Whether a member has a payment method MutualPool can bill its fees to. */
export function hasFeeBilling(user?: User | null): boolean {
  return Boolean(user?.feeBilling && user.feeBilling.status === 'ACTIVE' && user.feeBilling.paymentMethodId);
}

/** Members of a pod who still need to add a fee payment method (none when fees are off). */
export function membersWithoutFeeBilling(pod: Pod): Pod['members'] {
  if (!directPayFeesEnabled()) return [];
  return (pod.members || []).filter(m => m && !hasFeeBilling(userById(m.userId)));
}

/** Unpaid fees after a failed retry: no creating, joining or starting pods. */
export function feesRestricted(user?: User | null): boolean {
  return Boolean(directPayFeesEnabled() && user?.feesOverdue?.restricted);
}

// ---------------------------------------------------------------------------
// Accrual
// ---------------------------------------------------------------------------

/** A payment was confirmed: the payer owes 5% of it and the recipient 10%. Idempotent. */
export function accrueFees(p: DirectPayment, now: Date = new Date()): DirectPayFee[] {
  if (!directPayFeesEnabled()) return [];
  if (deps?.pods().some(pod => pod?.id === p.podId && pod.reviewSample)) return [];
  const { paymentFeeUsd, payoutFeeUsd } = feesForPayment(p.amountUsd);
  const nowIso = now.toISOString();
  const made: DirectPayFee[] = [];
  const add = (kind: DirectPayFee['kind'], userId: string, userName: string, rate: number, amountUsd: number) => {
    const id = `fee_${p.id}_${kind}`;
    if (amountUsd <= 0 || fees.some(f => f.id === id)) return;
    // App-store reviewer and sample members are never billed.
    const who = need().users().find(u => u?.id === userId);
    if (who?.reviewAccount || who?.reviewSample) return;
    const fee: DirectPayFee = {
      id, userId, userName, podId: p.podId, podName: p.podName, cycleWeek: p.cycleWeek, paymentId: p.id,
      kind, rate, baseUsd: p.amountUsd, amountUsd, status: 'UNBILLED', createdAt: nowIso, updatedAt: nowIso,
    };
    fees.push(fee);
    made.push(fee);
  };
  // Safety-net pods bill the 5% as the weekly safety-net fee instead (src/server/safetyNet.ts).
  const pod = need().pods().find(x => x && x.id === p.podId);
  if (pod?.directPayFeeModel !== 'SAFETY_NET') add('PAYMENT', p.payerUserId, p.payerName, DIRECT_PAY_FEE_RATES.payment, paymentFeeUsd);
  add('PAYOUT', p.recipientUserId, p.recipientName, DIRECT_PAY_FEE_RATES.payout, payoutFeeUsd);
  if (made.length) need().persist();
  return made;
}

/**
 * Adds a safety-net fee (src/server/safetyNet.ts decides when). Idempotent by
 * id: returns the new fee, or null if it already exists or fees are off.
 */
export function addSafetyNetFee(input: {
  id: string; userId: string; userName: string; podId: string; podName: string; cycleWeek: number; paymentId: string;
  baseUsd: number; amountUsd: number;
}, now: Date = new Date()): DirectPayFee | null {
  if (!directPayFeesEnabled() || input.amountUsd <= 0 || fees.some(f => f.id === input.id)) return null;
  const nowIso = now.toISOString();
  const fee: DirectPayFee = { ...input, kind: 'SAFETY_NET', rate: DIRECT_PAY_FEE_RATES.payment, status: 'UNBILLED', createdAt: nowIso, updatedAt: nowIso };
  fees.push(fee);
  return fee;
}

/** How one fee reads on a receipt or in the fee history. */
export function feeLine(f: DirectPayFee): string {
  if (f.kind === 'PAYOUT') return `${pct(f.rate)} platform fee on the ${money(f.baseUsd)} you received`;
  if (f.kind === 'SAFETY_NET') return `${pct(f.rate)} safety-net fee on your ${money(f.baseUsd)} payment`;
  return `${pct(f.rate)} of your ${money(f.baseUsd)} payment`;
}

// ---------------------------------------------------------------------------
// Charging
// ---------------------------------------------------------------------------

const newChargeId = () => `feech_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

function describe(list: DirectPayFee[]): string {
  const pods = Array.from(new Set(list.map(f => f.podName)));
  return `MutualPool fees: ${list.length} item${list.length === 1 ? '' : 's'}${pods.length ? ` (${pods.slice(0, 3).join(', ')}${pods.length > 3 ? '…' : ''})` : ''}`;
}

function recordNoMethod(user: User, list: DirectPayFee[], trigger: DirectPayFeeCharge['trigger'], now: Date): DirectPayFeeCharge {
  const nowIso = now.toISOString();
  const charge: DirectPayFeeCharge = {
    id: newChargeId(), userId: user.id, userName: user.displayName, feeIds: list.map(f => f.id),
    amountUsd: round2(list.reduce((s, f) => s + f.amountUsd, 0)), method: 'NONE', status: 'PROCESSING', trigger,
    createdAt: nowIso, updatedAt: nowIso,
  };
  charges.unshift(charge);
  settle(charge, 'FAILED', 'No card or bank on file for MutualPool fees.', now);
  return charge;
}

async function runCharge(user: User, list: DirectPayFee[], trigger: DirectPayFeeCharge['trigger'], now: Date): Promise<DirectPayFeeCharge> {
  const d = need();
  const billing = user.feeBilling!;
  const nowIso = now.toISOString();
  const charge: DirectPayFeeCharge = {
    id: newChargeId(), userId: user.id, userName: user.displayName, feeIds: list.map(f => f.id),
    amountUsd: round2(list.reduce((s, f) => s + f.amountUsd, 0)), method: billing.kind, last4: billing.last4,
    status: 'PROCESSING', trigger, createdAt: nowIso, updatedAt: nowIso,
  };
  charges.unshift(charge);
  for (const f of list) { f.status = 'BILLING'; f.chargeId = charge.id; f.updatedAt = nowIso; }

  // The record must be durable before Stripe is asked to charge.
  if (!(await d.persistNow())) {
    charges = charges.filter(c => c.id !== charge.id);
    for (const f of list) { f.status = 'UNBILLED'; delete f.chargeId; }
    throw new FeeError(503, 'BILLING_UNAVAILABLE', 'Fee billing is temporarily unavailable. Nothing was charged.');
  }

  try {
    const r = await d.charge({
      user, billing, amountUsd: charge.amountUsd, chargeId: charge.id, description: describe(list),
      metadata: { kind: 'direct_pay_fees', chargeId: charge.id, userId: user.id, fees: String(list.length) },
    });
    charge.stripePaymentIntentId = r.id;
    charge.updatedAt = new Date().toISOString();
    if (r.status === 'succeeded') settle(charge, 'SUCCEEDED', undefined, now);
    else if (r.status === 'canceled' || r.status === 'requires_payment_method') settle(charge, 'FAILED', `Stripe status ${r.status}`, now);
    // 'processing' (bank debits): the webhook settles it in a few business days.
  } catch (err: any) {
    const piId = err?.raw?.payment_intent?.id || err?.payment_intent?.id;
    if (piId) charge.stripePaymentIntentId = piId;
    const message = String(err?.message || err).slice(0, 300);
    const definitelyRejected = ['StripeCardError', 'StripeInvalidRequestError', 'StripePermissionError', 'StripeAuthenticationError'].includes(err?.type)
      || (typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 500 && err.statusCode !== 408 && err.statusCode !== 429);
    if (definitelyRejected) {
      settle(charge, 'FAILED', message, now);
    } else {
      // Timeout or outage: Stripe may have charged. Keep it for an admin to confirm.
      charge.status = 'NEEDS_REVIEW';
      charge.failureReason = message;
      charge.updatedAt = new Date().toISOString();
      d.incident('direct_pay_fee_needs_review', `Fee charge ${charge.id} for ${user.displayName} (${money(charge.amountUsd)}) got an ambiguous Stripe error: ${message}`, { chargeId: charge.id });
      d.notifyAdmins('Direct Pay fee charge needs review', `Stripe didn't confirm the ${money(charge.amountUsd)} fee charge for ${user.displayName}. Check it in the Stripe dashboard and resolve it in Admin Ops.`, { chargeId: charge.id });
    }
  }
  d.audit(user.id, user.displayName, 'DIRECT_PAY_FEES_CHARGED',
    `${trigger === 'MEMBER' ? 'Member paid' : 'Billed'} ${money(charge.amountUsd)} in MutualPool fees for ${list.length} confirmed payment(s) to ${billing.kind === 'BANK' ? 'bank' : 'card'} ••••${billing.last4 || '????'}: ${charge.status}.`,
    { chargeId: charge.id, amountUsd: charge.amountUsd, status: charge.status, paymentIntentId: charge.stripePaymentIntentId });
  d.persist();
  return charge;
}

function settle(charge: DirectPayFeeCharge, outcome: 'SUCCEEDED' | 'FAILED', reason: string | undefined, now: Date): void {
  const d = need();
  const user = userById(charge.userId);
  const list = fees.filter(f => charge.feeIds.includes(f.id));
  const nowIso = now.toISOString();
  if (outcome === 'SUCCEEDED') {
    if (charge.status === 'SUCCEEDED' || charge.status === 'RETURNED') return;
    charge.status = 'SUCCEEDED';
    charge.settledAt = nowIso;
    charge.updatedAt = nowIso;
    delete charge.failureReason;
    for (const f of list) { f.status = 'PAID'; f.paidAt = nowIso; f.chargeId = charge.id; f.updatedAt = nowIso; }
    const safetyNet = list.filter(f => f.kind === 'SAFETY_NET');
    if (safetyNet.length) d.onSafetyNetFeesPaid?.(safetyNet, now);
    const platform = list.filter(f => f.kind === 'PAYOUT');
    if (platform.length) d.onPayoutFeesPaid?.(platform, now);
    if (user) {
      const wasRestricted = Boolean(user.feesOverdue?.restricted);
      // Anything else already due for billing keeps the account overdue.
      const cutoff = lastBillingCutoff(now).getTime();
      const stillOwed = fees.some(f => f.userId === user.id && f.status === 'UNBILLED' && new Date(f.createdAt).getTime() < cutoff);
      if (!stillOwed) delete user.feesOverdue;
      d.notify(user.id, 'STATUS_CHANGE', `MutualPool fees paid: ${money(charge.amountUsd)}`,
        `Thanks! ${money(charge.amountUsd)} in MutualPool fees was charged to ${charge.method === 'BANK' ? 'your bank' : 'your card'} ••••${charge.last4 || ''}.${wasRestricted && !user.feesOverdue ? ' Your account is fully restored.' : ''}`,
        { chargeId: charge.id });
      d.email(user, 'direct_pay_fee_receipt', `Receipt: MutualPool fees ${money(charge.amountUsd)}`,
        `We charged ${money(charge.amountUsd)} to ${charge.method === 'BANK' ? 'your bank account' : 'your card'} ending ${charge.last4 || '????'} for MutualPool's fees:\n\n${list.map(f => `• ${f.podName}, week ${f.cycleWeek}: ${feeLine(f)} = ${money(f.amountUsd)}`).join('\n')}\n\nThese are MutualPool's own fees. The money members send each other never passes through MutualPool.`);
    }
    return;
  }

  // FAILED, or RETURNED when a charge that had succeeded is reversed.
  if (charge.status === 'FAILED' || charge.status === 'RETURNED') return;
  const returned = charge.status === 'SUCCEEDED';
  charge.status = returned ? 'RETURNED' : 'FAILED';
  charge.failureReason = (reason || 'Declined').slice(0, 300);
  charge.updatedAt = nowIso;
  if (returned) {
    const safetyNet = list.filter(f => f.kind === 'SAFETY_NET');
    if (safetyNet.length) d.onSafetyNetFeesReturned?.(safetyNet, now);
    const platform = list.filter(f => f.kind === 'PAYOUT');
    if (platform.length) d.onPayoutFeesReturned?.(platform, now);
  }
  for (const f of list) { f.status = 'UNBILLED'; delete f.chargeId; delete f.paidAt; f.updatedAt = nowIso; }
  if (!user) return;
  const owed = round2(fees.filter(f => f.userId === user.id && f.status === 'UNBILLED').reduce((s, f) => s + f.amountUsd, 0));
  const failedCharges = (user.feesOverdue?.failedCharges || 0) + 1;
  const restricted = failedCharges >= 2;
  const becameRestricted = restricted && !user.feesOverdue?.restricted;
  user.feesOverdue = { since: user.feesOverdue?.since || nowIso, amountUsd: owed, failedCharges, restricted };
  const what = charge.method === 'NONE'
    ? `There's no card or bank on file for MutualPool's fees (${money(owed)} owed).`
    : `We couldn't charge ${money(charge.amountUsd)} in MutualPool fees to ${charge.method === 'BANK' ? 'your bank' : 'your card'} ••••${charge.last4 || ''}${returned ? ' (the payment was returned)' : ''}.`;
  const next = restricted
    ? 'Your account is restricted: you can keep paying and confirming in your pods, but you can\'t create, join or start a pod until the fees are paid.'
    : `We'll try again on ${new Date(now.getTime() + FEE_RETRY_MS).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: DIRECT_PAY_TIMEZONE })}.`;
  d.notify(user.id, 'PAYMENT_FAILED', restricted ? 'Fees unpaid: account restricted' : 'MutualPool fees not paid',
    `${what} Update it in "How you pay and get paid" and tap Pay now. ${next}`, { chargeId: charge.id });
  d.email(user, 'direct_pay_fee_failed', restricted ? 'Action needed: your MutualPool fees are unpaid' : 'We couldn\'t charge your MutualPool fees',
    `${what}\n\nOpen MutualPool, go to "How you pay and get paid", update your card or bank, and tap Pay now.\n\n${next}`);
  if (becameRestricted) {
    d.notifyAdmins('Direct Pay: member restricted for unpaid fees', `${user.displayName} owes ${money(owed)} in fees after two failed charges.`, { userId: user.id, chargeId: charge.id });
  }
  d.audit(user.id, user.displayName, returned ? 'DIRECT_PAY_FEES_RETURNED' : 'DIRECT_PAY_FEES_FAILED',
    `Fee charge of ${money(charge.amountUsd)} ${returned ? 'was returned' : 'failed'}: ${charge.failureReason}. ${money(owed)} owed; ${failedCharges} failed charge(s)${restricted ? '; account restricted' : ''}.`,
    { chargeId: charge.id, owed, failedCharges, restricted });
}

/** Stripe webhook: a fee charge settled, failed, or was returned. True when handled (or not ours). */
export function settleFeeCharge(paymentIntentId: string, outcome: 'SUCCEEDED' | 'FAILED', reason?: string, now: Date = new Date()): boolean {
  const charge = charges.find(c => c.stripePaymentIntentId === paymentIntentId);
  if (!charge) return true;
  settle(charge, outcome, reason, now);
  need().persist();
  return true;
}

export function isFeeCharge(paymentIntentId: string): boolean {
  return charges.some(c => c.stripePaymentIntentId === paymentIntentId);
}

let running = false;

/** Runs every minute: bills each member's confirmed fees on Friday morning, and retries a failed charge once. */
export async function billingTick(now: Date = new Date()): Promise<{ charged: number; failed: number; waived: number }> {
  const out = { charged: 0, failed: 0, waived: 0 };
  if (!directPayFeesEnabled() || running) return out;
  running = true;
  try {
    const cutoff = lastBillingCutoff(now);
    const owing = Array.from(new Set(fees.filter(f => f.status === 'UNBILLED').map(f => f.userId)));
    for (const userId of owing) {
      const user = userById(userId);
      if (!user) continue;
      const history = chargesFor(userId);
      if (history.some(c => c.status === 'PROCESSING' || c.status === 'NEEDS_REVIEW')) continue;
      const last = history[0];
      const failures = user.feesOverdue?.failedCharges || 0;
      let trigger: DirectPayFeeCharge['trigger'] | null = null;
      if (last && new Date(last.createdAt) < cutoff) trigger = 'WEEKLY';
      else if (!last) trigger = 'WEEKLY';
      else if (last.status === 'FAILED' && failures === 1 && now.getTime() - new Date(last.createdAt).getTime() >= FEE_RETRY_MS) trigger = 'RETRY';
      if (!trigger) continue;

      const list = fees.filter(f => f.userId === userId && f.status === 'UNBILLED' && new Date(f.createdAt) < cutoff);
      if (list.length === 0) continue;
      const total = round2(list.reduce((s, f) => s + f.amountUsd, 0));
      const active = inRunningDirectPod(userId);

      if (total < STRIPE_MIN_CHARGE_USD) {
        if (active) continue; // carried to a later week
        const nowIso = now.toISOString();
        for (const f of list) { f.status = 'WAIVED'; f.waivedReason = 'Below the minimum charge after the pod ended'; f.updatedAt = nowIso; }
        out.waived += list.length;
        need().persist();
        continue;
      }
      if (!hasFeeBilling(user)) {
        recordNoMethod(user, list, trigger, now);
        out.failed += 1;
        need().persist();
        continue;
      }
      if (trigger === 'WEEKLY' && user.feeBilling!.kind === 'CARD' && active && total < CARD_BUNDLE_MIN_USD) {
        const oldest = Math.min(...list.map(f => new Date(f.createdAt).getTime()));
        if (now.getTime() - oldest < CARD_BUNDLE_MAX_AGE_MS) continue; // bundled into a later charge
      }
      try {
        const charge = await runCharge(user, list, trigger, now);
        if (charge.status === 'FAILED') out.failed += 1; else out.charged += 1;
      } catch (err) {
        if (!(err instanceof FeeError)) throw err;
        break; // persistence is down: try again next tick
      }
    }
  } finally {
    running = false;
  }
  return out;
}

/** The member pays everything they owe now (e.g. after updating a declined card). */
export async function payNow(user: User, now: Date = new Date()): Promise<DirectPayFeeCharge> {
  if (!directPayFeesEnabled()) throw new FeeError(400, 'FEES_OFF', 'MutualPool fees are not being charged right now.');
  if (!hasFeeBilling(user)) throw new FeeError(400, 'NO_FEE_METHOD', 'Add a card or bank for MutualPool fees first.');
  if (chargesFor(user.id).some(c => c.status === 'PROCESSING' || c.status === 'NEEDS_REVIEW')) {
    throw new FeeError(409, 'CHARGE_IN_PROGRESS', 'A fee payment is already processing. It usually settles within a few days for bank payments.');
  }
  const list = fees.filter(f => f.userId === user.id && f.status === 'UNBILLED');
  const total = round2(list.reduce((s, f) => s + f.amountUsd, 0));
  if (list.length === 0) throw new FeeError(400, 'NOTHING_OWED', 'You have no fees to pay right now.');
  if (total < STRIPE_MIN_CHARGE_USD) throw new FeeError(400, 'BELOW_MINIMUM', `You owe ${money(total)}; it will be added to your next bill.`);
  return runCharge(user, list, 'MEMBER', now);
}

/** An admin settles a charge Stripe didn't confirm, after checking the Stripe dashboard. */
export function resolveCharge(chargeId: string, outcome: unknown, now: Date = new Date()): DirectPayFeeCharge {
  const charge = charges.find(c => c.id === chargeId);
  if (!charge) throw new FeeError(404, 'CHARGE_NOT_FOUND', 'Fee charge not found.');
  if (charge.status !== 'NEEDS_REVIEW') throw new FeeError(409, 'NOT_IN_REVIEW', `This charge is ${charge.status.toLowerCase()}.`);
  if (outcome !== 'SUCCEEDED' && outcome !== 'FAILED') throw new FeeError(400, 'INVALID_OUTCOME', 'outcome must be SUCCEEDED or FAILED.');
  charge.status = 'PROCESSING';
  settle(charge, outcome, outcome === 'FAILED' ? 'Not charged (confirmed by MutualPool)' : undefined, now);
  need().persist();
  return charge;
}

/** Records a new fee payment method (from a completed Stripe setup). */
export function setFeeBilling(user: User, method: FeeBillingMethod): void {
  const d = need();
  user.feeBilling = method;
  d.audit(user.id, user.displayName, 'FEE_BILLING_ADDED',
    `Added ${method.kind === 'BANK' ? `bank ${method.bankName || ''}` : `card ${method.brand || ''}`} ••••${method.last4 || '????'} for MutualPool fees.`,
    { kind: method.kind, last4: method.last4, setupIntentId: method.setupIntentId });
  d.notify(user.id, 'STATUS_CHANGE', 'Fee payment method added',
    `MutualPool will bill its fees to ${method.kind === 'BANK' ? (method.bankName || 'your bank') : (method.brand ? method.brand.toUpperCase() : 'your card')} ••••${method.last4 || ''}. ${user.feesOverdue ? 'Tap Pay now in "How you pay and get paid" to clear what you owe.' : 'Fees are billed on Fridays for the payments confirmed that week.'}`);
  d.persist();
}

/** The bank mandate behind a fee payment method was revoked at Stripe. */
export function feeMandateRevoked(mandateId: string): boolean {
  const user = need().users().find(u => u && u.feeBilling?.mandateId === mandateId);
  if (!user || !user.feeBilling || user.feeBilling.status === 'REMOVED') return false;
  user.feeBilling.status = 'REMOVED';
  need().notify(user.id, 'PAYMENT_FAILED', 'Add a new fee payment method',
    'Your bank authorization for MutualPool fees is no longer active. Add a card or bank in "How you pay and get paid" so your pods can keep running.');
  need().persist();
  return true;
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

export function feeSummary(user: User, now: Date = new Date()) {
  const mine = feesFor(user.id);
  const sum = (list: DirectPayFee[]) => round2(list.reduce((s, f) => s + f.amountUsd, 0));
  const b = user.feeBilling;
  return {
    enabled: directPayFeesEnabled(),
    rates: { paymentPct: DIRECT_PAY_FEE_RATES.payment * 100, payoutPct: DIRECT_PAY_FEE_RATES.payout * 100, safetyNetPct: DIRECT_PAY_FEE_RATES.payment * 100 },
    billing: b && b.status !== 'REMOVED' ? { status: b.status, kind: b.kind, brand: b.brand || null, bankName: b.bankName || null, last4: b.last4 || null } : null,
    unbilledUsd: sum(mine.filter(f => f.status === 'UNBILLED')),
    processingUsd: sum(mine.filter(f => f.status === 'BILLING')),
    paidUsd: sum(mine.filter(f => f.status === 'PAID')),
    overdue: user.feesOverdue || null,
    nextBillingAt: nextBillingAt(now).toISOString(),
    cardBundleMinUsd: CARD_BUNDLE_MIN_USD,
    charges: chargesFor(user.id).slice(0, 6).map(c => ({ id: c.id, amountUsd: c.amountUsd, status: c.status, method: c.method, last4: c.last4 || null, createdAt: c.createdAt, failureReason: c.failureReason || null })),
    recentFees: mine.slice().sort((a, b2) => b2.createdAt.localeCompare(a.createdAt)).slice(0, 12)
      .map(f => ({ id: f.id, podName: f.podName, cycleWeek: f.cycleWeek, kind: f.kind, baseUsd: f.baseUsd, amountUsd: f.amountUsd, label: feeLine(f), status: f.status, createdAt: f.createdAt })),
  };
}

export function adminFeeView() {
  const sum = (list: DirectPayFee[]) => round2(list.reduce((s, f) => s + f.amountUsd, 0));
  const overdueUsers = need().users().filter(u => u && u.feesOverdue)
    .map(u => ({ userId: u.id, displayName: u.displayName, ...u.feesOverdue!, hasMethod: hasFeeBilling(u) }));
  return {
    enabled: directPayFeesEnabled(),
    totals: {
      paidUsd: sum(fees.filter(f => f.status === 'PAID')),
      unbilledUsd: sum(fees.filter(f => f.status === 'UNBILLED')),
      processingUsd: sum(fees.filter(f => f.status === 'BILLING')),
      waivedUsd: sum(fees.filter(f => f.status === 'WAIVED')),
    },
    needsReview: charges.filter(c => c.status === 'NEEDS_REVIEW'),
    recentCharges: charges.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 25),
    overdueUsers,
  };
}
