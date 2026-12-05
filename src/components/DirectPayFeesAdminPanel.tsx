import React, { useCallback, useEffect, useState } from 'react';
import { Receipt, RefreshCw } from 'lucide-react';
import type { DirectPayFeeCharge } from '../types';
import { useToast } from '../context/ToastContext';

// Admin Ops: MutualPool's Direct Pay fees (src/server/directPayFees.ts).
// Totals, charges Stripe didn't confirm (resolve after checking the Stripe
// dashboard), and members whose fees are overdue.

interface AdminFees {
  enabled: boolean;
  totals: { paidUsd: number; unbilledUsd: number; processingUsd: number; waivedUsd: number };
  needsReview: DirectPayFeeCharge[];
  recentCharges: DirectPayFeeCharge[];
  overdueUsers: Array<{ userId: string; displayName: string; amountUsd: number; failedCharges: number; restricted?: boolean; since: string; hasMethod: boolean }>;
}

const money = (n: number) => `$${n.toFixed(2)}`;

export const DirectPayFeesAdminPanel: React.FC = () => {
  const toast = useToast();
  const [data, setData] = useState<AdminFees | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/direct-pay/fees', { headers: { Accept: 'application/json' } }).catch(() => null);
    if (res?.ok) setData(await res.json());
  }, []);
  useEffect(() => { void load(); }, [load]);

  const resolve = async (c: DirectPayFeeCharge, outcome: 'SUCCEEDED' | 'FAILED') => {
    setBusy(c.id);
    try {
      const res = await fetch(`/api/admin/direct-pay/fee-charges/${c.id}/resolve`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ outcome }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || 'Could not resolve.');
      toast.success(outcome === 'SUCCEEDED' ? 'Marked as charged.' : 'Marked as not charged.');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not resolve.');
    } finally {
      setBusy(null);
    }
  };

  if (!data || !data.enabled) return null;
  const totals: Array<[string, number]> = [
    ['Collected', data.totals.paidUsd],
    ['To bill', data.totals.unbilledUsd],
    ['Processing', data.totals.processingUsd],
    ['Waived', data.totals.waivedUsd],
  ];
  return (
    <section className="bg-white rounded-xl border border-[#DDE1E6] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-sm text-[#111827] flex items-center gap-2"><Receipt className="w-4 h-4 text-[#005FB8]" /> Direct Pay fees</h3>
        <button type="button" onClick={() => void load()} className="p-1.5 rounded-md hover:bg-gray-100 cursor-pointer" aria-label="Refresh"><RefreshCw className="w-4 h-4" /></button>
      </div>
      <dl className="grid grid-cols-4 gap-2 text-center text-xs">
        {totals.map(([k, v]) => (
          <div key={k} className="p-2 rounded-lg bg-gray-50"><dt className="text-[10px] uppercase text-[#6B7280]">{k}</dt><dd className="font-bold text-[#111827]">{money(v)}</dd></div>
        ))}
      </dl>
      {data.needsReview.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] text-rose-700 font-semibold">Stripe didn&apos;t confirm these charges. Check the Stripe dashboard (search the charge ID in the metadata), then record what happened.</p>
          {data.needsReview.map(c => (
            <div key={c.id} className="p-3 rounded-lg border border-rose-200 text-xs flex items-center justify-between gap-2">
              <div>{c.userName} · {money(c.amountUsd)} · {c.id}{c.stripePaymentIntentId ? ` · ${c.stripePaymentIntentId}` : ''}</div>
              <div className="flex gap-2 shrink-0">
                <button type="button" disabled={busy === c.id} onClick={() => resolve(c, 'FAILED')} className="px-2.5 py-1 rounded-md border border-rose-300 text-rose-700 font-bold disabled:opacity-50 cursor-pointer">Not charged</button>
                <button type="button" disabled={busy === c.id} onClick={() => resolve(c, 'SUCCEEDED')} className="px-2.5 py-1 rounded-md bg-emerald-600 text-white font-bold disabled:opacity-50 cursor-pointer">Charged</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {data.overdueUsers.length > 0 && (
        <div className="text-xs space-y-1">
          <p className="font-semibold text-[#111827]">Overdue fees</p>
          {data.overdueUsers.map(u => (
            <div key={u.userId} className="flex justify-between gap-2 text-[#374151]">
              <span>{u.displayName}{u.restricted ? ' · restricted' : ''}{u.hasMethod ? '' : ' · no card or bank'}</span>
              <span>{money(u.amountUsd)} · {u.failedCharges} failed</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
