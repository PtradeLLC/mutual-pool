import React, { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, RefreshCw } from 'lucide-react';
import type { SafetyNetCharge, SafetyNetEntry } from '../types';
import { useToast } from '../context/ToastContext';

// Admin Ops: the Direct Pay safety net (src/server/safetyNet.ts,
// SAFETY_NET_SPEC.md). The balance, adding MutualPool money, payouts that need
// a hand, charges Stripe didn't confirm, and members who owe the safety net.

interface PayoutRow {
  id: string; podId: string; podName: string; cycleWeek: number; payerName: string; recipientName: string;
  grossUsd: number; netUsd: number; status: string; createdAt: string; paidAt: string | null;
  failureReason?: string | null; withheldReason?: string | null; transferKey?: string; attempts?: number;
}
interface AdminNet {
  balanceUsd: number;
  totals: { feesUsd: number; refundsUsd: number; payoutsUsd: number; recoveriesUsd: number; seededUsd: number; adjustmentsUsd: number };
  lowBalanceAlertUsd: number;
  largestWorstCaseUsd: number;
  suggestedSeedUsd: number;
  payoutsNeedingAttention: PayoutRow[];
  recentPayouts: PayoutRow[];
  chargesNeedingReview: SafetyNetCharge[];
  owedUsers: Array<{ userId: string; displayName: string; owedUsd: number }>;
  recentEntries: SafetyNetEntry[];
}

const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;
const STATUS: Record<string, string> = {
  AWAITING_ACCOUNT: 'Waiting for payout setup',
  PROCESSING: 'Processing',
  NEEDS_REVIEW: 'Needs review',
  WITHHELD: 'Withheld',
  PAID: 'Paid',
};
const KIND: Record<SafetyNetEntry['kind'], string> = {
  FEE_IN: 'Safety-net fee', REFUND: 'Refund', PAYOUT: 'Paid to recipient', RECOVERY: 'Repaid by member', SEED: 'MutualPool money added', ADJUSTMENT: 'Adjustment',
};

export const SafetyNetAdminPanel: React.FC = () => {
  const toast = useToast();
  const [data, setData] = useState<AdminNet | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [alertAt, setAlertAt] = useState('');

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/direct-pay/safety-net', { headers: { Accept: 'application/json' } }).catch(() => null);
    if (res?.ok) setData(await res.json());
  }, []);
  useEffect(() => { void load(); }, [load]);

  const call = async (key: string, path: string, body: Record<string, unknown>, success: string) => {
    setBusy(key);
    try {
      const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.message || 'Something went wrong.');
      if (out.safetyNet) setData(out.safetyNet);
      else await load();
      toast.success(success);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Something went wrong.');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const payoutAction = (p: PayoutRow, action: 'WITHHOLD' | 'RELEASE' | 'RETRY' | 'MARK_PAID') => {
    const extra: Record<string, unknown> = {};
    if (action === 'WITHHOLD') {
      const reason = window.prompt(`Why hold the ${money(p.netUsd)} payout to ${p.recipientName}?`);
      if (!reason) return;
      extra.reason = reason;
    }
    if (action === 'MARK_PAID') {
      const transferId = window.prompt(`Stripe transfer id for ${p.recipientName}'s ${money(p.netUsd)} (search the key ${p.transferKey || p.id} in Stripe):`);
      if (!transferId) return;
      extra.transferId = transferId.trim();
    }
    void call(p.id, `/api/admin/direct-pay/safety-net/payouts/${p.id}`, { action, ...extra }, 'Done.');
  };

  if (!data) return null;
  const t = data.totals;
  const threshold = data.lowBalanceAlertUsd > 0 ? data.lowBalanceAlertUsd : data.largestWorstCaseUsd;
  const low = data.balanceUsd < threshold;

  return (
    <section className="bg-white rounded-xl border border-[#DDE1E6] p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-sm text-[#111827] flex items-center gap-2"><LifeBuoy className="w-4 h-4 text-violet-700" /> Safety net</h3>
        <button type="button" onClick={() => void load()} className="p-1.5 rounded-md hover:bg-gray-100 cursor-pointer" aria-label="Refresh"><RefreshCw className="w-4 h-4" /></button>
      </div>

      <div className={`p-3 rounded-lg border ${data.balanceUsd < 0 ? 'border-rose-300 bg-rose-50' : low ? 'border-amber-300 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
        <div className="text-[10px] uppercase tracking-wide text-[#6B7280]">Balance</div>
        <div className="text-2xl font-extrabold text-[#111827]">{money(data.balanceUsd)}</div>
        <div className="text-[11px] text-[#374151]">
          Alert below {money(threshold)}{data.lowBalanceAlertUsd > 0 ? '' : ' (the largest pod\'s worst case)'}. Payouts never wait for the balance: they come out of MutualPool&apos;s Stripe balance.
        </div>
      </div>

      <dl className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-xs">
        {([['Fees in', t.feesUsd], ['Refunded', t.refundsUsd], ['Paid out', t.payoutsUsd], ['Repaid', t.recoveriesUsd], ['Added', t.seededUsd], ['Adjusted', t.adjustmentsUsd]] as Array<[string, number]>).map(([k, v]) => (
          <div key={k} className="p-2 rounded-lg bg-gray-50"><dt className="text-[10px] uppercase text-[#6B7280]">{k}</dt><dd className="font-bold text-[#111827]">{money(v)}</dd></div>
        ))}
      </dl>

      <div className="grid sm:grid-cols-2 gap-3 text-xs">
        <form className="p-3 rounded-lg border border-gray-200 space-y-2" onSubmit={e => { e.preventDefault(); void call('money', '/api/admin/direct-pay/safety-net/money', { kind: Number(amount) < 0 ? 'ADJUSTMENT' : 'SEED', amountUsd: Number(amount), note }, 'Recorded.').then(ok => { if (ok) { setAmount(''); setNote(''); } }); }}>
          <div className="font-bold text-[#111827]">Record money added</div>
          <p className="text-[11px] text-[#6B7280]">This only records it. Payouts are sent from MutualPool&apos;s Stripe balance, so first add the money in Stripe (Balances → Add funds) and keep it there with a minimum balance in Stripe&apos;s payout settings. Suggested start: {money(data.suggestedSeedUsd)}. A negative amount records an adjustment (say why).</p>
          <input type="number" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder={String(data.suggestedSeedUsd)} className="w-full px-2.5 py-1.5 rounded-md border border-gray-300" aria-label="Amount in dollars" />
          <input type="text" value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder="Note (required for adjustments)" className="w-full px-2.5 py-1.5 rounded-md border border-gray-300" aria-label="Note" />
          <button type="submit" disabled={busy === 'money' || !amount} className="w-full px-3 py-1.5 rounded-md bg-violet-700 text-white font-bold disabled:opacity-50 cursor-pointer">Record</button>
        </form>
        <form className="p-3 rounded-lg border border-gray-200 space-y-2" onSubmit={e => { e.preventDefault(); void call('settings', '/api/admin/direct-pay/safety-net/settings', { lowBalanceAlertUsd: Number(alertAt || 0) }, 'Alert level saved.'); }}>
          <div className="font-bold text-[#111827]">Low-balance alert</div>
          <p className="text-[11px] text-[#6B7280]">0 uses the largest pod&apos;s worst case (now {money(data.largestWorstCaseUsd)}).</p>
          <input type="number" step="1" min="0" value={alertAt} onChange={e => setAlertAt(e.target.value)} placeholder={String(data.lowBalanceAlertUsd)} className="w-full px-2.5 py-1.5 rounded-md border border-gray-300" aria-label="Alert level in dollars" />
          <button type="submit" disabled={busy === 'settings'} className="w-full px-3 py-1.5 rounded-md border border-gray-300 font-bold disabled:opacity-50 cursor-pointer">Save</button>
        </form>
      </div>

      {data.payoutsNeedingAttention.length > 0 && (
        <div className="space-y-2 text-xs">
          <p className="font-semibold text-[#111827]">Payouts in progress</p>
          {data.payoutsNeedingAttention.map(p => (
            <div key={p.id} className={`p-3 rounded-lg border ${p.status === 'NEEDS_REVIEW' ? 'border-rose-200' : 'border-gray-200'} flex flex-wrap items-center justify-between gap-2`}>
              <div className="min-w-0">
                <div className="font-semibold text-[#111827]">{money(p.netUsd)} to {p.recipientName} · {p.podName}, week {p.cycleWeek}</div>
                <div className="text-[11px] text-[#6B7280]">{STATUS[p.status] || p.status} · {p.payerName} missed it{p.failureReason ? ` · ${p.failureReason}` : ''}{p.withheldReason ? ` · held: ${p.withheldReason}` : ''}</div>
              </div>
              <div className="flex gap-2 shrink-0">
                {p.status === 'NEEDS_REVIEW' && <button type="button" disabled={busy === p.id} onClick={() => payoutAction(p, 'MARK_PAID')} className="px-2.5 py-1 rounded-md bg-emerald-600 text-white font-bold disabled:opacity-50 cursor-pointer">Found in Stripe</button>}
                {p.status === 'NEEDS_REVIEW' && <button type="button" disabled={busy === p.id} onClick={() => payoutAction(p, 'RETRY')} className="px-2.5 py-1 rounded-md border border-gray-300 font-bold disabled:opacity-50 cursor-pointer">Retry</button>}
                {p.status === 'WITHHELD'
                  ? <button type="button" disabled={busy === p.id} onClick={() => payoutAction(p, 'RELEASE')} className="px-2.5 py-1 rounded-md border border-gray-300 font-bold disabled:opacity-50 cursor-pointer">Release</button>
                  : <button type="button" disabled={busy === p.id} onClick={() => payoutAction(p, 'WITHHOLD')} className="px-2.5 py-1 rounded-md border border-rose-300 text-rose-700 font-bold disabled:opacity-50 cursor-pointer">Withhold</button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {data.chargesNeedingReview.length > 0 && (
        <div className="space-y-2 text-xs">
          <p className="text-[11px] text-rose-700 font-semibold">Stripe didn&apos;t confirm these charges. Check the Stripe dashboard (search the charge id in the metadata), then record what happened.</p>
          {data.chargesNeedingReview.map(c => (
            <div key={c.id} className="p-3 rounded-lg border border-rose-200 flex items-center justify-between gap-2">
              <div>{c.userName} · repayment · {money(c.amountUsd)} · {c.id}</div>
              <div className="flex gap-2 shrink-0">
                <button type="button" disabled={busy === c.id} onClick={() => void call(c.id, `/api/admin/direct-pay/safety-net/charges/${c.id}/resolve`, { outcome: 'FAILED' }, 'Marked as not charged.')} className="px-2.5 py-1 rounded-md border border-rose-300 text-rose-700 font-bold disabled:opacity-50 cursor-pointer">Not charged</button>
                <button type="button" disabled={busy === c.id} onClick={() => void call(c.id, `/api/admin/direct-pay/safety-net/charges/${c.id}/resolve`, { outcome: 'SUCCEEDED' }, 'Marked as charged.')} className="px-2.5 py-1 rounded-md bg-emerald-600 text-white font-bold disabled:opacity-50 cursor-pointer">Charged</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {data.owedUsers.length > 0 && (
        <div className="text-xs space-y-1">
          <p className="font-semibold text-[#111827]">Owed to the safety net</p>
          {data.owedUsers.map(u => (
            <div key={u.userId} className="flex justify-between gap-2 text-[#374151]"><span>{u.displayName}</span><span className="font-mono">{money(u.owedUsd)}</span></div>
          ))}
        </div>
      )}

      {data.recentEntries.length > 0 && (
        <details className="text-xs">
          <summary className="font-semibold text-[#111827] cursor-pointer">Recent movements</summary>
          <ul className="mt-2 space-y-1">
            {data.recentEntries.map(e => (
              <li key={e.id} className="flex justify-between gap-2 text-[#374151]">
                <span className="truncate">{new Date(e.at).toLocaleDateString()} · {KIND[e.kind]}{e.note ? ` · ${e.note}` : ''}</span>
                <span className={`font-mono ${e.amountUsd < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{money(e.amountUsd)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
};
