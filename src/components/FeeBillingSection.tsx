import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, Landmark, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useToast } from '../context/ToastContext';

// Direct Pay: the card or bank MutualPool bills its own fees to
// (src/server/directPayFees.ts). Members pay each other directly; this is only
// ever charged MutualPool's 5% / 10% fees, on confirmed payments, on Fridays.

export interface FeeSummary {
  enabled: boolean;
  rates: { paymentPct: number; payoutPct: number };
  billing: { status: string; kind: 'CARD' | 'BANK'; brand: string | null; bankName: string | null; last4: string | null } | null;
  unbilledUsd: number;
  processingUsd: number;
  paidUsd: number;
  overdue: { since: string; amountUsd: number; failedCharges: number; restricted?: boolean } | null;
  nextBillingAt: string;
  cardBundleMinUsd: number;
  charges: Array<{ id: string; amountUsd: number; status: string; method: string; last4: string | null; createdAt: string; failureReason: string | null }>;
}

const money = (n: number) => `$${n.toFixed(2)}`;
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

export const FeeBillingSection: React.FC<{ onChanged?: () => void }> = ({ onChanged }) => {
  const toast = useToast();
  const [fees, setFees] = useState<FeeSummary | null>(null);
  const [busy, setBusy] = useState<'setup' | 'pay' | null>(null);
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
        window.location.href = body.url; // Stripe Checkout; returns to /?fees=success
        return;
      }
      if (body.fees) setFees(body.fees);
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
      if (body.fees) setFees(body.fees);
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

  const b = fees.billing;
  const active = b?.status === 'ACTIVE';
  const owed = fees.overdue ? fees.unbilledUsd : 0;

  return (
    <section className="pt-4 border-t border-gray-200 space-y-3" aria-labelledby="fee-billing-title">
      <div>
        <h3 id="fee-billing-title" className="text-sm font-bold text-[#111827]">How you pay MutualPool&apos;s fees</h3>
        <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
          MutualPool never takes anything out of the money members send each other. Its fees are billed separately: {fees.rates.paymentPct}% of each payment you make
          and {fees.rates.payoutPct}% of each payment you receive, only once the payment is confirmed. Billed on Fridays.
        </p>
      </div>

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
      {!active && <p className="text-[11px] text-[#6B7280]">You need one before your pod can start. Stripe keeps the details; MutualPool never sees your full card or account number.</p>}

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

      {error && <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5" role="alert">{error}</p>}
    </section>
  );
};
