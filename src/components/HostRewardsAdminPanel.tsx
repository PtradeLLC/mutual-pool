import React, { useCallback, useEffect, useState } from 'react';
import { Award, RefreshCw } from 'lucide-react';
import { useToast } from '../context/ToastContext';

// Admin Ops: Host Rewards for Direct Pay pods (src/server/hostRewards.ts,
// SAFETY_NET_SPEC.md section 13). What hosts earned and were paid, and
// payments that need a hand.

interface View {
  ratePct: number;
  totals: { earnedUsd: number; payingUsd: number; paidUsd: number; voidUsd: number };
  payoutsNeedingAttention: Array<{ id: string; hostName: string; amountUsd: number; status: string; failureReason: string | null; transferKey: string; attempts: number; createdAt: string }>;
  recentPayouts: Array<{ id: string; hostName: string; amountUsd: number; status: string; paidAt: string | null; createdAt: string }>;
  recentVoids: Array<{ id: string; hostName: string; podName: string; amountUsd: number; voidReason: string | null }>;
}

const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;
const STATUS: Record<string, string> = { AWAITING_ACCOUNT: 'Waiting for payout account', PROCESSING: 'Sending', NEEDS_REVIEW: 'Needs review', PAID: 'Paid' };

export const HostRewardsAdminPanel: React.FC = () => {
  const toast = useToast();
  const [data, setData] = useState<View | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [transferIds, setTransferIds] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/direct-pay/host-rewards', { headers: { Accept: 'application/json' } }).catch(() => null);
    if (res?.ok) setData(await res.json());
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act = async (id: string, action: 'RETRY' | 'MARK_PAID') => {
    setBusy(id);
    try {
      const res = await fetch(`/api/admin/direct-pay/host-rewards/payouts/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, transferId: transferIds[id] }) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.message || 'Something went wrong.');
      setData(out.hostRewards);
      toast.success(action === 'RETRY' ? 'It will be sent again shortly.' : 'Marked as paid.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  if (!data) return null;
  const t = data.totals;
  return (
    <section className="p-4 rounded-xl border border-gray-200 bg-white space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-sm text-[#111827] flex items-center gap-2"><Award className="w-4 h-4 text-emerald-700" />Host Rewards ({data.ratePct}% to pod creators)</h3>
        <button type="button" onClick={() => void load()} className="p-1.5 rounded-md border border-gray-200 cursor-pointer" aria-label="Refresh"><RefreshCw className="w-3.5 h-3.5" /></button>
      </div>
      <dl className="grid grid-cols-4 gap-2 text-center text-xs">
        {([['Earned, not sent', t.earnedUsd], ['Being sent', t.payingUsd], ['Paid', t.paidUsd], ['Not owed', t.voidUsd]] as Array<[string, number]>).map(([k, v]) => (
          <div key={k} className="p-2 rounded-lg bg-gray-50"><dt className="text-[10px] uppercase text-[#6B7280]">{k}</dt><dd className="font-bold text-[#111827]">{money(v)}</dd></div>
        ))}
      </dl>
      {data.payoutsNeedingAttention.length > 0 && (
        <div className="space-y-2 text-xs">
          {data.payoutsNeedingAttention.map(p => (
            <div key={p.id} className="p-3 rounded-lg border border-gray-200 space-y-1.5">
              <div className="flex justify-between gap-2"><span>{p.hostName} · {money(p.amountUsd)}</span><span className="font-semibold">{STATUS[p.status] || p.status}</span></div>
              {p.failureReason && <div className="text-[11px] text-rose-700">{p.failureReason}</div>}
              {p.status === 'NEEDS_REVIEW' && (
                <div className="flex flex-wrap gap-2 items-center">
                  <span className="text-[11px] text-[#6B7280]">Stripe key: {p.transferKey}</span>
                  <button type="button" disabled={busy === p.id} onClick={() => void act(p.id, 'RETRY')} className="px-2.5 py-1 rounded-md border border-gray-300 font-bold disabled:opacity-50 cursor-pointer">Retry</button>
                  <input value={transferIds[p.id] || ''} onChange={e => setTransferIds(s => ({ ...s, [p.id]: e.target.value }))} placeholder="tr_…" className="px-2 py-1 rounded-md border border-gray-300 w-32" aria-label="Stripe transfer id" />
                  <button type="button" disabled={busy === p.id || !transferIds[p.id]} onClick={() => void act(p.id, 'MARK_PAID')} className="px-2.5 py-1 rounded-md bg-emerald-600 text-white font-bold disabled:opacity-50 cursor-pointer">Mark paid</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {data.recentPayouts.length > 0 && (
        <ul className="text-[11px] text-[#374151] divide-y divide-gray-100">
          {data.recentPayouts.map(p => <li key={p.id} className="py-1 flex justify-between"><span>{p.hostName}</span><span>{money(p.amountUsd)} · {STATUS[p.status] || p.status}</span></li>)}
        </ul>
      )}
      {data.recentVoids.length > 0 && (
        <details className="text-[11px] text-[#6B7280]"><summary className="cursor-pointer">Rewards not owed ({data.recentVoids.length})</summary>
          <ul>{data.recentVoids.map(r => <li key={r.id}>{r.hostName}, {r.podName}: {money(r.amountUsd)} ({r.voidReason})</li>)}</ul>
        </details>
      )}
    </section>
  );
};
