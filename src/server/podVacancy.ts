// Filling a removed member's seat in a Direct Pay safety-net pod
// (SAFETY_NET_SPEC.md section 10).
//
// A member removed for a missed payment before their payout leaves a seat,
// if at least MIN_WEEKS_LEFT weeks are left after the current one. The
// creator is told first and decides:
//   INVITE          someone with the pod's invite code (or an invitation) can take it
//   PUBLIC          any verified member can take it (listed in Explore)
//   NO_REPLACEMENT  the pod continues one member smaller
// The other members are told next. If the creator is no longer in the pod,
// any member can decide. Undecided after DECIDE_WINDOW_MS: listed publicly.
//
// The creator keeps the last payout week: the newcomer is paid the week
// before (or last, if the creator has left), and pays a catch-up to every
// recipient who was one payment short since the removal (due at least
// CATCH_UP_LEAD_MS after joining), then pays every week like everyone else.
// A member removed after their payout leaves no seat: the safety net covers
// their later weeks (src/server/safetyNet.ts).
//
// Creator pools (CREATOR_POOLS_SPEC.md): nobody decides and nothing is listed
// publicly. The seat (FOLLOWER) goes to the next follower who joins through the
// creator's link while enrollment is open; a creator who saves in the pod stays last.

import crypto from 'crypto';
import type { DirectPayVacancy, NotificationType, Pod, PodMembership, User } from '../types';
import { DIRECT_PAY_TIMEZONE, isDirectPod, directPayCollection, addCatchUpPayment, recipientOfWeek, dueLabel } from './directPay';
import { usesSafetyNet, weeklyFeeUsd } from './safetyNet';

const HOUR_MS = 60 * 60 * 1000;
export const DECIDE_WINDOW_MS = 48 * HOUR_MS;
export const MIN_WEEKS_LEFT = 2;
export const CATCH_UP_LEAD_MS = 72 * HOUR_MS;

export type VacancyChoice = 'INVITE' | 'PUBLIC' | 'NO_REPLACEMENT';

export class VacancyError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export interface VacancyDeps {
  audit: (podId: string, userId: string, userName: string, action: string, message: string, meta?: Record<string, unknown>) => void;
  notify: (userId: string, pod: Pod, type: NotificationType, title: string, message: string, metadata?: Record<string, unknown>) => void;
  email: (userId: string, kind: string, subject: string, text: string) => void;
  chat: (pod: Pod, content: string, metadata?: Record<string, unknown>) => void;
  persist: () => void;
  /** Creator pools: whether followers can still join through the creator's link. */
  poolOpen?: (pod: Pod) => boolean;
}

let deps: VacancyDeps | null = null;
export function initPodVacancy(d: VacancyDeps): void { deps = d; }
function need(): VacancyDeps {
  if (!deps) throw new Error('podVacancy not initialised');
  return deps;
}

const money = (n: number) => `$${n.toFixed(2)}`;
const OPEN_STATUSES: DirectPayVacancy['status'][] = ['DECIDING', 'INVITE', 'PUBLIC', 'FOLLOWER'];

/** The host, who stays last if they hold a slot: the social media creator in creator pools. */
const hostIdOf = (pod: Pod): string => (pod.creatorPoolId ? pod.creatorId || '' : pod.createdBy);

function whenLabel(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: DIRECT_PAY_TIMEZONE, weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** Weeks left after the current one. */
export function weeksLeftAfterCurrent(pod: Pod): number {
  return Math.max(0, (pod.totalCycles || pod.members.length) - (pod.currentCycleWeek || 1));
}

export function openVacancies(pod: Pod): DirectPayVacancy[] {
  return (pod.directPayVacancies || []).filter(v => OPEN_STATUSES.includes(v.status));
}

/** The seat a newcomer can take now (the creator has chosen to fill it), if any. */
export function openSeat(pod: Pod): DirectPayVacancy | undefined {
  if (!isDirectPod(pod) || pod.status !== 'ACTIVE') return undefined;
  return (pod.directPayVacancies || []).filter(v => v.status === 'INVITE' || v.status === 'PUBLIC' || v.status === 'FOLLOWER')
    .sort((a, b) => a.removedAt.localeCompare(b.removedAt))[0];
}

/** Who decides: the creator, or any member if the creator has left the pod. */
export function canDecide(pod: Pod, userId: string): boolean {
  if (pod.creatorPoolId) return false; // the next follower takes it
  const creatorIn = pod.members.some(m => m && m.userId === pod.createdBy);
  return creatorIn ? userId === pod.createdBy : pod.members.some(m => m && m.userId === userId);
}

function others(pod: Pod, exceptId?: string): PodMembership[] {
  return pod.members.filter(m => m && m.userId !== exceptId);
}

function close(pod: Pod, v: DirectPayVacancy, reason: NonNullable<DirectPayVacancy['closedReason']>, now: Date): void {
  v.status = 'CLOSED';
  v.closedReason = reason;
  v.closedAt = now.toISOString();
}

/**
 * A member was removed before their payout, for a missed payment or by an admin (call after
 * they left the rotation). Opens a seat and asks the creator what to do.
 */
export function vacancyOpened(pod: Pod, removed: { userId: string; displayName: string }, now: Date = new Date(), why: 'MISSED' | 'ADMIN' = 'MISSED'): DirectPayVacancy | null {
  const d = need();
  const because = why === 'ADMIN' ? 'by MutualPool' : 'after a missed payment';
  if (!isDirectPod(pod) || !usesSafetyNet(pod) || pod.status !== 'ACTIVE') return null;
  if (weeksLeftAfterCurrent(pod) < MIN_WEEKS_LEFT) return null;
  if (pod.creatorPoolId && !d.poolOpen?.(pod)) return null; // enrollment closed: nobody can take it
  const week = pod.currentCycleWeek || 1;
  // This week's recipient is short their payment unless they had already sent it.
  const paidThisWeek = directPayCollection.get().some(p => p.podId === pod.id && p.payerUserId === removed.userId && p.cycleWeek === week
    && (p.status === 'SENT' || p.status === 'CONFIRMED' || p.status === 'DISPUTED'));
  const nowIso = now.toISOString();
  const v: DirectPayVacancy = {
    id: `vac_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    removedUserId: removed.userId,
    removedName: removed.displayName,
    removedAt: nowIso,
    removedInWeek: week,
    firstShortWeek: paidThisWeek ? week + 1 : week,
    status: pod.creatorPoolId ? 'FOLLOWER' : 'DECIDING',
    decideBy: pod.creatorPoolId ? nowIso : new Date(now.getTime() + DECIDE_WINDOW_MS).toISOString(),
  };
  (pod.directPayVacancies || (pod.directPayVacancies = [])).push(v);
  if (pod.creatorPoolId) {
    const host = pod.creatorName || 'the creator';
    const text = `${removed.displayName}'s seat in "${pod.name}" is open to the next follower who joins through ${host}'s link. If nobody takes it in time, the pod continues with ${pod.members.length} members.`;
    for (const id of new Set([hostIdOf(pod), ...pod.members.map(m => m.userId)])) {
      if (id) d.notify(id, pod, 'STATUS_CHANGE', `A seat opened in "${pod.name}"`, text, { podId: pod.id, vacancyId: v.id });
    }
    d.chat(pod, text, { kind: 'direct_pay_seat_open', vacancyId: v.id });
    d.audit(pod.id, 'SYSTEM', 'MutualPool Direct Pay', 'DIRECT_PAY_SEAT_OPENED',
      `${removed.displayName} was removed before their payout: seat open to the next follower (first short week ${v.firstShortWeek}).`, { vacancyId: v.id, removedUserId: removed.userId });
    return v;
  }
  const by = whenLabel(v.decideBy);
  const n = pod.members.length;
  const choices = `invite someone to take the seat, list the pod publicly so a verified MutualPool member can take it, or continue with ${n} members`;
  const creatorIn = pod.members.some(m => m && m.userId === pod.createdBy);
  const ask = (userId: string) => {
    d.notify(userId, pod, 'POD_REPLACEMENT_VOTE', `Fill ${removed.displayName}'s seat in "${pod.name}"?`,
      `${removed.displayName} was removed ${because}. On the pod page, choose: ${choices}. A new member is paid near the end, just before the creator, who stays last. If nobody chooses by ${by}, the seat is listed publicly.`,
      { podId: pod.id, vacancyId: v.id });
    d.email(userId, 'pod_seat_decide', `Fill the open seat in "${pod.name}"?`,
      `${removed.displayName} was removed from "${pod.name}" ${because}, so one seat is open.\n\nOpen the pod in MutualPool and choose:\n• Find a replacement: invite someone you know to take the seat.\n• List publicly: any verified MutualPool member can take it.\n• Continue with ${n} members.\n\nA new member is paid near the end, just before the creator (the creator stays last). They pay the members who were short a payment since ${removed.displayName} left, then pay every week like everyone else.\n\nIf nobody chooses by ${by}, the seat is listed publicly.`);
  };
  if (creatorIn) {
    // The creator first, then everyone else.
    ask(pod.createdBy);
    for (const m of others(pod, pod.createdBy)) {
      d.notify(m.userId, pod, 'POD_REPLACEMENT_VOTE', `${removed.displayName}'s seat in "${pod.name}"`,
        `${pod.creatorName || 'The creator'} is deciding whether to fill ${removed.displayName}'s seat (invite someone, list it publicly, or continue with ${n} members). If they don't decide by ${by}, it's listed publicly.`,
        { podId: pod.id, vacancyId: v.id });
    }
  } else {
    for (const m of pod.members) if (m) ask(m.userId);
  }
  d.chat(pod, `${removed.displayName}'s seat is open. ${creatorIn ? (pod.creatorName || 'The creator') : 'Any member'} can choose to invite a replacement, list it publicly, or continue with ${n} members (by ${by}).`, { kind: 'direct_pay_seat_open', vacancyId: v.id });
  d.audit(pod.id, 'SYSTEM', 'MutualPool Direct Pay', 'DIRECT_PAY_SEAT_OPENED',
    `${removed.displayName} was removed before their payout: seat open (first short week ${v.firstShortWeek}). Decision due ${v.decideBy}.`, { vacancyId: v.id, removedUserId: removed.userId });
  return v;
}

/** The creator (or a member, if the creator left) chooses what happens to the seat. */
export function decideVacancy(pod: Pod, vacancyId: string, user: User, choice: unknown, now: Date = new Date()): DirectPayVacancy {
  const d = need();
  const v = (pod.directPayVacancies || []).find(x => x.id === vacancyId);
  if (!v) throw new VacancyError(404, 'SEAT_NOT_FOUND', 'Seat not found.');
  if (!OPEN_STATUSES.includes(v.status)) throw new VacancyError(409, 'SEAT_CLOSED', v.status === 'FILLED' ? 'This seat has already been filled.' : 'This seat is closed.');
  if (pod.creatorPoolId) throw new VacancyError(403, 'NOT_ALLOWED', 'This seat goes to the next follower who joins through the creator\'s link.');
  if (!canDecide(pod, user.id)) throw new VacancyError(403, 'NOT_ALLOWED', `${pod.creatorName || 'The pod creator'} decides what happens to the seat.`);
  if (choice !== 'INVITE' && choice !== 'PUBLIC' && choice !== 'NO_REPLACEMENT') throw new VacancyError(400, 'INVALID_CHOICE', 'Choose INVITE, PUBLIC or NO_REPLACEMENT.');
  if (choice === v.status) return v;
  const nowIso = now.toISOString();
  v.decidedByUserId = user.id;
  v.decidedByName = user.displayName;
  v.decidedAt = nowIso;
  const n = pod.members.length;
  let text: string;
  if (choice === 'NO_REPLACEMENT') {
    close(pod, v, 'NO_REPLACEMENT', now);
    text = `${user.displayName} chose not to fill ${v.removedName}'s seat. "${pod.name}" continues with ${n} members.`;
  } else if (choice === 'INVITE') {
    v.status = 'INVITE';
    text = `${user.displayName} is finding someone to take ${v.removedName}'s seat in "${pod.name}". Know someone? Share the pod's invite code. They'll be paid near the end, just before the creator.`;
  } else {
    v.status = 'PUBLIC';
    text = `${v.removedName}'s seat in "${pod.name}" is now listed publicly, so any verified MutualPool member can take it. They'll be paid near the end, just before the creator.`;
  }
  for (const m of pod.members) {
    if (m && m.userId !== user.id) d.notify(m.userId, pod, 'POD_REPLACEMENT_VOTE', choice === 'NO_REPLACEMENT' ? 'Pod continues without a replacement' : choice === 'PUBLIC' ? 'Open seat listed publicly' : 'Looking for a replacement', text, { podId: pod.id, vacancyId: v.id });
  }
  d.chat(pod, text, { kind: 'direct_pay_seat_decided', vacancyId: v.id, choice });
  d.audit(pod.id, user.id, user.displayName, 'DIRECT_PAY_SEAT_DECIDED', `Seat left by ${v.removedName}: ${choice}.`, { vacancyId: v.id, choice });
  d.persist();
  return v;
}

/** Runs every minute: lists undecided seats publicly, closes seats that are too late to fill. */
export function vacancyTick(pods: Pod[], now: Date = new Date()): number {
  if (!deps) return 0;
  const d = need();
  let changed = 0;
  for (const pod of pods) {
    if (!pod || !pod.directPayVacancies?.length) continue;
    for (const v of openVacancies(pod)) {
      if (pod.status !== 'ACTIVE') {
        close(pod, v, 'POD_ENDED', now);
        changed += 1;
        continue;
      }
      if (v.status === 'FOLLOWER' && !d.poolOpen?.(pod)) {
        close(pod, v, 'ENROLLMENT_CLOSED', now);
        changed += 1;
        d.chat(pod, `Enrollment has closed, so ${v.removedName}'s seat won't be filled. "${pod.name}" continues with ${pod.members.length} members.`, { kind: 'direct_pay_seat_closed', vacancyId: v.id });
        d.audit(pod.id, 'SYSTEM', 'MutualPool Direct Pay', 'DIRECT_PAY_SEAT_CLOSED', `Seat left by ${v.removedName} closed: the pool's enrollment has closed.`, { vacancyId: v.id });
        continue;
      }
      if (weeksLeftAfterCurrent(pod) < MIN_WEEKS_LEFT) {
        close(pod, v, 'TOO_LATE', now);
        changed += 1;
        d.chat(pod, `${v.removedName}'s seat wasn't filled in time, so "${pod.name}" finishes with ${pod.members.length} members.`, { kind: 'direct_pay_seat_closed', vacancyId: v.id });
        d.audit(pod.id, 'SYSTEM', 'MutualPool Direct Pay', 'DIRECT_PAY_SEAT_CLOSED', `Seat left by ${v.removedName} closed: fewer than ${MIN_WEEKS_LEFT} weeks left.`, { vacancyId: v.id });
        continue;
      }
      if (v.status === 'DECIDING' && now.getTime() >= new Date(v.decideBy).getTime()) {
        v.status = 'PUBLIC';
        v.decidedAt = now.toISOString();
        v.decidedByName = 'MutualPool (no decision in 48 hours)';
        changed += 1;
        for (const m of pod.members) {
          if (m) d.notify(m.userId, pod, 'POD_REPLACEMENT_VOTE', 'Open seat listed publicly',
            `Nobody chose what to do with ${v.removedName}'s seat in "${pod.name}" within 48 hours, so it's now listed publicly. Any verified MutualPool member can take it; they'll be paid near the end, just before the creator. ${canDecide(pod, m.userId) ? 'You can still choose to invite someone or continue without a replacement on the pod page.' : ''}`.trim(),
            { podId: pod.id, vacancyId: v.id });
        }
        d.chat(pod, `${v.removedName}'s seat is now listed publicly (no decision in 48 hours).`, { kind: 'direct_pay_seat_public', vacancyId: v.id });
        d.audit(pod.id, 'SYSTEM', 'MutualPool Direct Pay', 'DIRECT_PAY_SEAT_DECIDED', `Seat left by ${v.removedName}: PUBLIC (no decision by ${v.decideBy}).`, { vacancyId: v.id, choice: 'PUBLIC', automatic: true });
      }
    }
  }
  if (changed) d.persist();
  return changed;
}

/** The creator, if they're still in the pod and hold the last payout week (not yet paid). */
function creatorHoldingLast(pod: Pod): PodMembership | undefined {
  const lastIndex = pod.members.reduce((mx, m) => Math.max(mx, m?.rotationIndex ?? -1), -1);
  const c = pod.members.find(m => m && m.userId === hostIdOf(pod));
  return c && !c.hasReceivedPayout && c.rotationIndex === lastIndex ? c : undefined;
}

/** What taking the open seat means: the payout week, the catch-up payments, and the totals. */
export function seatTerms(pod: Pod, now: Date = new Date()) {
  const v = openSeat(pod);
  if (!v) return null;
  const D = Number(pod.depositTier) || 0;
  const week = pod.currentCycleWeek || 1;
  const total = pod.totalCycles || pod.members.length;
  const catchUps: Array<{ cycleWeek: number; recipientUserId: string; recipientName: string; current: boolean }> = [];
  for (let w = v.firstShortWeek; w <= week; w += 1) {
    const rec = recipientOfWeek(pod, w);
    if (rec) catchUps.push({ cycleWeek: w, recipientUserId: rec.userId, recipientName: rec.displayName, current: w === week });
  }
  const weekDue = pod.directWeek?.dueAt ? new Date(pod.directWeek.dueAt).getTime() : 0;
  const dueAt = new Date(Math.max(weekDue, now.getTime() + CATCH_UP_LEAD_MS));
  const laterPayments = Math.max(0, total - week);
  const creator = creatorHoldingLast(pod);
  return {
    vacancyId: v.id,
    access: v.status as 'INVITE' | 'PUBLIC' | 'FOLLOWER',
    // The creator keeps the last week; the newcomer is paid the week before.
    payoutWeek: creator ? total : total + 1,
    beforeCreator: Boolean(creator),
    creatorName: creator ? creator.displayName : null,
    weeklyUsd: D,
    weeklyFeeUsd: weeklyFeeUsd(D),
    catchUps,
    catchUpDueAt: dueAt.toISOString(),
    catchUpDueLabel: whenLabel(dueAt.toISOString()),
    laterPayments,
    paymentsTotal: catchUps.length + laterPayments,
    payUsd: Math.round(D * (catchUps.length + laterPayments) * 100) / 100,
    receiveUsd: Math.round(D * pod.members.length * 100) / 100,
  };
}

/**
 * Puts a newcomer in the open seat (the caller has checked they may join and
 * that they signed the Pod Agreement): the payout week just before the
 * creator's (the creator moves back a week and stays last), catch-up payments.
 */
export function fillSeat(pod: Pod, user: User, signatureName: string, now: Date = new Date()): { member: PodMembership; terms: NonNullable<ReturnType<typeof seatTerms>> } {
  const d = need();
  const terms = seatTerms(pod, now);
  const v = openSeat(pod);
  if (!terms || !v) throw new VacancyError(409, 'NO_OPEN_SEAT', 'This pod has no open seat right now.');
  if (pod.members.some(m => m && m.userId === user.id)) throw new VacancyError(400, 'ALREADY_MEMBER', 'You are already a member of this pod.');
  if (v.removedUserId === user.id) throw new VacancyError(403, 'NOT_ALLOWED', 'You can\'t take back a seat you were removed from.');
  const nowIso = now.toISOString();
  const lastIndex = pod.members.reduce((mx, m) => Math.max(mx, m?.rotationIndex ?? -1), -1);
  const creator = creatorHoldingLast(pod);
  const name = user.displayName && user.displayName !== 'Verified Member' ? user.displayName : (user.email ? user.email.split('@')[0] : 'Member');
  const member: PodMembership = {
    id: `pm_${Date.now()}_${pod.members.length + 1}`,
    podId: pod.id,
    userId: user.id,
    displayName: name,
    email: user.email,
    avatarUrl: user.avatarUrl || '',
    platform: user.platform || 'DoorDash',
    rotationIndex: creator ? creator.rotationIndex : lastIndex + 1,
    hasReceivedPayout: false,
    delinquencyStatus: 'CLEAN',
    joinedAt: nowIso,
    agreementSignedAt: nowIso,
    agreementSignatureName: signatureName,
  };
  if (creator) creator.rotationIndex += 1;
  pod.members.push(member);
  pod.members.sort((a, b) => a.rotationIndex - b.rotationIndex);
  pod.memberCount = pod.members.length;
  pod.totalCycles = (pod.totalCycles || pod.members.length - 1) + 1;
  pod.weeklyPoolTarget = pod.members.length * (Number(pod.depositTier) || 0);
  v.status = 'FILLED';
  v.filledByUserId = user.id;
  v.filledByName = name;
  v.filledAt = nowIso;

  const dueAt = new Date(terms.catchUpDueAt);
  const made = [];
  for (const c of terms.catchUps) {
    const p = addCatchUpPayment(pod, c.cycleWeek, { userId: c.recipientUserId, displayName: c.recipientName }, { userId: user.id, displayName: name }, dueAt, now);
    if (!p) continue;
    made.push(p);
    d.notify(c.recipientUserId, pod, 'DEPOSIT_DUE', `${name} will pay you ${money(p.amountUsd)}`,
      `${name} took ${v.removedName}'s seat in "${pod.name}" and will send you the week ${c.cycleWeek} payment you were short (${money(p.amountUsd)}) by ${dueLabel(p.dueAt)}. Confirm it on the pod page when it arrives.`, { paymentId: p.id });
  }
  const list = terms.catchUps.map(c => `week ${c.cycleWeek} to ${c.recipientName}`).join(', ');
  d.notify(user.id, pod, 'STATUS_CHANGE', `You joined "${pod.name}"`,
    `Your payout week is week ${terms.payoutWeek}${creator ? `, just before ${creator.displayName}'s (the creator goes last)` : ', the last one'}. ${made.length ? `First, send ${made.length} payment${made.length === 1 ? '' : 's'} of ${money(terms.weeklyUsd)} (${list}) by ${terms.catchUpDueLabel}, from the pod page. ` : ''}After that you pay each week's recipient like everyone else.`,
    { podId: pod.id });
  for (const m of pod.members) {
    if (!m || m.userId === user.id || made.some(p => p.recipientUserId === m.userId)) continue;
    d.notify(m.userId, pod, 'STATUS_CHANGE', `${name} took the open seat`,
      m.userId === creator?.userId
        ? `${name} took ${v.removedName}'s seat in "${pod.name}" and is paid in week ${terms.payoutWeek}. You stay last: your payout week moves to week ${creator.rotationIndex + 1}.`
        : `${name} took ${v.removedName}'s seat in "${pod.name}". Their payout week is week ${terms.payoutWeek}${creator ? `, just before ${creator.displayName}, who stays last` : ', the last one'}. The pod now runs ${pod.totalCycles} weeks.`, { podId: pod.id });
  }
  d.chat(pod, `👋 ${name} took ${v.removedName}'s seat. Their payout week is week ${terms.payoutWeek}${creator ? `; ${creator.displayName} stays last, in week ${creator.rotationIndex + 1}` : ', the last one'}.`, { kind: 'direct_pay_seat_filled', vacancyId: v.id });
  d.audit(pod.id, user.id, name, 'DIRECT_PAY_SEAT_FILLED',
    `Took the seat left by ${v.removedName} (${terms.access === 'PUBLIC' ? 'listed publicly' : terms.access === 'FOLLOWER' ? "through the creator's link" : 'by invitation'}); payout week ${terms.payoutWeek}; ${made.length} catch-up payment(s) due ${dueAt.toISOString()}. Signed the Pod Agreement as "${signatureName}".`,
    { vacancyId: v.id, payoutWeek: terms.payoutWeek, catchUps: made.map(p => p.id) });
  d.persist();
  return { member, terms };
}

/** The open seats, for the pod page (members) or the public listing (everyone else). */
export function vacancyView(pod: Pod, viewer: User | null, isMember: boolean, now: Date = new Date()) {
  const open = openVacancies(pod);
  return {
    seats: open.map(v => ({
      id: v.id,
      status: v.status,
      decideBy: v.decideBy,
      ...(isMember ? { removedName: v.removedName, decidedByName: v.decidedByName || null, canDecide: Boolean(viewer && canDecide(pod, viewer.id)) } : {}),
    })),
    seat: seatTerms(pod, now),
  };
}
