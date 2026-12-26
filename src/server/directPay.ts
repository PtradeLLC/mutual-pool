// Direct Pay: the tracking-only payment mode (TRACKING_ONLY_PLAN.md).
//
// MutualPool never holds or moves member money in these pods. Each week every
// member except that week's recipient pays the recipient directly, with Cash
// App, Venmo, PayPal or Zelle. MutualPool keeps the record:
//
//   Week opens (when the pod starts, then each time a week closes): one
//   payment record per payer, due at the end of Thursday (DIRECT_PAY_TIMEZONE).
//   Payer taps a pay button -> logged only ("opened Cash App"), never proof.
//   Payer taps "I paid"     -> SENT. Still not proof.
//   Recipient taps "Received" -> CONFIRMED. The only way a payment is
//   confirmed, apart from an admin resolving a review. Never automatic.
//   Recipient taps "Not received" -> DISPUTED, and admins are told.
//
// When the deadline passes, the week closes: payments never marked paid are
// late and a missed-payment default is recorded (the existing default
// controls then remove and restrict after DIRECT_PAY_GRACE_HOURS). Payments
// marked paid but not yet confirmed are NOT missed: the recipient keeps being
// reminded, and 48 hours after the deadline they go to the admin review queue.
// The next week opens at once; after the last week the pod completes.

import crypto from 'crypto';
import type { DirectPayment, PayoutMethod, PayoutMethodType, Pod, PodMembership, User, NotificationType } from '../types';

const env: Record<string, string | undefined> = typeof process !== 'undefined' && process.env ? process.env : {};
const hoursEnv = (name: string, fallback: number): number => {
  const n = Number(env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** New pods use Direct Pay when DIRECT_PAY_ENABLED=true (it takes precedence over bank payments). */
export function directPayEnabled(): boolean {
  return String(env.DIRECT_PAY_ENABLED || '').toLowerCase() === 'true';
}
export const isDirectPod = (pod?: Pod | null): boolean => Boolean(pod && pod.paymentRail === 'DIRECT');
/** The Pod Agreement members sign for Direct Pay pods (src/components/PodAgreementModal.tsx). */
export const DIRECT_PAY_AGREEMENT_VERSION = 'direct-pay-v3-2026-12';

export const DIRECT_PAY_TIMEZONE = env.DIRECT_PAY_TIMEZONE || 'America/New_York';
/** Time after the deadline before a member who never paid is removed (decided: 48h). */
export const DIRECT_PAY_GRACE_MS = hoursEnv('DIRECT_PAY_GRACE_HOURS', 48) * HOUR_MS;
/** A payment marked paid but unconfirmed goes to admin review this long after it was due (or sent, if later). */
export const DIRECT_PAY_ESCALATE_MS = hoursEnv('DIRECT_PAY_ESCALATE_HOURS', 48) * HOUR_MS;
/** A week's deadline is the first end-of-Thursday at least this far after it opens. */
export const DIRECT_PAY_MIN_LEAD_MS = 4 * DAY_MS;

export const PAYOUT_METHOD_TYPES: readonly PayoutMethodType[] = ['CASHAPP', 'VENMO', 'PAYPAL', 'ZELLE'];
export const PAYOUT_METHOD_LABELS: Record<PayoutMethodType, string> = {
  CASHAPP: 'Cash App',
  VENMO: 'Venmo',
  PAYPAL: 'PayPal',
  ZELLE: 'Zelle',
};

export class DirectPayError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Payout methods (pure)
// ---------------------------------------------------------------------------

const stripUrl = (raw: string, prefixes: RegExp[]): string => {
  let s = raw.trim();
  s = s.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  for (const p of prefixes) s = s.replace(p, '');
  return s.replace(/[/?#].*$/, '').trim();
};

/** Normalizes a handle for its type, or returns null if it isn't valid. */
export function normalizeHandle(type: PayoutMethodType, raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const input = raw.trim();
  if (!input || input.length > 120) return null;
  switch (type) {
    case 'CASHAPP': {
      const s = stripUrl(input, [/^cash\.app\//i]).replace(/^\$/, '');
      return /^[A-Za-z0-9_-]{1,20}$/.test(s) && /[A-Za-z]/.test(s) ? s : null;
    }
    case 'VENMO': {
      const s = stripUrl(input, [/^(account\.)?venmo\.com\//i, /^u\//i]).replace(/^@/, '');
      return /^[A-Za-z0-9_-]{5,30}$/.test(s) ? s : null;
    }
    case 'PAYPAL': {
      const s = stripUrl(input, [/^paypal\.me\//i, /^paypal\.com\/paypalme\//i]).replace(/^@/, '');
      return /^[A-Za-z0-9]{1,20}$/.test(s) ? s : null;
    }
    case 'ZELLE': {
      if (input.includes('@')) {
        const e = input.toLowerCase();
        return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/.test(e) ? e : null;
      }
      const digits = input.replace(/\D/g, '');
      const ten = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
      return /^[2-9]\d{2}[2-9]\d{6}$/.test(ten) ? `+1${ten}` : null;
    }
    default:
      return null;
  }
}

export type PayoutMethodsResult = { ok: true; methods: PayoutMethod[] } | { ok: false; message: string };

/** Validates the member's full list of payout methods (one per app, each confirmed as theirs). */
export function validatePayoutMethods(input: unknown, now: Date = new Date(), previous: PayoutMethod[] = []): PayoutMethodsResult {
  if (!Array.isArray(input)) return { ok: false, message: 'methods must be a list.' };
  if (input.length > PAYOUT_METHOD_TYPES.length) return { ok: false, message: 'Add at most one account per app.' };
  const seen = new Set<PayoutMethodType>();
  const out: PayoutMethod[] = [];
  for (const raw of input) {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const type = r.type as PayoutMethodType;
    if (!PAYOUT_METHOD_TYPES.includes(type)) return { ok: false, message: 'Choose Cash App, Venmo, PayPal or Zelle.' };
    if (seen.has(type)) return { ok: false, message: `Add only one ${PAYOUT_METHOD_LABELS[type]} account.` };
    seen.add(type);
    const handle = normalizeHandle(type, r.handle);
    if (!handle) {
      const hint: Record<PayoutMethodType, string> = {
        CASHAPP: 'a $cashtag like $AnaExample',
        VENMO: 'a Venmo username like @Ana-Example (5 to 30 characters)',
        PAYPAL: 'your paypal.me name, like AnaExample',
        ZELLE: 'the email address or US mobile number your Zelle is enrolled with',
      };
      return { ok: false, message: `Enter ${hint[type]}.` };
    }
    const accountName = typeof r.accountName === 'string' ? r.accountName.trim().replace(/\s+/g, ' ') : '';
    if (accountName.length < 2 || accountName.length > 80) {
      return { ok: false, message: `Enter the name your ${PAYOUT_METHOD_LABELS[type]} account shows to people paying you.` };
    }
    if (r.confirmed !== true) {
      return { ok: false, message: `Confirm that the ${PAYOUT_METHOD_LABELS[type]} account is yours and shows the name "${accountName}".` };
    }
    // Keep the original confirmation time when nothing about the account changed.
    const prev = previous.find(p => p.type === type && p.handle === handle && p.accountName === accountName);
    out.push({ type, handle, accountName, confirmedAt: prev?.confirmedAt || now.toISOString() });
  }
  return { ok: true, methods: out };
}

/** Text for an amount in a payment link: 20 -> "20", 20.5 -> "20.50". */
export function amountText(amountUsd: number): string {
  const cents = Math.round(amountUsd * 100);
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

/** The note MutualPool suggests for a payment. Kept short and free of pod details (Venmo notes can be public). */
export function paymentNote(p: Pick<DirectPayment, 'cycleWeek' | 'reference'>): string {
  return `MutualPool Wk ${p.cycleWeek} ${p.reference}`;
}

/** A link that opens the app with the recipient and amount filled in, or null (Zelle has none). */
export function payLink(method: Pick<PayoutMethod, 'type' | 'handle'>, amountUsd: number, note: string): string | null {
  const amt = amountText(amountUsd);
  const h = encodeURIComponent(method.handle);
  switch (method.type) {
    case 'CASHAPP': return `https://cash.app/$${h}/${amt}`;
    case 'VENMO': return `https://venmo.com/${h}?txn=pay&amount=${amt}&note=${encodeURIComponent(note)}`;
    case 'PAYPAL': return `https://paypal.me/${h}/${amt}USD`;
    default: return null;
  }
}

/** How a handle is shown to payers. */
export function displayHandle(method: Pick<PayoutMethod, 'type' | 'handle'>): string {
  switch (method.type) {
    case 'CASHAPP': return `$${method.handle}`;
    case 'VENMO': return `@${method.handle}`;
    case 'PAYPAL': return `paypal.me/${method.handle}`;
    case 'ZELLE': {
      const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(method.handle);
      return m ? `(${m[1]}) ${m[2]}-${m[3]}` : method.handle;
    }
    default: return method.handle;
  }
}

/** Short code for the payment note, stable for a payer, pod and week. */
export function paymentReference(podId: string, cycleWeek: number, payerUserId: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.createHash('sha256').update(`${podId}:${cycleWeek}:${payerUserId}`).digest();
  let code = '';
  for (let i = 0; i < 4; i++) code += alphabet[bytes[i] % alphabet.length];
  return `MP-${code}`;
}

// ---------------------------------------------------------------------------
// Deadlines (pure)
// ---------------------------------------------------------------------------

export function tzParts(at: Date, tz: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(at)) p[part.type] = part.value;
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour), mi: Number(p.minute), s: Number(p.second) };
}

/** Offset of the time zone from UTC at that instant, in ms (e.g. -4h in New York summer). */
export function tzOffsetMs(at: Date, tz: string): number {
  const p = tzParts(at, tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(at.getTime() / 1000) * 1000;
}

/** The instant of local midnight at the start of y-m-d in the time zone. */
export function localMidnight(y: number, m: number, d: number, tz: string): Date {
  const guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  const first = guess - tzOffsetMs(new Date(guess), tz);
  const second = guess - tzOffsetMs(new Date(first), tz);
  return new Date(second);
}

/** End of the first Thursday (local) that is at least minLeadMs after `from`. */
export function directPayDueAt(from: Date, tz: string = DIRECT_PAY_TIMEZONE, minLeadMs: number = DIRECT_PAY_MIN_LEAD_MS): Date {
  const p = tzParts(from, tz);
  const dow = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(); // 0 = Sunday
  let daysToThursday = (4 - dow + 7) % 7;
  for (let i = 0; i < 6; i++) {
    const friday = new Date(Date.UTC(p.y, p.m - 1, p.d + daysToThursday + 1));
    const end = localMidnight(friday.getUTCFullYear(), friday.getUTCMonth() + 1, friday.getUTCDate(), tz);
    if (end.getTime() - from.getTime() >= minLeadMs) return end;
    daysToThursday += 7;
  }
  return new Date(from.getTime() + 7 * DAY_MS);
}

// ---------------------------------------------------------------------------
// Records and rules
// ---------------------------------------------------------------------------

let payments: DirectPayment[] = [];
/** Persisted as the `directPayments` collection. */
export const directPayCollection = {
  get: (): DirectPayment[] => payments,
  set: (docs: DirectPayment[]): void => { payments = Array.isArray(docs) ? docs : []; },
};

export interface DirectPayDeps {
  users: () => User[];
  pods: () => Pod[];
  audit: (podId: string, userId: string, userName: string, action: string, message: string, meta?: Record<string, unknown>) => void;
  notify: (userId: string, pod: Pod | null, type: NotificationType, title: string, message: string, metadata?: Record<string, unknown>) => void;
  email: (user: User | undefined, kind: string, subject: string, text: string) => void;
  chat: (pod: Pod, content: string, metadata?: Record<string, unknown>) => void;
  notifyAdmins: (title: string, message: string, pod: Pod | null, metadata?: Record<string, unknown>) => void;
  /** Records the missed-payment default for a payer who never marked the week paid; returns its id. */
  recordMissed: (pod: Pod, member: PodMembership, payment: DirectPayment) => string | null;
  /** A late payment was confirmed: settle the default it created. */
  settleMissed: (defaultId: string, payment: DirectPayment) => void;
  onCompleted: (pod: Pod) => void;
  /** A payment was confirmed (by the recipient or an admin): MutualPool's fees on it are now owed. */
  onConfirmed?: (payment: DirectPayment, now: Date) => void;
  persist: () => void;
}

let deps: DirectPayDeps | null = null;
export function initDirectPay(d: DirectPayDeps): void { deps = d; }
function need(): DirectPayDeps {
  if (!deps) throw new Error('directPay not initialised');
  return deps;
}

const userById = (id: string) => need().users().find(u => u && u.id === id);
const podById = (id: string) => need().pods().find(p => p && p.id === id) || null;
const money = (n: number) => `$${n.toFixed(2)}`;
const newId = () => `dp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

export function weekRecipient(pod: Pod, week = pod.currentCycleWeek || 1): PodMembership | undefined {
  return (pod.members || []).find(m => m && m.rotationIndex === week - 1);
}

export function podPayments(podId: string, week?: number): DirectPayment[] {
  return payments.filter(p => p.podId === podId && (week === undefined || p.cycleWeek === week));
}

export function findPayment(id: string): DirectPayment | undefined {
  return payments.find(p => p.id === id);
}

/** Members missing a payout method (a pod can't start until everyone can be paid). */
export function membersWithoutPayoutMethod(pod: Pod): PodMembership[] {
  return (pod.members || []).filter(m => !(userById(m.userId)?.payoutMethods?.length));
}

/** Opens a week: one payment per member except the recipient. Idempotent per pod and week. */
export function openWeek(pod: Pod, now: Date = new Date()): DirectPayment[] {
  const d = need();
  const week = pod.currentCycleWeek || 1;
  const existing = podPayments(pod.id, week);
  const dueAt = existing[0]?.dueAt || directPayDueAt(now).toISOString();
  pod.directWeek = { cycleWeek: week, openedAt: pod.directWeek?.cycleWeek === week ? pod.directWeek.openedAt : now.toISOString(), dueAt };
  if (existing.length > 0) return existing;
  const rec = weekRecipient(pod, week);
  if (!rec) {
    d.notifyAdmins('⚠️ Direct Pay week has no recipient', `"${pod.name}" week ${week} has no member in rotation slot ${week}. No payments were opened.`, pod, { cycleWeek: week });
    return [];
  }
  const amount = Number(pod.depositTier) || 0;
  const nowIso = now.toISOString();
  const created: DirectPayment[] = [];
  for (const m of pod.members) {
    if (!m || m.userId === rec.userId) continue;
    const p: DirectPayment = {
      id: newId(),
      podId: pod.id,
      podName: pod.name,
      cycleWeek: week,
      payerUserId: m.userId,
      payerName: m.displayName,
      recipientUserId: rec.userId,
      recipientName: rec.displayName,
      amountUsd: amount,
      currency: 'USD',
      reference: paymentReference(pod.id, week, m.userId),
      status: 'DUE',
      dueAt,
      createdAt: nowIso,
      updatedAt: nowIso,
      reminders: [],
      nudges: [],
    };
    payments.push(p);
    created.push(p);
  }
  const dueText = dueLabel(dueAt);
  for (const p of created) {
    d.notify(p.payerUserId, pod, 'DEPOSIT_DUE', `Week ${week}: pay ${rec.displayName} ${money(amount)}`,
      `It's ${rec.displayName}'s payout week in "${pod.name}". Send ${money(amount)} by ${dueText} with Cash App, Venmo, PayPal or Zelle from the pod page, then tap "I paid".`,
      { paymentId: p.id, cycleWeek: week });
  }
  d.notify(rec.userId, pod, 'PAYOUT_READY', `Your payout week in "${pod.name}"`,
    `${created.length} member${created.length === 1 ? '' : 's'} will each send you ${money(amount)} (${money(amount * created.length)} in total) by ${dueText}. Confirm each payment on the pod page when it arrives.`,
    { cycleWeek: week });
  d.chat(pod, `Week ${week} is open: ${rec.displayName} receives this week. Everyone else sends ${money(amount)} by ${dueText}.`, { kind: 'direct_pay_week_open', cycleWeek: week });
  d.audit(pod.id, 'SYSTEM', 'MutualPool Direct Pay', 'DIRECT_PAY_WEEK_OPENED',
    `Week ${week} opened: ${created.length} payment(s) of ${money(amount)} to ${rec.displayName}, due ${dueAt}.`,
    { cycleWeek: week, recipientUserId: rec.userId, payments: created.length, dueAt });
  return created;
}

/**
 * Opens one payment for a member who is no longer in the rotation but still
 * owes this week (a member removed after their payout, in a safety-net pod:
 * src/server/safetyNet.ts covers it at once). No reminders are sent.
 */
export function addPaymentFor(pod: Pod, week: number, payer: { userId: string; displayName: string }, now: Date = new Date()): DirectPayment | null {
  const rec = weekRecipient(pod, week);
  if (!rec || rec.userId === payer.userId) return null;
  if (podPayments(pod.id, week).some(p => p.payerUserId === payer.userId)) return null;
  const nowIso = now.toISOString();
  const p: DirectPayment = {
    id: newId(),
    podId: pod.id,
    podName: pod.name,
    cycleWeek: week,
    payerUserId: payer.userId,
    payerName: payer.displayName,
    recipientUserId: rec.userId,
    recipientName: rec.displayName,
    amountUsd: Number(pod.depositTier) || 0,
    currency: 'USD',
    reference: paymentReference(pod.id, week, payer.userId),
    status: 'DUE',
    dueAt: pod.directWeek?.dueAt || directPayDueAt(now).toISOString(),
    createdAt: nowIso,
    updatedAt: nowIso,
    reminders: [],
    nudges: [],
  };
  payments.push(p);
  return p;
}

/**
 * A member who filled an open seat (src/server/podVacancy.ts) pays a week's
 * recipient the payment the removed member would have made. Past weeks are
 * marked catch-up. Idempotent per pod, week and payer.
 */
export function addCatchUpPayment(pod: Pod, week: number, recipient: { userId: string; displayName: string }, payer: { userId: string; displayName: string }, dueAt: Date, now: Date = new Date()): DirectPayment | null {
  if (recipient.userId === payer.userId) return null;
  if (podPayments(pod.id, week).some(p => p.payerUserId === payer.userId)) return null;
  const nowIso = now.toISOString();
  const p: DirectPayment = {
    id: newId(),
    podId: pod.id,
    podName: pod.name,
    cycleWeek: week,
    payerUserId: payer.userId,
    payerName: payer.displayName,
    recipientUserId: recipient.userId,
    recipientName: recipient.displayName,
    amountUsd: Number(pod.depositTier) || 0,
    currency: 'USD',
    reference: paymentReference(pod.id, week, payer.userId),
    status: 'DUE',
    dueAt: dueAt.toISOString(),
    createdAt: nowIso,
    updatedAt: nowIso,
    reminders: [],
    nudges: [],
    ...(week < (pod.currentCycleWeek || 1) ? { catchUp: true } : {}),
  };
  payments.push(p);
  return p;
}

/** Who received in a week: from that week's payments, else the rotation slot. */
export function recipientOfWeek(pod: Pod, week: number): PodMembership | undefined {
  const fromPayments = payments.find(p => p.podId === pod.id && p.cycleWeek === week && !p.catchUp)?.recipientUserId;
  return (fromPayments && pod.members.find(m => m && m.userId === fromPayments)) || weekRecipient(pod, week);
}

/**
 * A member left the rotation before their payout: payments they hadn't missed
 * are cancelled (the pod just gets smaller). Returns the cancelled weeks.
 */
export function cancelOpenPayments(pod: Pod, member: { userId: string; displayName: string }): number[] {
  const cancel = payments.filter(p => p.podId === pod.id && p.payerUserId === member.userId && p.status === 'DUE' && !p.late && !p.defaultId);
  if (cancel.length) {
    payments = payments.filter(p => !cancel.includes(p));
    need().audit(pod.id, 'SYSTEM', 'MutualPool Direct Pay', 'DIRECT_PAY_PAYMENT_CANCELLED',
      `${member.displayName} was removed before their payout, so their ${cancel.length} open payment(s) (week ${cancel.map(p => p.cycleWeek).join(', ')}) were cancelled.`, { userId: member.userId });
  }
  return cancel.map(p => p.cycleWeek);
}

/** Why an admin can't remove this member from a running pod right now, or null. */
export function adminRemovalProblem(pod: Pod, member: PodMembership, behind: boolean): { error: string; message: string } | null {
  const mine = payments.filter(p => p.podId === pod.id);
  if (mine.some(p => p.payerUserId === member.userId && (p.status === 'SENT' || p.status === 'DISPUTED'))) {
    return { error: 'PAYMENT_UNCONFIRMED', message: `${member.displayName} says they sent a payment that hasn't been confirmed yet. Wait for the recipient to confirm it, or settle it in the Direct Pay review, then remove them.` };
  }
  if (!member.hasReceivedPayout && mine.some(p => p.recipientUserId === member.userId && (p.status === 'SENT' || p.status === 'DISPUTED' || p.status === 'CONFIRMED'))) {
    return { error: 'PAYOUT_WEEK_OPEN', message: `This is ${member.displayName}'s payout week and members have already sent them money. Wait until the week closes.` };
  }
  if (member.hasReceivedPayout && !behind) {
    return { error: 'PAID_AND_UP_TO_DATE', message: `${member.displayName} has already been paid and is up to date. Removing them now would make the safety net pay their remaining weeks. If they miss a payment, they're removed automatically.` };
  }
  return null;
}

const COVERED_MESSAGE = 'This payment was missed and MutualPool\'s safety net paid the recipient instead. It\'s now owed to MutualPool, not the recipient.';

/**
 * A member was removed from the pod. If they were this week's recipient, the
 * payments not yet sent to them go to the member who now holds this week's
 * slot (the rotation moved up). Payments already sent to them stay as they are.
 */
export function recipientRemoved(pod: Pod, removedUserId: string, now: Date = new Date()): void {
  const d = need();
  const w = pod.directWeek;
  if (!w || pod.status !== 'ACTIVE') return;
  const unsent = podPayments(pod.id, w.cycleWeek).filter(p => p.recipientUserId === removedUserId && p.status === 'DUE' && !p.late);
  if (unsent.length === 0) return;
  const next = weekRecipient(pod, w.cycleWeek);
  const nowIso = now.toISOString();
  for (const p of unsent) {
    if (!next || p.payerUserId === next.userId) {
      payments = payments.filter(x => x.id !== p.id);
      continue;
    }
    p.recipientUserId = next.userId;
    p.recipientName = next.displayName;
    p.updatedAt = nowIso;
    d.notify(p.payerUserId, pod, 'DEPOSIT_DUE', `Week ${w.cycleWeek}: now pay ${next.displayName}`,
      `This week's recipient in "${pod.name}" changed. Send your ${money(p.amountUsd)} to ${next.displayName} instead, by ${dueLabel(p.dueAt)}.`, { paymentId: p.id });
  }
  if (next) {
    const count = podPayments(pod.id, w.cycleWeek).filter(p => p.recipientUserId === next.userId).length;
    d.notify(next.userId, pod, 'PAYOUT_READY', `Your payout week in "${pod.name}" moved up`,
      `The rotation moved up, so this week is your payout week. ${count} member${count === 1 ? '' : 's'} will send you ${money(Number(pod.depositTier) || 0)} each by ${dueLabel(w.dueAt)}.`, { cycleWeek: w.cycleWeek });
    d.chat(pod, `This week's recipient is now ${next.displayName}.`, { kind: 'direct_pay_recipient_changed', cycleWeek: w.cycleWeek });
  }
  d.notifyAdmins('Direct Pay: this week’s recipient was removed', `A removed member was this week's recipient in "${pod.name}". ${unsent.length} unpaid payment(s) moved to ${next?.displayName || 'nobody'}.`, pod, { cycleWeek: w.cycleWeek });
}

/** "Thursday, Dec 10, 11:59 PM ET" style label for a deadline. */
export function dueLabel(dueAtIso: string, tz: string = DIRECT_PAY_TIMEZONE): string {
  const last = new Date(new Date(dueAtIso).getTime() - 60_000);
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(last);
  } catch {
    return last.toISOString();
  }
}

/** Closes the open week of an active Direct Pay pod whose deadline has passed, then opens the next. */
export function closeWeek(pod: Pod, now: Date = new Date()): boolean {
  const d = need();
  if (!isDirectPod(pod) || pod.status !== 'ACTIVE' || !pod.directWeek) return false;
  if (new Date(pod.directWeek.dueAt).getTime() > now.getTime()) return false;
  const week = pod.directWeek.cycleWeek;
  if ((pod.currentCycleWeek || 1) !== week) {
    // Out of step (should not happen): realign to the pod's week and reopen.
    openWeek(pod, now);
    return false;
  }
  const weekPayments = podPayments(pod.id, week);
  const nowIso = now.toISOString();
  const missedNames: string[] = [];
  for (const p of weekPayments) {
    // A payment with its own later deadline (a newcomer's first payment) is checked at that deadline.
    if (p.status !== 'DUE' || p.late || new Date(p.dueAt).getTime() > now.getTime()) continue;
    p.late = true;
    p.lateAt = nowIso;
    p.updatedAt = nowIso;
    missedNames.push(p.payerName);
    const member = pod.members.find(m => m && m.userId === p.payerUserId);
    if (member) {
      member.delinquencyStatus = 'GRACE_PERIOD';
      p.defaultId = d.recordMissed(pod, member, p) || undefined;
    }
  }
  const rec = pod.members.find(m => m && m.userId === weekPayments[0]?.recipientUserId) || weekRecipient(pod, week);
  const confirmed = weekPayments.filter(p => p.status === 'CONFIRMED');
  const waiting = weekPayments.filter(p => p.status === 'SENT' || p.status === 'DISPUTED');
  if (rec) {
    rec.hasReceivedPayout = true;
    rec.payoutCycleWeek = week;
    rec.payoutProcessedAt = nowIso;
    rec.payoutNetAmountUsd = round2(confirmed.reduce((s, p) => s + p.amountUsd, 0));
    const total = round2(weekPayments.reduce((s, p) => s + p.amountUsd, 0));
    d.notify(rec.userId, pod, 'PAYOUT_RECEIVED', `Week ${week} closed`,
      `${confirmed.length} of ${weekPayments.length} payments confirmed (${money(rec.payoutNetAmountUsd)} of ${money(total)}).${waiting.length ? ` ${waiting.length} marked paid and waiting for you to confirm.` : ''}${missedNames.length ? ` Not paid yet: ${missedNames.join(', ')}.` : ''}`,
      { cycleWeek: week });
  }
  if (missedNames.length) {
    d.chat(pod, `Week ${week} closed. Not marked paid by the deadline: ${missedNames.join(', ')}.`, { kind: 'direct_pay_week_late', cycleWeek: week });
  } else {
    d.chat(pod, `Week ${week} closed. Every member marked their payment to ${rec?.displayName || 'the recipient'} 🎉`, { kind: 'direct_pay_week_closed', cycleWeek: week });
  }
  d.audit(pod.id, 'SYSTEM', 'MutualPool Direct Pay', 'DIRECT_PAY_WEEK_CLOSED',
    `Week ${week} closed: ${confirmed.length} confirmed, ${waiting.length} awaiting confirmation, ${missedNames.length} not paid.`,
    { cycleWeek: week, confirmed: confirmed.length, waiting: waiting.length, late: missedNames.length });

  const total = pod.totalCycles || pod.members.length;
  if (week >= total) {
    pod.status = 'COMPLETED';
    delete pod.directWeek;
    for (const m of pod.members) {
      const u = userById(m.userId);
      if (u) u.completedPodsCount = (u.completedPodsCount || 0) + 1;
    }
    d.onCompleted(pod);
  } else {
    pod.currentCycleWeek = week + 1;
    openWeek(pod, now);
  }
  return true;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function remind(p: DirectPayment, key: string): boolean {
  if (!p.reminders) p.reminders = [];
  if (p.reminders.includes(key)) return false;
  p.reminders.push(key);
  return true;
}

/** Runs every minute: closes due weeks, sends reminders, escalates unconfirmed payments. */
export function directPayTick(now: Date = new Date()): { weeksClosed: number; reminders: number; escalated: number } {
  const d = need();
  let weeksClosed = 0;
  let reminders = 0;
  let escalated = 0;
  // Sample pods for app-store reviewers never close, remind or escalate.
  const sandbox = new Set(need().pods().filter(pp => pp?.reviewSample).map(pp => pp.id));
  for (const pod of need().pods()) {
    if (pod && !pod.reviewSample && isDirectPod(pod) && pod.status === 'ACTIVE' && pod.directWeek && closeWeek(pod, now)) weeksClosed += 1;
  }
  const t = now.getTime();
  let lateAfterClose = 0;
  // Payments due after their week closed (a newcomer's catch-up payments): missed at their own deadline.
  for (const p of payments) {
    if (sandbox.has(p.podId)) continue;
    if (p.status !== 'DUE' || p.late || t < new Date(p.dueAt).getTime()) continue;
    const pod = podById(p.podId);
    if (!pod || pod.status !== 'ACTIVE' || pod.directWeek?.cycleWeek === p.cycleWeek) continue;
    const member = pod.members.find(m => m && m.userId === p.payerUserId);
    if (!member) continue;
    p.late = true;
    p.lateAt = now.toISOString();
    p.updatedAt = p.lateAt;
    member.delinquencyStatus = 'GRACE_PERIOD';
    p.defaultId = d.recordMissed(pod, member, p) || undefined;
    d.chat(pod, `${p.payerName}'s week ${p.cycleWeek} catch-up payment to ${p.recipientName} wasn't marked paid by its deadline.`, { kind: 'direct_pay_catch_up_late', cycleWeek: p.cycleWeek });
    lateAfterClose += 1;
  }
  for (const p of payments) {
    if (sandbox.has(p.podId)) continue;
    const pod = podById(p.podId);
    const due = new Date(p.dueAt).getTime();
    if (p.status === 'DUE' && !p.late && t < due) {
      // Wednesday morning and Thursday morning (ET) reminders.
      if (t >= due - 15 * HOUR_MS) {
        const first = remind(p, 'due_today');
        remind(p, 'due_tomorrow');
        if (first) {
          reminders += 1;
          d.notify(p.payerUserId, pod, 'DEPOSIT_REMINDER', `Due today: ${money(p.amountUsd)} to ${p.recipientName}`,
            `Your week ${p.cycleWeek} payment in "${p.podName}" is due by ${dueLabel(p.dueAt)}. Pay from the pod page, then tap "I paid".`, { paymentId: p.id });
          d.email(userById(p.payerUserId), 'direct_pay_due_today', `Due today: ${money(p.amountUsd)} to ${p.recipientName}`,
            `Your week ${p.cycleWeek} payment of ${money(p.amountUsd)} to ${p.recipientName} in "${p.podName}" is due by ${dueLabel(p.dueAt)}.\n\nOpen the pod in MutualPool to pay with Cash App, Venmo, PayPal or Zelle, then tap "I paid".`);
        }
      } else if (t >= due - 39 * HOUR_MS && remind(p, 'due_tomorrow')) {
        reminders += 1;
        d.notify(p.payerUserId, pod, 'DEPOSIT_REMINDER', `Due tomorrow: ${money(p.amountUsd)} to ${p.recipientName}`,
          // In-app only: payers are emailed when the week opens and on the day it's due.
          `Your week ${p.cycleWeek} payment in "${p.podName}" is due by ${dueLabel(p.dueAt)}.`, { paymentId: p.id, email: false });
      }
    }
    if (p.status === 'SENT' && p.sentAt) {
      const sent = new Date(p.sentAt).getTime();
      if (t >= sent + DAY_MS && remind(p, `confirm_${p.sentAt}`)) {
        reminders += 1;
        d.notify(p.recipientUserId, pod, 'DEPOSIT_CONFIRMED', `Did ${p.payerName}'s payment arrive?`,
          `${p.payerName} says they sent you ${money(p.amountUsd)} for week ${p.cycleWeek} in "${p.podName}". Check your app and tap Received (or Not received) on the pod page.`, { paymentId: p.id });
      }
      if (!p.escalatedAt && t >= Math.max(due, sent) + DIRECT_PAY_ESCALATE_MS) {
        p.escalatedAt = now.toISOString();
        p.updatedAt = p.escalatedAt;
        escalated += 1;
        d.notifyAdmins('Direct Pay: payment waiting for confirmation', `${p.payerName} marked ${money(p.amountUsd)} to ${p.recipientName} as paid (week ${p.cycleWeek}, "${p.podName}") but it hasn't been confirmed. Review in Admin Ops.`, pod, { paymentId: p.id });
        d.notify(p.payerUserId, pod, 'GENERAL', 'Your payment is being reviewed',
          `${p.recipientName} hasn't confirmed your week ${p.cycleWeek} payment yet, so MutualPool is reviewing it. Add the transaction ID from your app on the pod page to help.`, { paymentId: p.id });
      }
    }
  }
  if (weeksClosed || reminders || escalated || lateAfterClose) d.persist();
  return { weeksClosed, reminders, escalated };
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function load(id: string): { p: DirectPayment; pod: Pod | null } {
  const p = findPayment(id);
  if (!p) throw new DirectPayError(404, 'PAYMENT_NOT_FOUND', 'Payment not found.');
  return { p, pod: podById(p.podId) };
}

/** The payer opened a payment app from MutualPool. Logged only: it proves nothing. */
export function logAppOpened(id: string, user: User, method: unknown, now: Date = new Date()): DirectPayment {
  const { p } = load(id);
  if (p.payerUserId !== user.id) throw new DirectPayError(403, 'NOT_PAYER', 'Only the member making this payment can do that.');
  if (!PAYOUT_METHOD_TYPES.includes(method as PayoutMethodType)) throw new DirectPayError(400, 'INVALID_METHOD', 'Unknown payment app.');
  if (!p.appOpens) p.appOpens = [];
  if (p.appOpens.length < 20) p.appOpens.push({ method: method as PayoutMethodType, at: now.toISOString() });
  p.updatedAt = now.toISOString();
  need().persist();
  return p;
}

/** The payer says they sent it. Moves to SENT; only the recipient can confirm it. */
export function markSent(id: string, user: User, input: { method?: unknown; note?: unknown }, now: Date = new Date()): DirectPayment {
  const d = need();
  const { p, pod } = load(id);
  if (p.payerUserId !== user.id) throw new DirectPayError(403, 'NOT_PAYER', 'Only the member making this payment can mark it paid.');
  if (p.status === 'COVERED') throw new DirectPayError(409, 'COVERED_BY_SAFETY_NET', COVERED_MESSAGE);
  if (p.status === 'CONFIRMED') throw new DirectPayError(409, 'ALREADY_CONFIRMED', 'This payment is already confirmed.');
  if (p.status === 'SENT') throw new DirectPayError(409, 'ALREADY_SENT', `You already marked this paid. Waiting for ${p.recipientName} to confirm.`);
  const method = input.method as PayoutMethodType;
  if (!PAYOUT_METHOD_TYPES.includes(method)) throw new DirectPayError(400, 'INVALID_METHOD', 'Choose the app you paid with.');
  const note = typeof input.note === 'string' ? input.note.trim().slice(0, 120) : '';
  const wasDisputed = p.status === 'DISPUTED';
  p.status = 'SENT';
  p.sentAt = now.toISOString();
  p.sentMethod = method;
  if (note) p.payerNote = note;
  p.updatedAt = p.sentAt;
  d.notify(p.recipientUserId, pod, 'DEPOSIT_CONFIRMED', `${p.payerName} says they paid you`,
    `${p.payerName} marked ${money(p.amountUsd)} as sent with ${PAYOUT_METHOD_LABELS[method]} (week ${p.cycleWeek}, "${p.podName}"${note ? `, ref ${note}` : ''}). Check your app, then tap Received on the pod page.`,
    { paymentId: p.id });
  if (pod) d.chat(pod, `${p.payerName} marked their week ${p.cycleWeek} payment to ${p.recipientName} as sent.`, { kind: 'direct_pay_sent', paymentId: p.id });
  d.audit(p.podId, user.id, user.displayName, 'DIRECT_PAY_MARKED_SENT',
    `${p.payerName} marked ${money(p.amountUsd)} to ${p.recipientName} (week ${p.cycleWeek}) as sent via ${PAYOUT_METHOD_LABELS[method]}${wasDisputed ? ' again after a dispute' : ''}.`,
    { paymentId: p.id, cycleWeek: p.cycleWeek, method, hasNote: Boolean(note) });
  d.persist();
  return p;
}

function confirm(p: DirectPayment, pod: Pod | null, by: 'RECIPIENT' | 'ADMIN', now: Date): void {
  const d = need();
  p.status = 'CONFIRMED';
  p.confirmedAt = now.toISOString();
  p.confirmedBy = by;
  p.updatedAt = p.confirmedAt;
  if (p.defaultId) d.settleMissed(p.defaultId, p);
  d.onConfirmed?.(p, now);
  if (pod) {
    const rec = pod.members.find(m => m && m.userId === p.recipientUserId);
    if (rec && rec.payoutCycleWeek === p.cycleWeek) {
      rec.payoutNetAmountUsd = round2(podPayments(pod.id, p.cycleWeek).filter(x => x.status === 'CONFIRMED').reduce((s, x) => s + x.amountUsd, 0));
    }
    const member = pod.members.find(m => m && m.userId === p.payerUserId);
    if (member && member.delinquencyStatus !== 'CLEAN' && !payments.some(x => x.podId === pod.id && x.payerUserId === p.payerUserId && x.late && x.status !== 'CONFIRMED')) {
      member.delinquencyStatus = 'CLEAN';
    }
  }
}

/** The recipient confirms the money arrived. The only way (besides an admin review) a payment is confirmed. */
export function confirmReceived(id: string, user: User, now: Date = new Date()): DirectPayment {
  const d = need();
  const { p, pod } = load(id);
  if (p.recipientUserId !== user.id) throw new DirectPayError(403, 'NOT_RECIPIENT', 'Only the member receiving this payment can confirm it.');
  if (p.status === 'CONFIRMED') return p;
  if (p.status === 'COVERED') throw new DirectPayError(409, 'COVERED_BY_SAFETY_NET', 'The safety net already paid you for this payment, so it can\'t be confirmed as received from the member. If they paid you anyway, tell MutualPool support.');
  confirm(p, pod, 'RECIPIENT', now);
  d.notify(p.payerUserId, pod, 'DEPOSIT_CONFIRMED', `${p.recipientName} confirmed your payment`,
    `${p.recipientName} received your ${money(p.amountUsd)} for week ${p.cycleWeek} in "${p.podName}". Thank you for keeping your commitment.`, { paymentId: p.id });
  if (pod) {
    d.chat(pod, `✓ ${p.recipientName} confirmed ${p.payerName}'s week ${p.cycleWeek} payment.`, { kind: 'direct_pay_confirmed', paymentId: p.id });
    const weekAll = podPayments(pod.id, p.cycleWeek);
    if (weekAll.length > 0 && weekAll.every(x => x.status === 'CONFIRMED')) {
      d.chat(pod, `All ${weekAll.length} payments to ${p.recipientName} for week ${p.cycleWeek} are confirmed 🎉`, { kind: 'direct_pay_week_complete', cycleWeek: p.cycleWeek });
    }
  }
  d.audit(p.podId, user.id, user.displayName, 'DIRECT_PAY_CONFIRMED',
    `${p.recipientName} confirmed ${money(p.amountUsd)} from ${p.payerName} (week ${p.cycleWeek})${p.late ? ' (late payment)' : ''}.`,
    { paymentId: p.id, cycleWeek: p.cycleWeek, late: Boolean(p.late) });
  d.persist();
  return p;
}

/** The recipient says it didn't arrive. Admins are told; the payer can check and mark it sent again. */
export function reportNotReceived(id: string, user: User, input: { note?: unknown }, now: Date = new Date()): DirectPayment {
  const d = need();
  const { p, pod } = load(id);
  if (p.recipientUserId !== user.id) throw new DirectPayError(403, 'NOT_RECIPIENT', 'Only the member receiving this payment can report it.');
  if (p.status === 'CONFIRMED') throw new DirectPayError(409, 'ALREADY_CONFIRMED', 'You already confirmed this payment.');
  if (p.status === 'COVERED') throw new DirectPayError(409, 'COVERED_BY_SAFETY_NET', 'The safety net already paid you for this payment.');
  if (p.status !== 'SENT') throw new DirectPayError(409, 'NOT_SENT', `${p.payerName} hasn't marked this payment as sent yet.`);
  const note = typeof input.note === 'string' ? input.note.trim().slice(0, 300) : '';
  p.status = 'DISPUTED';
  if (!p.disputes) p.disputes = [];
  p.disputes.push({ at: now.toISOString(), ...(note ? { note } : {}) });
  p.escalatedAt = p.escalatedAt || now.toISOString();
  p.updatedAt = now.toISOString();
  d.notify(p.payerUserId, pod, 'PAYMENT_FAILED', `${p.recipientName} hasn't received your payment`,
    `${p.recipientName} says your ${money(p.amountUsd)} for week ${p.cycleWeek} in "${p.podName}" hasn't arrived. Check your ${p.sentMethod ? PAYOUT_METHOD_LABELS[p.sentMethod] : 'payment app'}: if it went through, mark it sent again with the transaction ID; if not, send it now. MutualPool has been asked to review.`,
    { paymentId: p.id });
  d.notifyAdmins('Direct Pay: payment disputed', `${p.recipientName} says ${money(p.amountUsd)} from ${p.payerName} (week ${p.cycleWeek}, "${p.podName}") didn't arrive.${note ? ` Note: ${note}` : ''} Review in Admin Ops.`, pod, { paymentId: p.id });
  d.audit(p.podId, user.id, user.displayName, 'DIRECT_PAY_DISPUTED',
    `${p.recipientName} reported ${money(p.amountUsd)} from ${p.payerName} (week ${p.cycleWeek}) as not received.`,
    { paymentId: p.id, cycleWeek: p.cycleWeek });
  d.persist();
  return p;
}

const NUDGE_COOLDOWN_MS = 12 * HOUR_MS;

/** A pod member sends a friendly reminder to someone who hasn't paid. */
export function nudge(id: string, user: User, now: Date = new Date()): DirectPayment {
  const d = need();
  const { p, pod } = load(id);
  if (!pod || !pod.members.some(m => m && m.userId === user.id)) throw new DirectPayError(403, 'NOT_MEMBER', 'Only members of this pod can send reminders.');
  if (p.payerUserId === user.id) throw new DirectPayError(400, 'OWN_PAYMENT', "That's your own payment.");
  if (p.status !== 'DUE') throw new DirectPayError(409, 'NOT_DUE', `${p.payerName} has already marked this payment.`);
  if (!p.nudges) p.nudges = [];
  const last = p.nudges.filter(n => n.byUserId === user.id).map(n => new Date(n.at).getTime()).sort((a, b) => b - a)[0];
  if (last && now.getTime() - last < NUDGE_COOLDOWN_MS) throw new DirectPayError(429, 'NUDGE_COOLDOWN', `You already reminded ${p.payerName}. You can send another later.`);
  p.nudges.push({ byUserId: user.id, at: now.toISOString() });
  p.updatedAt = now.toISOString();
  d.notify(p.payerUserId, pod, 'DEPOSIT_REMINDER', `${user.displayName} sent you a reminder`,
    `${user.displayName} is reminding you about your week ${p.cycleWeek} payment of ${money(p.amountUsd)} to ${p.recipientName} in "${p.podName}" (due ${dueLabel(p.dueAt)}).`,
    { paymentId: p.id });
  d.persist();
  return p;
}

/** An admin settles a payment in review: PAID confirms it; NOT_PAID reopens it as owed. */
export function resolvePayment(id: string, admin: User, input: { outcome?: unknown; note?: unknown }, now: Date = new Date()): DirectPayment {
  const d = need();
  const { p, pod } = load(id);
  const outcome = input.outcome === 'PAID' || input.outcome === 'NOT_PAID' ? input.outcome : null;
  if (!outcome) throw new DirectPayError(400, 'INVALID_OUTCOME', 'outcome must be PAID or NOT_PAID.');
  if (p.status === 'CONFIRMED') throw new DirectPayError(409, 'ALREADY_CONFIRMED', 'This payment is already confirmed.');
  if (p.status === 'COVERED') throw new DirectPayError(409, 'COVERED_BY_SAFETY_NET', 'The safety net already paid the recipient for this payment.');
  const note = typeof input.note === 'string' ? input.note.trim().slice(0, 300) : '';
  p.resolution = { outcome, at: now.toISOString(), byUserId: admin.id, byName: admin.displayName, ...(note ? { note } : {}) };
  if (outcome === 'PAID') {
    confirm(p, pod, 'ADMIN', now);
    d.notify(p.payerUserId, pod, 'DEPOSIT_CONFIRMED', 'Payment confirmed after review', `MutualPool confirmed your week ${p.cycleWeek} payment of ${money(p.amountUsd)} to ${p.recipientName}.`, { paymentId: p.id });
    d.notify(p.recipientUserId, pod, 'DEPOSIT_CONFIRMED', 'Payment confirmed after review', `MutualPool reviewed ${p.payerName}'s week ${p.cycleWeek} payment of ${money(p.amountUsd)} and confirmed it was paid.`, { paymentId: p.id });
  } else {
    p.status = 'DUE';
    p.updatedAt = now.toISOString();
    delete p.escalatedAt;
    if (now.getTime() >= new Date(p.dueAt).getTime() && !p.late) {
      p.late = true;
      p.lateAt = now.toISOString();
      const member = pod?.members.find(m => m && m.userId === p.payerUserId);
      if (pod && member) {
        member.delinquencyStatus = 'GRACE_PERIOD';
        p.defaultId = d.recordMissed(pod, member, p) || undefined;
      }
    }
    d.notify(p.payerUserId, pod, 'PAYMENT_FAILED', 'Payment not found after review', `MutualPool reviewed your week ${p.cycleWeek} payment of ${money(p.amountUsd)} to ${p.recipientName} and found it wasn't received. Please send it from the pod page.`, { paymentId: p.id });
  }
  d.audit(p.podId, admin.id, admin.displayName, 'DIRECT_PAY_RESOLVED',
    `Admin resolved ${p.payerName}'s week ${p.cycleWeek} payment to ${p.recipientName} as ${outcome}.${note ? ` Note: ${note}` : ''}`,
    { paymentId: p.id, outcome });
  d.persist();
  return p;
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

/** Payments waiting on an admin: disputed, or marked paid and unconfirmed too long. */
export function reviewQueue(): DirectPayment[] {
  return payments.filter(p => p.status !== 'CONFIRMED' && p.status !== 'DUE' && p.status !== 'COVERED' && p.escalatedAt)
    .sort((a, b) => (a.escalatedAt || '').localeCompare(b.escalatedAt || ''));
}

/** A member's payment record across every Direct Pay pod: on time = confirmed and never late. */
export function reliability(userId: string, now: Date = new Date()): { onTime: number; total: number; late: number } {
  let onTime = 0;
  let total = 0;
  let late = 0;
  for (const p of payments) {
    if (p.payerUserId !== userId) continue;
    const due = new Date(p.dueAt).getTime() <= now.getTime();
    if (!due && p.status !== 'CONFIRMED') continue;
    total += 1;
    if (p.late) late += 1;
    else if (p.status === 'CONFIRMED') onTime += 1;
  }
  return { onTime, total, late };
}

export function canViewPod(pod: Pod, viewer: User, isAdmin: boolean): boolean {
  if (isAdmin) return true;
  // A creator sees the payment statuses of the pods they host (never handles or payment notes).
  if (pod.creatorPoolId && pod.creatorId === viewer.id) return true;
  if (pod.members.some(m => m && m.userId === viewer.id)) return true;
  return payments.some(p => p.podId === pod.id && (p.payerUserId === viewer.id || p.recipientUserId === viewer.id));
}

function methodsFor(userId: string, amountUsd: number, note: string) {
  const u = userById(userId);
  return (u?.payoutMethods || []).map(m => ({
    type: m.type,
    label: PAYOUT_METHOD_LABELS[m.type],
    handle: displayHandle(m),
    rawHandle: m.handle,
    accountName: m.accountName,
    link: payLink(m, amountUsd, note),
  }));
}

/** Everything the pod page shows. Handles are only included for the viewer's own open payments. */
export function podView(pod: Pod, viewer: User, isAdmin: boolean, now: Date = new Date()) {
  const all = podPayments(pod.id);
  const week = pod.directWeek?.cycleWeek;
  const weekPayments = week ? all.filter(p => p.cycleWeek === week) : [];
  const rec = week ? (pod.members.find(m => m && m.userId === weekPayments[0]?.recipientUserId) || weekRecipient(pod, week)) : undefined;
  const isMember = pod.members.some(m => m && m.userId === viewer.id);
  const sees = (p: DirectPayment) => isAdmin || p.payerUserId === viewer.id || p.recipientUserId === viewer.id;

  const row = (p: DirectPayment) => ({
    id: p.id,
    cycleWeek: p.cycleWeek,
    payerUserId: p.payerUserId,
    payerName: p.payerName,
    recipientUserId: p.recipientUserId,
    recipientName: p.recipientName,
    amountUsd: p.amountUsd,
    status: p.status,
    late: Boolean(p.late),
    sentAt: p.sentAt || null,
    confirmedAt: p.confirmedAt || null,
    sentMethod: p.sentMethod || null,
    inReview: Boolean(p.escalatedAt) && p.status !== 'CONFIRMED' && p.status !== 'COVERED',
    coveredBySafetyNet: p.status === 'COVERED',
    catchUp: Boolean(p.catchUp),
    canNudge: isMember && p.payerUserId !== viewer.id && p.status === 'DUE'
      && !(p.nudges || []).some(n => n.byUserId === viewer.id && now.getTime() - new Date(n.at).getTime() < NUDGE_COOLDOWN_MS),
    // Private to the payer, the recipient and admins.
    ...(sees(p) ? { reference: p.reference, payerNote: p.payerNote || null } : {}),
  });

  const myPayments = all
    .filter(p => p.payerUserId === viewer.id && p.status !== 'CONFIRMED' && p.status !== 'COVERED')
    .sort((a, b) => a.cycleWeek - b.cycleWeek)
    .map(p => {
      const note = paymentNote(p);
      const open = p.status === 'DUE' || p.status === 'DISPUTED';
      return { ...row(p), dueAt: p.dueAt, note, reference: p.reference, methods: open ? methodsFor(p.recipientUserId, p.amountUsd, note) : [] };
    });

  const toConfirm = all
    .filter(p => p.recipientUserId === viewer.id && (p.status === 'SENT' || p.status === 'DISPUTED'))
    .sort((a, b) => a.cycleWeek - b.cycleWeek)
    .map(p => ({ ...row(p), reference: p.reference, payerNote: p.payerNote || null }));

  const weeks = new Map<number, DirectPayment[]>();
  for (const p of all) weeks.set(p.cycleWeek, [...(weeks.get(p.cycleWeek) || []), p]);
  const history = Array.from(weeks.entries()).sort((a, b) => a[0] - b[0]).map(([w, list]) => ({
    cycleWeek: w,
    recipientName: list[0]?.recipientName || '',
    expected: list.length,
    confirmed: list.filter(p => p.status === 'CONFIRMED').length,
    covered: list.filter(p => p.status === 'COVERED').length,
    late: list.filter(p => p.late).length,
  }));

  const memberRecords: Record<string, { onTime: number; total: number; late: number }> = {};
  for (const m of pod.members) if (m && m.userId) memberRecords[m.userId] = reliability(m.userId, now);

  return {
    podId: pod.id,
    status: pod.status,
    timezone: DIRECT_PAY_TIMEZONE,
    week: week && pod.directWeek ? {
      cycleWeek: week,
      totalCycles: pod.totalCycles || pod.members.length,
      openedAt: pod.directWeek.openedAt,
      dueAt: pod.directWeek.dueAt,
      dueLabel: dueLabel(pod.directWeek.dueAt),
      amountUsd: Number(pod.depositTier) || 0,
      recipient: rec ? { userId: rec.userId, displayName: rec.displayName, avatarUrl: rec.avatarUrl || '' } : null,
      expectedCount: weekPayments.length,
      sentCount: weekPayments.filter(p => p.status !== 'DUE' && p.status !== 'COVERED').length,
      coveredCount: weekPayments.filter(p => p.status === 'COVERED').length,
      coveredUsd: round2(weekPayments.filter(p => p.status === 'COVERED').reduce((s, p) => s + p.amountUsd, 0)),
      confirmedCount: weekPayments.filter(p => p.status === 'CONFIRMED').length,
      expectedUsd: round2(weekPayments.reduce((s, p) => s + p.amountUsd, 0)),
      confirmedUsd: round2(weekPayments.filter(p => p.status === 'CONFIRMED').reduce((s, p) => s + p.amountUsd, 0)),
      payments: weekPayments.map(row),
    } : null,
    myPayments,
    toConfirm,
    history,
    memberRecords,
  };
}

/** The member's Direct Pay week across all their pods, for the dashboard. */
export function memberOverview(viewer: User, now: Date = new Date()) {
  const myPods = need().pods().filter(p => p && isDirectPod(p) && p.status === 'ACTIVE' && p.members.some(m => m && m.userId === viewer.id));
  const mine = payments.filter(p => p.payerUserId === viewer.id || p.recipientUserId === viewer.id);
  const item = (p: DirectPayment) => ({
    id: p.id,
    podId: p.podId,
    podName: p.podName,
    cycleWeek: p.cycleWeek,
    amountUsd: p.amountUsd,
    status: p.status,
    late: Boolean(p.late),
    dueAt: p.dueAt,
    dueLabel: dueLabel(p.dueAt),
    payerName: p.payerName,
    recipientName: p.recipientName,
    inReview: Boolean(p.escalatedAt) && p.status !== 'CONFIRMED',
  });
  const byDue = (a: DirectPayment, b: DirectPayment) => a.dueAt.localeCompare(b.dueAt);
  const payoutWeeks = myPods.map(pod => {
    const me = pod.members.find(m => m && m.userId === viewer.id)!;
    const myWeek = (me.rotationIndex ?? 0) + 1;
    const current = pod.directWeek?.cycleWeek || pod.currentCycleWeek || 1;
    const currentDue = pod.directWeek?.dueAt ? new Date(pod.directWeek.dueAt).getTime() : directPayDueAt(now).getTime();
    const weeksAway = myWeek - current;
    const dueAt = new Date(currentDue + Math.max(0, weeksAway) * 7 * DAY_MS).toISOString();
    return {
      podId: pod.id,
      podName: pod.name,
      myWeek,
      currentWeek: current,
      totalCycles: pod.totalCycles || pod.members.length,
      weeksAway,
      received: Boolean(me.hasReceivedPayout),
      // In the recipient's week every other member pays them the weekly amount.
      expectedUsd: round2((Number(pod.depositTier) || 0) * Math.max(0, pod.members.length - 1)),
      dueAt,
      dueLabel: dueLabel(dueAt),
    };
  }).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const upcoming = myPods.map(p => p.directWeek?.dueAt).filter((x): x is string => Boolean(x)).sort()[0];
  return {
    timezone: DIRECT_PAY_TIMEZONE,
    nextDueAt: upcoming || null,
    nextDueLabel: upcoming ? dueLabel(upcoming) : null,
    activePods: myPods.length,
    toPay: mine.filter(p => p.payerUserId === viewer.id && (p.status === 'DUE' || p.status === 'DISPUTED')).sort(byDue).map(item),
    waiting: mine.filter(p => p.payerUserId === viewer.id && p.status === 'SENT').sort(byDue).map(item),
    toConfirm: mine.filter(p => p.recipientUserId === viewer.id && (p.status === 'SENT' || p.status === 'DISPUTED')).sort(byDue).map(item),
    payoutWeeks,
    record: reliability(viewer.id, now),
    completedPods: viewer.completedPodsCount || 0,
  };
}
