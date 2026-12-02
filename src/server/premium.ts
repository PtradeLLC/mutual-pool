// Premium perks unlock for members in good standing in a savings pod: they are
// in an active pod, they are not behind or on a hardship hold, and their last
// PREMIUM_ON_TIME_REQUIRED weekly deposits in that pod were paid on time.
//
// "On time" means the member paid it themselves: the scheduled weekly debit,
// a deposit they made, or the first deposit when they created or joined the
// pod. A week that was covered for them (late auto-deduction, the welcome
// match, a hardship advance, MutualPool's escrow or other members) is not on
// time. On bank-payment pods, a week is on time when its debit went through.

import type { Deposit, Pod, PremiumStatus, RailTransfer } from '../types';

export const PREMIUM_ON_TIME_REQUIRED = 4;

const ON_TIME_LEDGER_REF = /^ledger_(create_pod|join_pod|deposit)_/;

export function isOnTimeDeposit(d: Deposit): boolean {
  if (d.status !== 'COMPLETE') return false;
  if (d.scheduledSweepType === 'THURSDAY_AUTOMATED') return true;
  return ON_TIME_LEDGER_REF.test(String(d.stripePaymentId || ''));
}

export interface PremiumInputs {
  pods: Pod[];
  deposits: Deposit[];
  /** Bank-payment contributions for a pod (empty for ledger pods). */
  railTransfersForPod?: (podId: string) => RailTransfer[];
}

/** How many of the member's most recent weekly deposits in this pod were on time, in a row. */
function onTimeStreak(userId: string, pod: Pod, inputs: PremiumInputs): number {
  const rail = (inputs.railTransfersForPod?.(pod.id) || [])
    .filter(t => t.kind === 'CONTRIBUTION' && t.payerUserId === userId && t.status !== 'cancelled');
  let history: boolean[];
  if (pod.paymentRail === 'BANK' || rail.length) {
    history = rail
      .filter(t => t.status !== 'pending')
      .sort((a, b) => (b.cycleWeek - a.cycleWeek) || String(b.createdAt).localeCompare(String(a.createdAt)))
      .map(t => t.status === 'processed');
  } else {
    history = inputs.deposits
      .filter(d => d && d.podId === pod.id && d.userId === userId && d.status === 'COMPLETE')
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map(isOnTimeDeposit);
  }
  let streak = 0;
  for (const onTime of history) {
    if (!onTime) break;
    streak += 1;
  }
  return streak;
}

export function premiumStanding(userId: string | null | undefined, inputs: PremiumInputs): PremiumStatus {
  const base: PremiumStatus = { active: false, onTimeDeposits: 0, required: PREMIUM_ON_TIME_REQUIRED, reason: 'NO_ACTIVE_POD' };
  if (!userId) return base;
  let best: PremiumStatus = base;
  for (const pod of inputs.pods) {
    if (!pod || pod.status !== 'ACTIVE') continue;
    const member = pod.members?.find(m => m && m.userId === userId);
    if (!member) continue;
    const behind = member.delinquencyStatus !== 'CLEAN'
      || member.hardshipStatus === 'PENDING_APPROVAL'
      || member.hardshipStatus === 'INACTIVE_HOLD';
    const streak = behind ? 0 : onTimeStreak(userId, pod, inputs);
    const status: PremiumStatus = {
      active: !behind && streak >= PREMIUM_ON_TIME_REQUIRED,
      onTimeDeposits: Math.min(streak, PREMIUM_ON_TIME_REQUIRED),
      required: PREMIUM_ON_TIME_REQUIRED,
      podId: pod.id,
      podName: pod.name,
      reason: behind ? 'BEHIND' : streak >= PREMIUM_ON_TIME_REQUIRED ? undefined : 'BUILDING',
    };
    if (status.active) return status;
    // Show progress from the pod where the member is closest to unlocking.
    if (best.reason === 'NO_ACTIVE_POD' || status.onTimeDeposits > best.onTimeDeposits) best = status;
  }
  return best;
}
