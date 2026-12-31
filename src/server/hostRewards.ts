// Host Reward for Direct Pay pods (SAFETY_NET_SPEC.md section 13).
//
// 3% of each payment a recipient confirms goes to the pod's creator (the
// host), out of MutualPool's 10% platform fee: the recipient still pays 10%,
// MutualPool keeps 7%.
//
//   earned     when the recipient's platform fee is actually paid (directPayFees.ts hook)
//   not earned on the host's own payout week; on payments the safety net covered
//              (no platform fee); while the host's account is restricted; after
//              they left or were removed; in MutualPool-hosted pods
//   reversed   if that fee charge is returned: unpaid rewards are voided, paid
//              ones are taken back from the next payment (a CLAWBACK)
//   paid       monthly (the previous months' rewards, early each month) and when
//              the pod ends, by Stripe Connect transfer to the host's payout
//              account, with the shift-pay idempotency rules (as safetyNet.ts)
//
// Creator pools (social media creators) host pods without holding a slot: when
// those pods run on Direct Pay, the creator is the host here too. Their payouts
// wait for a W-9 (they are reported on a 1099-NEC).

import { FEES } from '../lib/legal';
import type { DirectPayFee, HostReward, HostRewardPayout, NotificationType, Pod, User } from '../types';
import { isDirectPod, tzParts, DIRECT_PAY_TIMEZONE } from './directPay';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
export const HOST_REWARD_RATE = FEES.hostRewardRate;
export const REWARD_REMINDER_MS = 3 * DAY_MS;
export const REWARD_KEY_REUSE_WINDOW_MS = DAY_MS;
const UNCLEAR_RETRY_MS = 10 * 60 * 1000;
const REFUSAL_RETRY_MS = HOUR_MS;
const MAX_REFUSALS = 3;

const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;

export class HostRewardError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// State (persisted as hostRewards and hostRewardPayouts)
// ---------------------------------------------------------------------------

let rewards: HostReward[] = [];
let payouts: HostRewardPayout[] = [];
const collection = <T>(get: () => T[], set: (docs: T[]) => void) => ({ get, set: (docs: T[]) => set(Array.isArray(docs) ? docs : []) });
export const hostRewardCollection = collection(() => rewards, d => { rewards = d; });
export const hostRewardPayoutCollection = collection(() => payouts, d => { payouts = d; });

export interface HostRewardDeps {
  users: () => User[];
  pods: () => Pod[];
  audit: (podId: string | undefined, userId: string, userName: string, action: string, message: string, meta?: Record<string, unknown>) => void;
  notify: (userId: string, type: NotificationType, title: string, message: string, metadata?: Record<string, unknown>) => void;
  email: (user: User | undefined, kind: string, subject: string, text: string) => void;
  notifyAdmins: (title: string, message: string, metadata?: Record<string, unknown>) => void;
  incident: (code: string, message: string, meta?: Record<string, unknown>) => void;
  /** Moves money from MutualPool's Stripe balance to a connected account. */
  transfer: (req: { destinationAccountId: string; amountUsd: number; idempotencyKey: string; description: string; metadata: Record<string, string> }) => Promise<{ id: string }>;
  /** The member's Stripe Connect account id when it can receive transfers, else null. */
  payoutAccount: (user: User) => string | null;
  /** Why the host can't earn a reward now (e.g. account restricted), or null. */
  ineligibleReason: (host: User, pod: Pod) => string | null;
  /** True when a payout must wait for the host's tax details (W-9): creators of creator pools. */
  needsTaxForm?: (host: User, podIds: string[]) => boolean;
  persist: () => void;
  persistNow: () => Promise<boolean>;
}

let deps: HostRewardDeps | null = null;
export function initHostRewards(d: HostRewardDeps): void { deps = d; }
function need(): HostRewardDeps {
  if (!deps) throw new Error('hostRewards not initialised');
  return deps;
}
const userById = (id: string) => need().users().find(u => u && u.id === id);
const podById = (id: string) => need().pods().find(p => p && p.id === id) || null;

// ---------------------------------------------------------------------------
// Who hosts a pod
// ---------------------------------------------------------------------------

/** The pod's host for the reward, or null (MutualPool-hosted, or the creator has left). */
export function hostOf(pod: Pod): { userId: string; name: string } | null {
  if (!isDirectPod(pod) || pod.hostType === 'MUTUALPOOL') return null;
  if (pod.partnerPool) return null; // an organization's pool pays nobody the 3%
  // A social media creator hosts their pool's pods without holding a slot.
  if (pod.creatorPoolId) return pod.creatorId ? { userId: pod.creatorId, name: pod.creatorName || 'Creator' } : null;
  const m = (pod.members || []).find(x => x && x.userId === pod.createdBy);
  return m ? { userId: m.userId, name: m.displayName } : null;
}

// ---------------------------------------------------------------------------
// Earning and reversing (hooks from directPayFees.ts)
// ---------------------------------------------------------------------------

/** What is currently owed for one fee: rewards (not voided) less clawbacks. */
function netForFee(feeId: string): number {
  return round2(rewards.filter(r => r.feeId === feeId && r.status !== 'VOID').reduce((t, r) => t + r.amountUsd, 0));
}

/** Platform (PAYOUT) fees were paid: the host earns 3% of each payment. */
export function payoutFeesPaid(fees: DirectPayFee[], now: Date = new Date()): HostReward[] {
  if (!deps) return [];
  const d = need();
  const made: HostReward[] = [];
  const nowIso = now.toISOString();
  for (const f of fees) {
    if (f.kind !== 'PAYOUT') continue;
    const pod = podById(f.podId);
    const host = pod ? hostOf(pod) : null;
    if (!pod || !host) continue;
    if (f.userId === host.userId) continue; // not on the host's own payout week
    if (netForFee(f.id) > 0.005) continue; // already earned
    const hostUser = userById(host.userId);
    const reason = hostUser ? d.ineligibleReason(hostUser, pod) : 'The host\'s account no longer exists';
    const n = rewards.filter(r => r.feeId === f.id).length + 1;
    const r: HostReward = {
      id: `hr_${f.id}_${n}`, hostUserId: host.userId, hostName: host.name, podId: pod.id, podName: pod.name, cycleWeek: f.cycleWeek,
      feeId: f.id, baseUsd: f.baseUsd, amountUsd: round2(f.baseUsd * HOST_REWARD_RATE), kind: 'REWARD',
      status: reason ? 'VOID' : 'EARNED', ...(reason ? { voidReason: reason } : {}), createdAt: nowIso, updatedAt: nowIso,
    };
    rewards.push(r);
    made.push(r);
  }
  if (made.length) d.persist();
  return made;
}

/** A paid platform fee bill was returned: unpaid rewards are voided, paid ones taken back. */
export function payoutFeesReturned(fees: DirectPayFee[], now: Date = new Date()): void {
  if (!deps) return;
  const nowIso = now.toISOString();
  for (const f of fees) {
    if (f.kind !== 'PAYOUT') continue;
    for (const r of rewards.filter(x => x.feeId === f.id && x.kind === 'REWARD' && x.status !== 'VOID')) {
      if (rewards.some(x => x.kind === 'CLAWBACK' && x.feeId === f.id && x.id === `${r.id}_back`)) continue;
      if (r.status === 'EARNED') {
        r.status = 'VOID';
        r.voidReason = 'Returned: the platform fee it came from was returned';
        r.updatedAt = nowIso;
      } else {
        rewards.push({ ...r, id: `${r.id}_back`, amountUsd: -r.amountUsd, kind: 'CLAWBACK', status: 'EARNED', voidReason: undefined, payoutId: undefined, createdAt: nowIso, updatedAt: nowIso });
      }
    }
  }
  need().persist();
}

// ---------------------------------------------------------------------------
// Paying hosts
// ---------------------------------------------------------------------------

const monthKey = (at: Date) => { const p = tzParts(at, DIRECT_PAY_TIMEZONE); return p.y * 12 + p.m; };

/** Paid monthly (earned in an earlier month), or once the pod has ended. Clawbacks net at once. */
function payable(r: HostReward, now: Date): boolean {
  if (r.status !== 'EARNED') return false;
  if (r.kind === 'CLAWBACK') return true;
  const pod = podById(r.podId);
  return monthKey(new Date(r.createdAt)) < monthKey(now) || !pod || pod.status !== 'ACTIVE';
}

function gatherPayouts(now: Date): number {
  const nowIso = now.toISOString();
  let made = 0;
  const hosts = Array.from(new Set(rewards.filter(r => r.status === 'EARNED').map(r => r.hostUserId)));
  for (const hostId of hosts) {
    if (payouts.some(p => p.hostUserId === hostId && (p.status === 'PROCESSING' || p.status === 'NEEDS_REVIEW'))) continue;
    const ready = rewards.filter(r => r.hostUserId === hostId && payable(r, now));
    const total = round2(ready.reduce((t, r) => t + r.amountUsd, 0));
    if (!ready.some(r => r.kind === 'REWARD') || total <= 0.005) continue;
    // Not attempted yet: add to the waiting payout rather than open a second one.
    let po = payouts.find(p => p.hostUserId === hostId && p.status === 'AWAITING_ACCOUNT' && p.attempts === 0);
    if (po) {
      po.rewardIds.push(...ready.map(r => r.id));
      po.amountUsd = round2(po.amountUsd + total);
      po.updatedAt = nowIso;
    } else {
      const n = payouts.filter(p => p.hostUserId === hostId).length + 1;
      const id = `hrpay_${hostId}_${n}`;
      po = {
        id, hostUserId: hostId, hostName: ready[0].hostName, rewardIds: ready.map(r => r.id), amountUsd: total,
        status: 'AWAITING_ACCOUNT', transferKey: `${id}_1`, attempts: 0, createdAt: nowIso, updatedAt: nowIso,
      };
      payouts.push(po);
      made += 1;
    }
    for (const r of ready) { r.status = 'PAYING'; r.payoutId = po.id; r.updatedAt = nowIso; }
  }
  return made;
}

function remind(po: HostRewardPayout, now: Date, taxForm = false): void {
  const d = need();
  if (po.lastReminderAt && now.getTime() - new Date(po.lastReminderAt).getTime() < REWARD_REMINDER_MS) return;
  po.lastReminderAt = now.toISOString();
  const waiting = round2(payouts.filter(x => x.hostUserId === po.hostUserId && x.status === 'AWAITING_ACCOUNT').reduce((t, x) => t + x.amountUsd, 0));
  if (taxForm) {
    d.notify(po.hostUserId, 'PAYOUT_READY', `Add your tax details to be paid ${money(waiting)}`,
      `You've earned ${money(waiting)} for hosting your pods. Add your tax details (W-9) in your Creator dashboard, and we'll pay it automatically.`, { payoutId: po.id });
    d.email(userById(po.hostUserId), 'host_reward_tax_form', `Add your tax details to be paid ${money(waiting)}`,
      `You've earned ${money(waiting)} for hosting your pods: 3% of the payments your followers received, out of MutualPool's platform fee.\n\nTo receive it, open your Creator dashboard in MutualPool and add your tax details (W-9). We pay it automatically once they're on file.`);
    return;
  }
  d.notify(po.hostUserId, 'PAYOUT_READY', `Your Host Reward: ${money(waiting)}`,
    `You've earned ${money(waiting)} in Host Rewards for hosting your pods. Set up your Stripe payout account in "How you pay and get paid" to receive it. It's paid automatically as soon as the account is ready.`, { payoutId: po.id });
  d.email(userById(po.hostUserId), 'host_reward_waiting', `Your Host Reward: ${money(waiting)}`,
    `You've earned ${money(waiting)} in Host Rewards: 3% of the payments your pod members received, out of MutualPool's platform fee.\n\nTo receive it, open MutualPool, go to "How you pay and get paid" and set up your Stripe payout account (a few minutes: your name, date of birth and bank account). We pay it automatically as soon as the account is ready. There's no deadline.\n\nHost Rewards are taxable income.`);
}

async function processPayout(po: HostRewardPayout, now: Date): Promise<'PAID' | 'WAITING' | 'FAILED' | 'SKIPPED'> {
  const d = need();
  if (po.status !== 'AWAITING_ACCOUNT' && po.status !== 'PROCESSING') return 'SKIPPED';
  const t = now.getTime();
  if (po.lastAttemptAt) {
    const wait = po.failureReason?.startsWith('Refused') ? REFUSAL_RETRY_MS : UNCLEAR_RETRY_MS;
    if (t - new Date(po.lastAttemptAt).getTime() < wait) return 'SKIPPED';
  }
  const host = userById(po.hostUserId);
  if (host && po.attempts === 0 && d.needsTaxForm?.(host, rewards.filter(r => po.rewardIds.includes(r.id)).map(r => r.podId))) {
    remind(po, now, true);
    return 'WAITING';
  }
  const account = host ? d.payoutAccount(host) : null;
  if (!account) {
    if (po.status === 'PROCESSING' && po.attempts > 0) return 'SKIPPED'; // an attempt is outstanding; keep its key
    po.status = 'AWAITING_ACCOUNT';
    remind(po, now);
    return 'WAITING';
  }
  if (po.status === 'PROCESSING' && po.firstAttemptAt && t - new Date(po.firstAttemptAt).getTime() > REWARD_KEY_REUSE_WINDOW_MS) {
    po.status = 'NEEDS_REVIEW';
    po.updatedAt = now.toISOString();
    d.notifyAdmins('Host Reward payment needs review', `The ${money(po.amountUsd)} Host Reward payment to ${po.hostName} wasn't confirmed by Stripe within a day. Check Stripe for transfers with key ${po.transferKey}, then mark it paid or retry it in Admin Ops.`, { payoutId: po.id });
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
      destinationAccountId: account, amountUsd: po.amountUsd, idempotencyKey: po.transferKey,
      description: `MutualPool Host Reward (${po.rewardIds.length} payment${po.rewardIds.length === 1 ? '' : 's'})`,
      metadata: { kind: 'host_reward', payoutId: po.id, hostUserId: po.hostUserId },
    });
    markPaid(po, r.id, new Date());
    d.notify(po.hostUserId, 'PAYOUT_RECEIVED', `Host Reward paid: ${money(po.amountUsd)}`,
      `MutualPool sent you ${money(po.amountUsd)} in Host Rewards. It reaches your bank on Stripe's normal payout schedule.`, { payoutId: po.id });
    d.audit(undefined, 'SYSTEM', 'MutualPool Host Rewards', 'HOST_REWARD_PAID', `Paid ${po.hostName} ${money(po.amountUsd)} in Host Rewards (transfer ${r.id}).`, { payoutId: po.id, transferId: r.id });
    return 'PAID';
  } catch (err: any) {
    const message = String(err?.message || err).slice(0, 300);
    const refused = ['StripeInvalidRequestError', 'StripePermissionError', 'StripeAuthenticationError', 'StripeCardError'].includes(err?.type)
      || (typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 500 && err.statusCode !== 408 && err.statusCode !== 429);
    po.updatedAt = new Date().toISOString();
    if (refused) {
      const n = Number(po.transferKey.split('_').pop()) || 1;
      po.transferKey = `${po.id}_${n + 1}`;
      delete po.firstAttemptAt;
      if (err?.code === 'balance_insufficient') {
        po.failureReason = 'Refused: MutualPool\'s Stripe balance is too low';
        d.notifyAdmins('🚨 Stripe balance too low for a Host Reward', `Stripe refused the ${money(po.amountUsd)} Host Reward payment to ${po.hostName}: MutualPool's available Stripe balance is too low. Add funds in Stripe; it retries every hour.`, { payoutId: po.id });
        return 'FAILED';
      }
      po.failureReason = `Refused: ${message}`;
      po.refusals = (po.refusals || 0) + 1;
      if (po.refusals >= MAX_REFUSALS) {
        po.status = 'NEEDS_REVIEW';
        d.notifyAdmins('Host Reward payment refused by Stripe', `Stripe refused the ${money(po.amountUsd)} Host Reward payment to ${po.hostName} ${po.refusals} times (last: ${message}). Check it, then retry it in Admin Ops.`, { payoutId: po.id });
      }
    } else {
      po.failureReason = `Unclear: ${message}`;
      d.incident('host_reward_payout_unclear', `Host Reward payout ${po.id} got an unclear Stripe error: ${message}`, { payoutId: po.id });
    }
    return 'FAILED';
  }
}

function markPaid(po: HostRewardPayout, transferId: string, at: Date): void {
  const atIso = at.toISOString();
  po.status = 'PAID';
  po.transferId = transferId;
  po.paidAt = atIso;
  po.updatedAt = atIso;
  delete po.failureReason;
  for (const r of rewards.filter(x => po.rewardIds.includes(x.id))) { r.status = 'PAID'; r.updatedAt = atIso; }
}

let running = false;

/** Runs every minute: groups payable rewards into payouts and pays them. */
export async function hostRewardTick(now: Date = new Date()): Promise<{ paid: number; waiting: number }> {
  const out = { paid: 0, waiting: 0 };
  if (running || !deps) return out;
  running = true;
  try {
    if (gatherPayouts(now)) need().persist();
    for (const po of payouts.filter(p => p.status === 'AWAITING_ACCOUNT' || p.status === 'PROCESSING')) {
      const r = await processPayout(po, now);
      if (r === 'PAID') out.paid += 1;
      if (r === 'WAITING') out.waiting += 1;
    }
    if (out.paid || out.waiting) need().persist();
  } finally {
    running = false;
  }
  return out;
}

/** Admin: RETRY a payout in review (new key), or MARK_PAID after finding the transfer in Stripe. */
export function adminPayoutAction(admin: User, id: string, action: unknown, input: { transferId?: unknown } = {}, now: Date = new Date()): HostRewardPayout {
  const po = payouts.find(p => p.id === id);
  if (!po) throw new HostRewardError(404, 'PAYOUT_NOT_FOUND', 'Payout not found.');
  if (action === 'RETRY') {
    if (po.status !== 'NEEDS_REVIEW') throw new HostRewardError(409, 'NOT_IN_REVIEW', 'Only payouts in review can be retried.');
    const n = Number(po.transferKey.split('_').pop()) || 1;
    po.transferKey = `${po.id}_${n + 1}`;
    po.status = 'AWAITING_ACCOUNT';
    delete po.refusals; delete po.lastAttemptAt; delete po.firstAttemptAt; delete po.failureReason;
  } else if (action === 'MARK_PAID') {
    if (po.status !== 'NEEDS_REVIEW' && po.status !== 'PROCESSING') throw new HostRewardError(409, 'NOT_IN_REVIEW', 'Only payouts in progress or in review can be marked paid.');
    const transferId = typeof input.transferId === 'string' ? input.transferId.trim() : '';
    if (!/^tr_[A-Za-z0-9]+$/.test(transferId)) throw new HostRewardError(400, 'TRANSFER_ID_REQUIRED', 'Enter the Stripe transfer id (tr_…).');
    markPaid(po, transferId, now);
  } else {
    throw new HostRewardError(400, 'INVALID_ACTION', 'action must be RETRY or MARK_PAID.');
  }
  po.updatedAt = now.toISOString();
  need().audit(undefined, admin.id, admin.displayName, 'HOST_REWARD_PAYOUT_ADMIN', `${String(action)} on the ${money(po.amountUsd)} Host Reward payment to ${po.hostName}.`, { payoutId: po.id, action });
  need().persist();
  return po;
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

const sum = (list: HostReward[]) => round2(list.reduce((t, r) => t + r.amountUsd, 0));

/** What a host has earned from each of their pods (rewards less anything taken back). */
export function earningsByPod(hostUserId: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rewards) {
    if (r.hostUserId === hostUserId && r.status !== 'VOID') out.set(r.podId, round2((out.get(r.podId) || 0) + r.amountUsd));
  }
  return out;
}

/** Rewards paid to a host in a calendar year (UTC) from the pods that match, for the 1099-NEC. */
export function paidInYearUsd(hostUserId: string, year: number, podMatches: (podId: string) => boolean): number {
  const paidIds = new Set(payouts
    .filter(p => p.hostUserId === hostUserId && p.status === 'PAID' && p.paidAt && new Date(p.paidAt).getUTCFullYear() === year)
    .flatMap(p => p.rewardIds));
  return sum(rewards.filter(r => paidIds.has(r.id) && podMatches(r.podId)));
}

/** The host's side, for "How you pay and get paid". */
export function memberView(user: User) {
  const mine = rewards.filter(r => r.hostUserId === user.id && r.status !== 'VOID');
  if (!mine.length && !payouts.some(p => p.hostUserId === user.id)) return null;
  return {
    ratePct: HOST_REWARD_RATE * 100,
    earnedUsd: sum(mine.filter(r => r.status === 'EARNED')),
    paidUsd: sum(mine.filter(r => r.status === 'PAID')),
    waitingForAccountUsd: round2(payouts.filter(p => p.hostUserId === user.id && p.status === 'AWAITING_ACCOUNT').reduce((t, p) => t + p.amountUsd, 0)),
    processingUsd: round2(payouts.filter(p => p.hostUserId === user.id && (p.status === 'PROCESSING' || p.status === 'NEEDS_REVIEW')).reduce((t, p) => t + p.amountUsd, 0)),
    hasPayoutAccount: Boolean(need().payoutAccount(user)),
    recent: mine.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8)
      .map(r => ({ id: r.id, podName: r.podName, cycleWeek: r.cycleWeek, amountUsd: r.amountUsd, kind: r.kind, status: r.status, createdAt: r.createdAt })),
  };
}

/** The pod page: who hosts, and (for the host) what this pod has earned them. */
export function podView(pod: Pod, viewer: User) {
  const host = hostOf(pod);
  if (!host) return null;
  const here = rewards.filter(r => r.podId === pod.id && r.status !== 'VOID');
  return {
    hostUserId: host.userId,
    hostName: host.name,
    ratePct: HOST_REWARD_RATE * 100,
    ...(viewer.id === host.userId ? { mine: { earnedUsd: sum(here.filter(r => r.status === 'EARNED' || r.status === 'PAYING')), paidUsd: sum(here.filter(r => r.status === 'PAID')) } } : {}),
  };
}

export function adminView() {
  const live = rewards.filter(r => r.status !== 'VOID');
  return {
    ratePct: HOST_REWARD_RATE * 100,
    totals: { earnedUsd: sum(live.filter(r => r.status === 'EARNED')), payingUsd: sum(live.filter(r => r.status === 'PAYING')), paidUsd: sum(live.filter(r => r.status === 'PAID')), voidUsd: sum(rewards.filter(r => r.status === 'VOID')) },
    payoutsNeedingAttention: payouts.filter(p => p.status !== 'PAID').sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(p => ({ id: p.id, hostName: p.hostName, amountUsd: p.amountUsd, status: p.status, failureReason: p.failureReason || null, transferKey: p.transferKey, attempts: p.attempts, createdAt: p.createdAt })),
    recentPayouts: payouts.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20)
      .map(p => ({ id: p.id, hostName: p.hostName, amountUsd: p.amountUsd, status: p.status, paidAt: p.paidAt || null, createdAt: p.createdAt })),
    recentVoids: rewards.filter(r => r.status === 'VOID').slice(-10).map(r => ({ id: r.id, hostName: r.hostName, podName: r.podName, amountUsd: r.amountUsd, voidReason: r.voidReason || null })),
  };
}

