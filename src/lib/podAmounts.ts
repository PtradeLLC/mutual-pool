// What a pod pays out each week, as shown on the pod card and pod page.
import type { Pod } from '../types';

/** Direct Pay: the recipient is paid by everyone else, so 20 people at $50 is $950. */
export function weeklyPayoutUsd(pod: Pick<Pod, 'paymentRail' | 'depositTier'>, members: number): number {
  const payers = pod.paymentRail === 'DIRECT' ? Math.max(0, members - 1) : members;
  return payers * (pod.depositTier || 0);
}

/** The parts of GET /api/pods/:id/direct-pay the pod page's totals need. */
export interface DirectPayTotalsSource {
  week?: { expectedCount: number; confirmedCount: number; coveredCount?: number; expectedUsd: number; confirmedUsd: number; coveredUsd?: number } | null;
  history?: Array<{ confirmed: number; covered?: number }>;
}

/** Money that reached recipients: payments they confirmed, plus ones the safety net covered. */
export function directPayTotals(view: DirectPayTotalsSource, depositTier: number) {
  const w = view.week;
  return {
    week: w ? {
      receivedUsd: w.confirmedUsd + (w.coveredUsd || 0),
      expectedUsd: w.expectedUsd,
      receivedCount: w.confirmedCount + (w.coveredCount || 0),
      expectedCount: w.expectedCount,
    } : null,
    allWeeksUsd: (view.history || []).reduce((sum, h) => sum + (h.confirmed + (h.covered || 0)) * depositTier, 0),
  };
}
