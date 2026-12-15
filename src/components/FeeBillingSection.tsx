import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, Landmark, Loader2, AlertTriangle, CheckCircle2, LifeBuoy } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { openExternal } from '../lib/native';

// Direct Pay: the card or bank MutualPool bills its own fees to
// (src/server/directPayFees.ts, src/server/safetyNet.ts). Members pay each
// other directly; this is only ever charged MutualPool's fees (the 5%
// safety-net fee, billed weekly, and the 10% platform fee on payouts) and, for
// a member who missed a payment, what the safety net covered.

export interface SafetyNetMember {
  owedUsd: number;
  repaymentInFlight: boolean;
  hasPayoutAccount: boolean;
  waitingUsd: number;
  payoutsToMe: Array<{ id: string; podName: string; cycleWeek: number; payerName: string; netUsd: number; status: string; createdAt: string }>;
  repayments: Array<{ id: string; amountUsd: number; status: string; createdAt: string; failureReason: string | null }>;
}

// Host Rewards: 3% of the payments the host's pod members receive (src/server/hostRewards.ts).
export interface HostRewardsMember {
  ratePct: number;
  earnedUsd: number;
  paidUsd: number;
  waitingForAccountUsd: number;
  processingUsd: number;
  hasPayoutAccount: boolean;
  recent: Array<{ id: string; podName: string; cycleWeek: number; amountUsd: number; kind: string; status: string; createdAt: string }>;
}

export interface FeeSummary {
  enabled: boolean;
  rates: { paymentPct: number; payoutPct: number; safetyNetPct?: number };
  billing: { status: string; kind: 'CARD' | 'BANK'; brand: string | null; bankName: string | null; last4: string | null } | null;
  unbilledUsd: number;
  processingUsd: number;
  paidUsd: number;
  overdue: { since: string; amountUsd: number; failedCharges: number; restricted?: boolean } | null;
  nextBillingAt: string;
  cardBundleMinUsd: number;
  charges: Array<{ id: string; amountUsd: number; status: string; method: string; last4: string | null; createdAt: string; failureReason: string | null }>;
  recentFees?: Array<{ id: string; podName: string; cycleWeek: number; kind: string; amountUsd: number; label?: string; status: string; createdAt: string }>;
  safetyNet?: SafetyNetMember;
  hostRewards?: HostRewardsMember | null;
}

const money = (n: number) => `$${n.toFixed(2)}`;
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

export const FeeBillingSection: React.FC<{ onChanged?: () => void }> = ({ onChanged }) => {
  const toast = useToast();
  const [fees, setFees] = useState<FeeSummary | null>(null);
  const [busy, setBusy] = useState<'setup' | 'pay' | 'repay' | 'payout' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch('/api/direct-pay/fees', { headers: { Accept: 'application/json' } })
      .then(r => (r.ok ? r.json() : Promise.reject(r)))
      .then(setFees)
      .catch(() => setError('Could not load your fee details.'));
  }, []);
  useEffect(load, [load]);

  if (!fees) return error ? <p className="text-xs text-rose-700">{error}</p> : null;
  if (!fees.enabled) return null;

  const setup = async () => {
    setBusy('setup');
    setError(null);
    try {
      const res = await fetch('/api/direct-pay/fees/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || 'Could not open the card and bank setup.');
      if (body.url) {
        void openExternal(body.url); // Stripe Checkout; returns to /?fees=success
        return;
      }
      if (body.fees) setFees(f => ({ ...body.fees, safetyNet: body.fees.safetyNet || f?.safetyNet, hostRewards: body.fees.hostRewards ?? f?.hostRewards }));
      toast.success('Card added for MutualPool fees.');
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the card and bank setup.');
    } finally {
      setBusy(null);
    }
  };

  const payNow = async () => {
    setBusy('pay');
    setError(null);
    try {
      const res = await fetch('/api/direct-pay/fees/pay-now', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const body = await res.json().catch(() => ({}));
      if (body.fees) setFees(f => ({ ...body.fees, safetyNet: body.fees.safetyNet || f?.safetyNet, hostRewards: body.fees.hostRewards ?? f?.hostRewards }));
      if (!res.ok) throw new Error(body.message || 'Could not charge your fees.');
      if (body.charge?.status === 'SUCCEEDED') toast.success(`Paid ${money(body.charge.amountUsd)} in fees. Thank you!`);
      else if (body.charge?.status === 'PROCESSING') toast.info('Bank payment started. It usually settles within 4 business days.');
      else throw new Error(body.charge?.failureReason || 'The charge was declined. Try another card or bank.');
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not charge your fees.');
    } finally {
      setBusy(null);
    }
  };

  // Repay what the safety net covered for this member's missed payments.
  const repay = async () => {
    setBusy('repay');
    setError(null);
    try {
      const res = await fetch('/api/direct-pay/safety-net/repay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const body = await res.json().catch(() => ({}));
      if (body.safetyNet) setFees(f => (f ? { ...f, safetyNet: body.safetyNet } : f));
      if (!res.ok) throw new Error(body.message || 'Could not take the payment.');
      if (body.charge?.status === 'SUCCEEDED') toast.success(`Repaid ${money(body.charge.amountUsd)}. Thank you!`);
      else if (body.charge?.status === 'PROCESSING') toast.info('Bank payment started. It usually settles within 4 business days.');
      else throw new Error(body.charge?.failureReason || 'The charge was declined. Try another card or bank.');
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not take the payment.');
    } finally {
      setBusy(null);
    }
  };

  // A safety-net payment is waiting: set up a Stripe payout account to receive it.
  const setupPayout = async () => {
    setBusy('payout');
    setError(null);
    try {
      const res = await fetch('/api/users/connect/onboarding-link', { method: 'POST', headers: { Accept: 'application/json' } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.url) throw new Error(body.message || 'Could not open the payout account setup.');
      void openExternal(body.url); // Stripe onboarding; returns to /?stripe_success=true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the payout account setup.');
      setBusy(null);
    }
  };

  const b = fees.billing;
  const active = b?.status === 'ACTIVE';
  const sn = fees.safetyNet;
  const owed = fees.overdue ? fees.unbilledUsd : 0;

  return (
    <section className="pt-4 border-t border-gray-200 space-y-3" aria-labelledby="fee-billing-title">
      <div>
        <h3 id="fee-billing-title" className="text-sm font-bold text-[#111827]">How you pay MutualPool&apos;s fees</h3>
        <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
          MutualPool never takes anything out of the money members send each other. Its two fees are billed here, usually on Fridays: a {fees.rates.safetyNetPct ?? fees.rates.paymentPct}% safety-net fee
          on each payment you make, billed the Friday after you pay, and a {fees.rates.payoutPct}% platform fee on your payout. Nothing is charged to create or join a pod.
        </p>
      </div>

      {sn && sn.owedUsd > 0 && (
        <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800 space-y-2" role="alert">
          <div className="flex gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>You owe MutualPool {money(sn.owedUsd)}.</strong> The safety net paid your pod for payments you missed. Your account is restricted
              (no creating or joining pods) until it&apos;s repaid.
            </div>
          </div>
          {sn.repaymentInFlight ? (
            <p className="font-semibold">Your repayment is processing.</p>
          ) : active && (
            <button type="button" disabled={busy !== null} onClick={repay}
              className="w-full px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5">
              {busy === 'repay' && <Loader2 className="w-4 h-4 animate-spin" />} Pay {money(sn.owedUsd)} now
            </button>
          )}
        </div>
      )}

      {sn && sn.waitingUsd > 0 && (
        <div className="p-3 rounded-lg border border-violet-200 bg-violet-50 text-xs text-violet-900 space-y-2">
          <div className="flex gap-2">
            <LifeBuoy className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>MutualPool&apos;s safety net owes you {money(sn.waitingUsd)}.</strong> A member of your pod missed a payment to you.
              {sn.hasPayoutAccount ? ' It\'s on its way.' : ' Set up a Stripe payout account to receive it: your name, date of birth and bank account, a few minutes. It\'s paid automatically once the account is ready. There\'s no deadline.'}
            </div>
          </div>
          {!sn.hasPayoutAccount && (
            <button type="button" disabled={busy !== null} onClick={setupPayout}
              className="w-full px-4 py-2 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-sm font-bold disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5">
              {busy === 'payout' && <Loader2 className="w-4 h-4 animate-spin" />} Set up payout account
            </button>
          )}
        </div>
      )}

      {fees.hostRewards && (
        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-900 space-y-2">
          <div>
            <strong>Host Reward:</strong> you earn {fees.hostRewards.ratePct}% of each payment your pod members receive, out of MutualPool&apos;s platform fee. Paid monthly and when a pod ends.
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded bg-white border border-emerald-100"><div className="text-[10px] uppercase text-emerald-700">Earned</div><div className="font-bold">{money(fees.hostRewards.earnedUsd)}</div></div>
            <div className="p-2 rounded bg-white border border-emerald-100"><div className="text-[10px] uppercase text-emerald-700">On its way</div><div className="font-bold">{money(fees.hostRewards.waitingForAccountUsd + fees.hostRewards.processingUsd)}</div></div>
            <div className="p-2 rounded bg-white border border-emerald-100"><div className="text-[10px] uppercase text-emerald-700">Paid</div><div className="font-bold">{money(fees.hostRewards.paidUsd)}</div></div>
          </div>
          {fees.hostRewards.waitingForAccountUsd > 0 && !fees.hostRewards.hasPayoutAccount && (
            <>
              <p>Set up a Stripe payout account to receive your {money(fees.hostRewards.waitingForAccountUsd)}: your name, date of birth and bank account, a few minutes. It&apos;s paid automatically once the account is ready.</p>
              {!(sn && sn.waitingUsd > 0 && !sn.hasPayoutAccount) && (
                <button type="button" disabled={busy !== null} onClick={setupPayout}
                  className="w-full px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5">
                  {busy === 'payout' && <Loader2 className="w-4 h-4 animate-spin" />} Set up payout account
                </button>
              )}
            </>
          )}
          <p className="text-[10.5px] text-emerald-800/80">Host Rewards are taxable income.</p>
        </div>
      )}

      {fees.overdue && (
        <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800 flex gap-2" role="alert">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>{money(owed || fees.overdue.amountUsd)} in fees is overdue.</strong>{' '}
            {fees.overdue.restricted
              ? "You can't create, join or start pods until it's paid."
              : 'We\'ll try again soon. Update your card or bank if it has changed.'}
          </div>
        </div>
      )}

      {active ? (
        <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-gray-200 bg-gray-50">
          <div className="flex items-center gap-2 min-w-0">
            {b!.kind === 'BANK' ? <Landmark className="w-4 h-4 text-[#005FB8]" /> : <CreditCard className="w-4 h-4 text-[#005FB8]" />}
            <span className="text-sm font-bold text-[#111827] truncate">
              {b!.kind === 'BANK' ? (b!.bankName || 'Bank account') : (b!.brand ? b!.brand.toUpperCase() : 'Card')} ••••{b!.last4 || ''}
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-label="Active" />
          </div>
          <button type="button" disabled={busy !== null} onClick={setup} className="text-xs font-bold text-[#005FB8] hover:underline disabled:opacity-50 cursor-pointer">
            {busy === 'setup' ? 'Opening…' : 'Change'}
          </button>
        </div>
      ) : (
        <button type="button" disabled={busy !== null} onClick={setup}
          className="w-full px-4 py-2.5 rounded-lg bg-[#005FB8] hover:bg-[#004C93] text-white text-sm font-bold disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5">
          {busy === 'setup' ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
          Add a card or bank for fees
        </button>
      )}
      {!active && <p className="text-[11px] text-[#6B7280]">You need one to create or join a pod. Stripe keeps the details; MutualPool never sees your full card or account number.</p>}

      <dl className="grid grid-cols-3 gap-2 text-center">
        <div className="p-2 rounded-lg bg-gray-50"><dt className="text-[10px] uppercase tracking-wide text-[#6B7280]">To bill</dt><dd className="text-sm font-bold text-[#111827]">{money(fees.unbilledUsd)}</dd></div>
        <div className="p-2 rounded-lg bg-gray-50"><dt className="text-[10px] uppercase tracking-wide text-[#6B7280]">Processing</dt><dd className="text-sm font-bold text-[#111827]">{money(fees.processingUsd)}</dd></div>
        <div className="p-2 rounded-lg bg-gray-50"><dt className="text-[10px] uppercase tracking-wide text-[#6B7280]">Paid</dt><dd className="text-sm font-bold text-[#111827]">{money(fees.paidUsd)}</dd></div>
      </dl>
      <p className="text-[11px] text-[#6B7280]">
        Next billing: {day(fees.nextBillingAt)}.{b?.kind === 'CARD' ? ` Card fees are bundled until they reach ${money(fees.cardBundleMinUsd)} (or 4 weeks) to keep card costs down.` : ''}
      </p>

      {active && fees.unbilledUsd >= 0.5 && (fees.overdue || fees.unbilledUsd > 0) && (
        <button type="button" disabled={busy !== null} onClick={payNow}
          className={`w-full px-4 py-2 rounded-lg text-sm font-bold disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5 ${fees.overdue ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'border border-gray-300 text-[#111827] hover:bg-gray-50'}`}>
          {busy === 'pay' && <Loader2 className="w-4 h-4 animate-spin" />} Pay {money(fees.unbilledUsd)} now
        </button>
      )}

      {(fees.recentFees || []).length > 0 && (
        <div className="text-[11px] text-[#374151] space-y-1">
          <div className="font-bold text-[#111827]">Recent fees</div>
          {(fees.recentFees || []).slice(0, 6).map(f => (
            <div key={f.id} className="flex justify-between gap-2">
              <span className="truncate">{f.podName}, week {f.cycleWeek} · {f.label || (f.kind === 'PAYOUT' ? 'platform fee' : 'safety-net fee')}</span>
              <span className="font-mono shrink-0">{money(f.amountUsd)} {f.status === 'PAID' ? 'paid' : f.status === 'BILLING' ? 'processing' : f.status === 'WAIVED' ? 'waived' : 'next bill'}</span>
            </div>
          ))}
        </div>
      )}

      {sn && sn.payoutsToMe.some(p => p.status === 'PAID') && (
        <div className="text-[11px] text-[#374151] space-y-1">
          <div className="font-bold text-[#111827]">Safety net</div>
          {sn.payoutsToMe.filter(p => p.status === 'PAID').slice(0, 3).map(p => (
            <div key={p.id} className="flex justify-between gap-2">
              <span className="truncate">Paid to you · {p.podName}, week {p.cycleWeek}</span>
              <span className="font-mono">{money(p.netUsd)}</span>
            </div>
          ))}
        </div>
      )}

      {error && <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5" role="alert">{error}</p>}
    </section>
  );
};
