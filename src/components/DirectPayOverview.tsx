import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Send, CheckCircle2, Clock, Gift, Award, ChevronRight, AlertTriangle } from 'lucide-react';

// Direct Pay dashboard (replaces the debit-schedule banner and the automated
// payments list): members pay each other, so this shows what the member has to
// send or confirm this week, and when their own payout week is. Data:
// GET /api/direct-pay/me (src/server/directPay.ts memberOverview).

interface Item {
  id: string;
  podId: string;
  podName: string;
  cycleWeek: number;
  amountUsd: number;
  status: 'DUE' | 'SENT' | 'CONFIRMED' | 'DISPUTED';
  late: boolean;
  dueAt: string;
  dueLabel: string;
  payerName: string;
  recipientName: string;
  inReview: boolean;
}
interface PayoutWeek {
  podId: string;
  podName: string;
  myWeek: number;
  currentWeek: number;
  totalCycles: number;
  weeksAway: number;
  received: boolean;
  expectedUsd: number;
  dueAt: string;
  dueLabel: string;
}
interface Overview {
  timezone: string;
  nextDueAt: string | null;
  nextDueLabel: string | null;
  activePods: number;
  toPay: Item[];
  waiting: Item[];
  toConfirm: Item[];
  payoutWeeks: PayoutWeek[];
  record: { onTime: number; total: number; late: number };
  completedPods: number;
}

const money = (n: number) => `$${n.toFixed(2).replace(/\.00$/, '')}`;

export const DirectPayOverview: React.FC<{ onOpenPod: (podId: string) => void; refreshKey?: unknown }> = ({ onOpenPod, refreshKey }) => {
  const [data, setData] = useState<Overview | null>(null);

  const load = useCallback(() => {
    fetch('/api/direct-pay/me', { headers: { Accept: 'application/json' } })
      .then(r => (r.ok ? r.json() : null))
      .then(d => d && setData(d))
      .catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);
  useEffect(() => {
    const id = window.setInterval(load, 60_000);
    return () => window.clearInterval(id);
  }, [load]);

  if (!data) return null;

  const row = (it: Item, kind: 'pay' | 'wait' | 'confirm') => (
    <li key={it.id}>
      <button type="button" onClick={() => onOpenPod(it.podId)}
        className="w-full text-left flex items-center justify-between gap-3 p-3 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] cursor-pointer">
        <div className="min-w-0">
          <div className="text-sm font-bold text-[#111827] truncate">
            {kind === 'confirm' ? `${it.payerName} says they sent you ${money(it.amountUsd)}` : `Pay ${it.recipientName} ${money(it.amountUsd)}`}
          </div>
          <div className="text-xs text-[#6B7280] truncate">
            {it.podName} · week {it.cycleWeek}
            {kind === 'pay' && (it.late ? ' · late, pay as soon as you can' : ` · due ${it.dueLabel}`)}
            {kind === 'pay' && it.status === 'DISPUTED' && ' · not received, check your app'}
            {kind === 'wait' && (it.inReview ? ' · being reviewed by MutualPool' : ' · waiting for them to confirm')}
            {kind === 'confirm' && ' · check your app, then tap Received'}
          </div>
        </div>
        <span className={`shrink-0 text-xs font-bold px-2.5 py-1 rounded-full flex items-center gap-1 ${
          kind === 'pay' ? (it.late ? 'bg-rose-100 text-rose-700' : 'bg-[#005FB8] text-white') : kind === 'confirm' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-[#374151]'}`}>
          {kind === 'pay' ? 'Pay' : kind === 'confirm' ? 'Confirm' : 'Sent'} <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </button>
    </li>
  );

  const nothing = data.toPay.length + data.waiting.length + data.toConfirm.length === 0;
  const nextPayout = data.payoutWeeks.find(w => !w.received && w.weeksAway >= 0);

  return (
    <section aria-labelledby="direct-pay-overview-title" className="bg-white rounded-2xl border border-[#DDE1E6] shadow-xs overflow-hidden">
      <div className="px-5 py-4 bg-gradient-to-r from-[#4B5563] via-[#1F2937] to-black text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CalendarClock className="w-6 h-6 shrink-0" />
          <div>
            <h2 id="direct-pay-overview-title" className="text-base font-extrabold text-white">Your pod week</h2>
            <p className="text-xs text-gray-200">Payments open Friday and are due by the end of Thursday (Eastern). Members pay each other directly.</p>
          </div>
        </div>
        {data.nextDueLabel && (
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider text-gray-300 font-bold">Next deadline</div>
            <div className="text-sm font-extrabold">{data.nextDueLabel}</div>
          </div>
        )}
      </div>

      <div className="p-5 space-y-5">
        {data.activePods === 0 ? (
          <p className="text-sm text-[#4B5563]">You aren't in a running pod yet. Create a Trusted Circle and invite people you know; once everyone has joined and added how they get paid, the first week opens.</p>
        ) : nothing ? (
          <p className="text-sm text-[#065F46] flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> You're all caught up for this week.</p>
        ) : null}

        {data.toPay.length > 0 && (
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#6B7280] mb-2 flex items-center gap-1.5"><Send className="w-3.5 h-3.5" /> To pay</h3>
            <ul className="space-y-2">{data.toPay.map(it => row(it, 'pay'))}</ul>
          </div>
        )}
        {data.toConfirm.length > 0 && (
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#6B7280] mb-2 flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" /> To confirm</h3>
            <ul className="space-y-2">{data.toConfirm.map(it => row(it, 'confirm'))}</ul>
          </div>
        )}
        {data.waiting.length > 0 && (
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#6B7280] mb-2 flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> Sent, waiting for confirmation</h3>
            <ul className="space-y-2">{data.waiting.map(it => row(it, 'wait'))}</ul>
          </div>
        )}

        {(nextPayout || data.record.total > 0) && (
          <div className="grid sm:grid-cols-2 gap-3">
            {nextPayout && (
              <button type="button" onClick={() => onOpenPod(nextPayout.podId)}
                className="text-left p-4 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100/60 cursor-pointer">
                <div className="text-[10px] uppercase tracking-wider font-bold text-emerald-700 flex items-center gap-1"><Gift className="w-3.5 h-3.5" /> Your payout week</div>
                <div className="text-sm font-extrabold text-[#064E3B] mt-1">
                  {nextPayout.weeksAway === 0 ? 'This week!' : `Week ${nextPayout.myWeek} of ${nextPayout.totalCycles}, in ${nextPayout.weeksAway} week${nextPayout.weeksAway === 1 ? '' : 's'}`}
                </div>
                <div className="text-xs text-emerald-800">{nextPayout.podName} · about {money(nextPayout.expectedUsd)} from your pod, by {nextPayout.dueLabel}</div>
              </button>
            )}
            {data.record.total > 0 && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                <div className="text-[10px] uppercase tracking-wider font-bold text-amber-700 flex items-center gap-1"><Award className="w-3.5 h-3.5" /> Your record</div>
                <div className="text-sm font-extrabold text-[#78350F] mt-1">Paid on time {data.record.onTime} of {data.record.total}</div>
                <div className="text-xs text-amber-800">
                  {data.completedPods > 0 ? `${data.completedPods} pod${data.completedPods === 1 ? '' : 's'} completed` : 'Complete a pod to grow your limits'}
                  {data.record.late > 0 && <span className="inline-flex items-center gap-1 ml-1"><AlertTriangle className="w-3 h-3" /> {data.record.late} late</span>}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
