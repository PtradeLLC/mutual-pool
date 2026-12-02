// Brand-campaign shift pay: MutualPool pays couriers for verified shifts with a
// Stripe Connect transfer to the courier's own connected account, out of
// MutualPool's platform balance (funded by the advertiser's invoice). Nothing
// is credited to a MutualPool balance.
//
// Safety rules:
// - A campaign pays out only up to the budget an admin recorded once the
//   advertiser paid (payoutBudgetUsd). Budget use is recomputed from the shift
//   records every time, so it can't drift.
// - Every transfer carries a Stripe idempotency key. After an unclear failure
//   (timeout, outage, crash mid-request) the same key is retried, so Stripe
//   returns the original transfer instead of paying twice. Stripe keeps keys
//   for 24 hours; if a payout is still unclear after KEY_REUSE_WINDOW_MS it
//   goes to an admin to check in Stripe.
// - After a clear refusal (e.g. not enough platform balance) nothing moved, so
//   the next attempt uses a new key. Repeated refusals go to an admin.

export type ShiftPayoutStatus = 'PENDING_GEAR_VERIFICATION' | 'PROCESSING' | 'PAID' | 'WITHHELD' | 'NEEDS_REVIEW';

/** The payout fields of a shift record (server.ts ShiftRecord). */
export interface PayableShift {
  id: string;
  courierId: string;
  courierName: string;
  campaign: { id: string; title: string; brandName: string; dailyPayout: number };
  completedAt?: number;
  payoutEligible?: boolean;
  payoutStatus?: ShiftPayoutStatus;
  payoutAmountUsd?: number;
  payoutTransferId?: string;
  payoutPaidAt?: number;
  payoutAttempts?: number;
  payoutRefusals?: number;
  payoutNextAttemptAt?: number;
  payoutError?: string;
  payoutErrorCode?: string;
  /** Current idempotency-key version and when it was first sent. */
  payoutKeyVersion?: number;
  payoutKeyFirstSentAt?: number;
  /** A transfer request may have reached Stripe and its outcome isn't known yet. */
  payoutInFlight?: boolean;
  payoutResolvedBy?: string;
  payoutResolutionNote?: string;
}

export interface FundedCampaign {
  id: string;
  dailyPayout: number;
  payoutBudgetUsd?: number;
}

export interface PayoutCourier {
  id: string;
  kycStatus?: string;
  treasury?: { stripeAccountId?: string; status?: string };
}

export interface TransferRequest {
  destinationAccountId: string;
  amountUsd: number;
  idempotencyKey: string;
  description: string;
  metadata: Record<string, string>;
}

export interface ShiftPayoutDeps {
  transfer(req: TransferRequest): Promise<{ id: string }>;
  /** Make the shift's state durable before money moves. Returns false if saving failed. */
  persistNow(): Promise<boolean>;
  findCourier(userId: string): PayoutCourier | undefined;
  findCampaign(campaignId: string): FundedCampaign | undefined;
  allShifts(): PayableShift[];
  /** Skip the payout-account check (demo mode only). */
  skipAccountCheck?: boolean;
  /** No budget recorded means unlimited (demo mode only). */
  unlimitedWithoutBudget?: boolean;
  onPaid?(shift: PayableShift): void;
  onProblem?(level: 'warning' | 'error', kind: string, message: string, shift: PayableShift): void;
  now?(): number;
}

export const KEY_REUSE_WINDOW_MS = 20 * 60 * 60 * 1000;
export const MAX_REFUSALS = 8;
const RETRY_AFTER_UNCLEAR_MS = 10 * 60 * 1000;
const RETRY_AFTER_REFUSAL_MS = 60 * 60 * 1000;
const RETRY_AFTER_NO_ACCOUNT_MS = 6 * 60 * 60 * 1000;

const roundCents = (n: number) => Math.round(n * 100) / 100;

export function payoutAccountReady(courier: PayoutCourier | undefined): courier is PayoutCourier & { treasury: { stripeAccountId: string } } {
  return Boolean(courier && courier.kycStatus === 'VERIFIED' && courier.treasury?.status === 'ACTIVE' && String(courier.treasury?.stripeAccountId || '').startsWith('acct_'));
}

/** Money paid, or possibly paid, against a campaign's budget. */
export function campaignPayoutsUsedUsd(campaignId: string, shifts: PayableShift[]): number {
  let used = 0;
  for (const s of shifts) {
    if (!s || s.campaign?.id !== campaignId) continue;
    if (s.payoutStatus === 'PAID' || s.payoutStatus === 'NEEDS_REVIEW' || s.payoutInFlight) used += s.payoutAmountUsd || 0;
  }
  return roundCents(used);
}

/** Pay still owed for verified shifts that haven't been sent. */
export function campaignPayoutsOwedUsd(campaignId: string, shifts: PayableShift[]): number {
  let owed = 0;
  for (const s of shifts) {
    if (s && s.campaign?.id === campaignId && s.payoutStatus === 'PROCESSING' && !s.payoutInFlight) owed += s.payoutAmountUsd || 0;
  }
  return roundCents(owed);
}

/** Budget left for new shifts: what isn't paid, possibly paid, or owed already. */
export function campaignBudgetLeftUsd(campaign: FundedCampaign, shifts: PayableShift[]): number | null {
  if (typeof campaign.payoutBudgetUsd !== 'number') return null;
  return roundCents(campaign.payoutBudgetUsd - campaignPayoutsUsedUsd(campaign.id, shifts) - campaignPayoutsOwedUsd(campaign.id, shifts));
}

/** Stripe refused outright (nothing moved), as opposed to an unclear outcome. */
export function isClearRefusal(err: any): boolean {
  const type = err?.type;
  if (['StripeInvalidRequestError', 'StripeCardError', 'StripePermissionError', 'StripeAuthenticationError'].includes(type)) return true;
  const status = typeof err?.statusCode === 'number' ? err.statusCode : undefined;
  return status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 409 && status !== 429;
}

const inFlight = new Set<string>();

export type PayoutOutcome = 'PAID' | 'WAITING' | 'RETRY' | 'NEEDS_REVIEW' | 'SKIPPED';

export async function payShift(shift: PayableShift, deps: ShiftPayoutDeps): Promise<PayoutOutcome> {
  const now = (deps.now || Date.now)();
  if (shift.payoutStatus !== 'PROCESSING' || inFlight.has(shift.id)) return 'SKIPPED';
  if (shift.payoutNextAttemptAt && now < shift.payoutNextAttemptAt) return 'SKIPPED';
  const amount = roundCents(shift.payoutAmountUsd || 0);
  if (!(amount > 0)) return 'SKIPPED';

  // A request from an earlier run may have reached Stripe. Its key can be
  // reused for a while; after that only a person can tell what happened.
  const keyVersion = shift.payoutKeyVersion || 1;
  const resending = Boolean(shift.payoutInFlight);
  if (resending && shift.payoutKeyFirstSentAt && now - shift.payoutKeyFirstSentAt > KEY_REUSE_WINDOW_MS) {
    shift.payoutStatus = 'NEEDS_REVIEW';
    shift.payoutError = 'The transfer outcome could not be confirmed with Stripe. Check Stripe for this shift before paying again.';
    shift.payoutErrorCode = 'UNCONFIRMED';
    await deps.persistNow();
    deps.onProblem?.('error', 'shift_payout_needs_review', `Shift ${shift.id} payout ($${amount.toFixed(2)} to ${shift.courierName}) is unconfirmed; check Stripe for idempotency key shiftpay_${shift.id}_${keyVersion}.`, shift);
    return 'NEEDS_REVIEW';
  }

  if (!resending) {
    const courier = deps.findCourier(shift.courierId);
    if (!deps.skipAccountCheck && !payoutAccountReady(courier)) {
      const first = shift.payoutErrorCode !== 'PAYOUT_ACCOUNT_REQUIRED';
      shift.payoutErrorCode = 'PAYOUT_ACCOUNT_REQUIRED';
      shift.payoutError = 'The courier has not finished identity and bank setup with Stripe.';
      shift.payoutNextAttemptAt = now + RETRY_AFTER_NO_ACCOUNT_MS;
      if (first) deps.onProblem?.('warning', 'shift_payout_no_account', `Shift ${shift.id}: ${shift.courierName} has no payout account yet; $${amount.toFixed(2)} is waiting.`, shift);
      return 'WAITING';
    }
    const campaign = deps.findCampaign(shift.campaign.id);
    const budget = campaign?.payoutBudgetUsd;
    const unlimited = typeof budget !== 'number' && deps.unlimitedWithoutBudget;
    if (!unlimited) {
      const used = campaignPayoutsUsedUsd(shift.campaign.id, deps.allShifts());
      if (typeof budget !== 'number' || used + amount > budget + 0.001) {
        const first = shift.payoutErrorCode !== 'AWAITING_CAMPAIGN_FUNDING';
        shift.payoutErrorCode = 'AWAITING_CAMPAIGN_FUNDING';
        shift.payoutError = `The campaign's funded budget is used up ($${used.toFixed(2)} of $${(budget || 0).toFixed(2)}).`;
        shift.payoutNextAttemptAt = now + RETRY_AFTER_REFUSAL_MS;
        if (first) deps.onProblem?.('error', 'shift_payout_unfunded', `Shift ${shift.id} for "${shift.campaign.title}" can't be paid: the campaign budget is used up. Record more funding to release $${amount.toFixed(2)}.`, shift);
        return 'WAITING';
      }
    }
    // Mark the request as possibly sent, durably, before it leaves.
    shift.payoutKeyVersion = keyVersion;
    shift.payoutKeyFirstSentAt = now;
    shift.payoutInFlight = true;
    if (!(await deps.persistNow())) {
      shift.payoutInFlight = false;
      shift.payoutKeyFirstSentAt = undefined;
      shift.payoutNextAttemptAt = now + RETRY_AFTER_UNCLEAR_MS;
      return 'RETRY';
    }
  }

  const courier = deps.findCourier(shift.courierId);
  const destination = courier?.treasury?.stripeAccountId || '';
  inFlight.add(shift.id);
  shift.payoutAttempts = (shift.payoutAttempts || 0) + 1;
  try {
    const transfer = await deps.transfer({
      destinationAccountId: destination,
      amountUsd: amount,
      idempotencyKey: `shiftpay_${shift.id}_${keyVersion}`,
      description: `MutualPool shift pay: ${shift.campaign.brandName}`,
      metadata: { shiftId: shift.id, campaignId: shift.campaign.id, courierId: shift.courierId },
    });
    shift.payoutStatus = 'PAID';
    shift.payoutTransferId = transfer.id;
    shift.payoutPaidAt = now;
    shift.payoutInFlight = false;
    shift.payoutError = undefined;
    shift.payoutErrorCode = undefined;
    shift.payoutNextAttemptAt = undefined;
    await deps.persistNow();
    deps.onPaid?.(shift);
    return 'PAID';
  } catch (err: any) {
    const message = String(err?.message || err).slice(0, 300);
    if (isClearRefusal(err)) {
      // Nothing moved: the next attempt needs a new key (Stripe replays a
      // refused request's error for the same key).
      shift.payoutInFlight = false;
      shift.payoutKeyVersion = keyVersion + 1;
      shift.payoutKeyFirstSentAt = undefined;
      shift.payoutRefusals = (shift.payoutRefusals || 0) + 1;
      shift.payoutError = message;
      shift.payoutErrorCode = String(err?.code || 'REFUSED');
      if (shift.payoutRefusals >= MAX_REFUSALS) {
        shift.payoutStatus = 'NEEDS_REVIEW';
        await deps.persistNow();
        deps.onProblem?.('error', 'shift_payout_needs_review', `Shift ${shift.id} payout to ${shift.courierName} was refused by Stripe ${shift.payoutRefusals} times: ${message}`, shift);
        return 'NEEDS_REVIEW';
      }
      shift.payoutNextAttemptAt = now + RETRY_AFTER_REFUSAL_MS;
      await deps.persistNow();
      if (shift.payoutRefusals === 1) deps.onProblem?.('error', 'shift_payout_refused', `Stripe refused shift ${shift.id} payout ($${amount.toFixed(2)} to ${shift.courierName}): ${message}. Retrying hourly.`, shift);
      return 'RETRY';
    }
    // Unclear: it may have gone through. Retry with the same key soon.
    shift.payoutError = message;
    shift.payoutErrorCode = 'UNCLEAR';
    shift.payoutNextAttemptAt = now + RETRY_AFTER_UNCLEAR_MS;
    await deps.persistNow();
    return 'RETRY';
  } finally {
    inFlight.delete(shift.id);
  }
}

/** Retry every payout that is due. Returns how many were paid. */
export async function payDueShifts(deps: ShiftPayoutDeps): Promise<{ paid: number; attempted: number }> {
  let paid = 0;
  let attempted = 0;
  const due = deps.allShifts().filter(s => s && s.payoutStatus === 'PROCESSING');
  for (const shift of due) {
    const outcome = await payShift(shift, deps);
    if (outcome !== 'SKIPPED') attempted += 1;
    if (outcome === 'PAID') paid += 1;
  }
  return { paid, attempted };
}

export type AdminResolution = 'PAID_IN_STRIPE' | 'NOT_PAID_RETRY' | 'CANCEL';

/**
 * An admin settles a payout after checking Stripe: it did go through (record
 * the transfer id), it didn't (send again with a new key), or it shouldn't be
 * paid. Retrying a payout that is merely waiting just brings the attempt forward.
 */
export function resolveShiftPayout(shift: PayableShift, resolution: AdminResolution, opts: { adminId: string; transferId?: string; note?: string; now?: number }): string | null {
  const now = opts.now ?? Date.now();
  if (resolution === 'PAID_IN_STRIPE') {
    if (shift.payoutStatus !== 'NEEDS_REVIEW' && !(shift.payoutStatus === 'PROCESSING' && shift.payoutInFlight)) return 'Only an unconfirmed payout can be marked as paid.';
    if (!/^tr_[A-Za-z0-9]+$/.test(opts.transferId || '')) return 'Enter the Stripe transfer id (tr_…).';
    shift.payoutStatus = 'PAID';
    shift.payoutTransferId = opts.transferId;
    shift.payoutPaidAt = now;
    shift.payoutInFlight = false;
  } else if (resolution === 'NOT_PAID_RETRY') {
    if (shift.payoutStatus === 'PROCESSING' && !shift.payoutInFlight) {
      shift.payoutNextAttemptAt = now;
    } else if (shift.payoutStatus === 'NEEDS_REVIEW' || (shift.payoutStatus === 'PROCESSING' && shift.payoutInFlight)) {
      shift.payoutStatus = 'PROCESSING';
      shift.payoutInFlight = false;
      shift.payoutKeyVersion = (shift.payoutKeyVersion || 1) + 1;
      shift.payoutKeyFirstSentAt = undefined;
      shift.payoutRefusals = 0;
      shift.payoutNextAttemptAt = now;
    } else {
      return 'This payout is not waiting to be sent.';
    }
  } else if (resolution === 'CANCEL') {
    if (shift.payoutStatus !== 'PROCESSING' && shift.payoutStatus !== 'NEEDS_REVIEW') return 'Only an unpaid payout can be cancelled.';
    if (shift.payoutInFlight) return 'This payout may have been sent. Check Stripe and mark it paid or not paid first.';
    shift.payoutStatus = 'WITHHELD';
    shift.payoutNextAttemptAt = undefined;
  }
  shift.payoutResolvedBy = opts.adminId;
  shift.payoutResolutionNote = (opts.note || '').slice(0, 500) || undefined;
  if (resolution !== 'NOT_PAID_RETRY') {
    shift.payoutError = undefined;
    shift.payoutErrorCode = undefined;
  }
  return null;
}
