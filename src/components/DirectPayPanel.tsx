import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Copy, ExternalLink, AlertTriangle, BellRing, Loader2, Send, XCircle, ShieldAlert, LifeBuoy } from 'lucide-react';
import type { Pod, User, PayoutMethodType } from '../types';
import { useToast } from '../context/ToastContext';
import { getSiteUrl } from '../utils/siteUrl';

// Direct Pay pods (src/server/directPay.ts): members pay each week's recipient
// directly. This panel is the week at a glance: what you owe and how to pay
// it, what you need to confirm, and the recipient checklist every member sees.

type Status = 'DUE' | 'SENT' | 'CONFIRMED' | 'DISPUTED' | 'COVERED';
interface Row {
  id: string;
  cycleWeek: number;
  payerUserId: string;
  payerName: string;
  recipientUserId: string;
  recipientName: string;
  amountUsd: number;
  status: Status;
  late: boolean;
  sentAt: string | null;
  confirmedAt: string | null;
  sentMethod: PayoutMethodType | null;
  inReview: boolean;
  coveredBySafetyNet?: boolean;
  catchUp?: boolean;
  canNudge: boolean;
  reference?: string;
  payerNote?: string | null;
}
interface Method { type: PayoutMethodType; label: string; handle: string; rawHandle: string; accountName: string; link: string | null }
interface MyPayment extends Row { dueAt: string; note: string; reference: string; methods: Method[] }
interface View {
  status: string;
  week: null | {
    cycleWeek: number; totalCycles: number; dueAt: string; dueLabel: string; amountUsd: number;
    recipient: { userId: string; displayName: string; avatarUrl: string } | null;
    expectedCount: number; sentCount: number; confirmedCount: number; expectedUsd: number; confirmedUsd: number;
    coveredCount?: number; coveredUsd?: number;
    payments: Row[];
  };
  myPayments: MyPayment[];
  toConfirm: Row[];
  history: Array<{ cycleWeek: number; recipientName: string; expected: number; confirmed: number; covered?: number; late: number }>;
  memberRecords: Record<string, { onTime: number; total: number; late: number }>;
  safetyNet?: SafetyNetView | null;
  vacancies?: VacanciesView;
  hostReward?: { hostUserId: string; hostName: string; ratePct: number; mine?: { earnedUsd: number; paidUsd: number } } | null;
}
interface SafetyNetView {
  model: 'SAFETY_NET' | 'PER_PAYMENT' | null;
  ratePct?: number;
  weeklyFeeUsd?: number;
  totalPerMemberUsd?: number;
  payments?: number;
  feesEnabled?: boolean;
  mine?: { paidUsd: number; dueUsd: number };
  share?: { contributedUsd: number; usedUsd: number; recoveredUsd: number };
  covered?: Array<{ id: string; cycleWeek: number; payerName: string; recipientName: string; grossUsd: number; netUsd: number; status: string }>;
}
// Seats left by members removed before their payout (src/server/podVacancy.ts).
interface VacanciesView {
  seats: Array<{ id: string; status: 'DECIDING' | 'INVITE' | 'PUBLIC' | 'FOLLOWER'; decideBy: string; removedName?: string; decidedByName?: string | null; canDecide?: boolean }>;
  seat: null | { payoutWeek: number; catchUps: Array<{ cycleWeek: number; recipientName: string }>; weeklyUsd: number };
}

const LABEL: Record<PayoutMethodType, string> = { CASHAPP: 'Cash App', VENMO: 'Venmo', PAYPAL: 'PayPal', ZELLE: 'Zelle' };
const money = (n: number) => `$${n.toFixed(2)}`;

const post = async (path: string, body: Record<string, unknown> = {}) => {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Something went wrong. Please try again.');
  return data;
};

const ProgressRing: React.FC<{ done: number; total: number }> = ({ done, total }) => {
  const r = 26;
  const c = 2 * Math.PI * r;
  const pct = total > 0 ? done / total : 0;
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label={`${done} of ${total} payments confirmed`}>
      <circle cx="32" cy="32" r={r} fill="none" stroke="#E5E7EB" strokeWidth="7" />
      <circle cx="32" cy="32" r={r} fill="none" stroke="#059669" strokeWidth="7" strokeLinecap="round"
        strokeDasharray={`${c * pct} ${c}`} transform="rotate(-90 32 32)" />
      <text x="32" y="36" textAnchor="middle" fontSize="13" fontWeight="800" fill="#111827">{done}/{total}</text>
    </svg>
  );
};

const StatusChip: React.FC<{ row: Pick<Row, 'status' | 'late' | 'inReview'> }> = ({ row }) => {
  if (row.status === 'COVERED') return <span className="inline-flex items-center gap-1 text-[11px] font-bold text-violet-700 bg-violet-50 border border-violet-200 px-2 py-0.5 rounded-full"><LifeBuoy className="w-3 h-3" />Covered by safety net</span>;
  if (row.status === 'CONFIRMED') return <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full"><CheckCircle2 className="w-3 h-3" />Received{row.late ? ' (late)' : ''}</span>;
  if (row.status === 'DISPUTED') return <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full"><XCircle className="w-3 h-3" />Not received</span>;
  if (row.status === 'SENT') return <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full"><Send className="w-3 h-3" />Sent{row.inReview ? ', in review' : ', awaiting confirmation'}</span>;
  if (row.late) return <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-300 px-2 py-0.5 rounded-full"><AlertTriangle className="w-3 h-3" />Late</span>;
  return <span className="inline-flex items-center gap-1 text-[11px] font-bold text-gray-600 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded-full"><Clock className="w-3 h-3" />Not yet</span>;
};

export const DirectPayPanel: React.FC<{ pod: Pod; currentUser: User; onLoaded?: (view: View) => void }> = ({ pod, currentUser, onLoaded }) => {
  const toast = useToast();
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // "I paid" form per payment: which app, optional transaction ID.
  const [paidForm, setPaidForm] = useState<Record<string, { method: PayoutMethodType | ''; note: string }>>({});
  const [disputeNote, setDisputeNote] = useState<Record<string, string>>({});
  const [disputeOpen, setDisputeOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/pods/${pod.id}/direct-pay`, { headers: { Accept: 'application/json' } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Could not load payments.');
      setView(data as View);
      onLoaded?.(data as View);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load payments.');
    }
  }, [pod.id, onLoaded]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => { void load(); }, 60_000);
    return () => window.clearInterval(t);
  }, [load]);

  const run = async (key: string, fn: () => Promise<unknown>, success?: string) => {
    setBusy(key);
    try {
      await fn();
      if (success) toast.success(success);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copied`);
    } catch {
      toast.info(text);
    }
  };

  if (error && !view) return <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">{error}</div>;
  if (!view) return <div className="p-4 flex items-center gap-2 text-sm text-[#6B7280]"><Loader2 className="w-4 h-4 animate-spin" />Loading this week…</div>;

  const week = view.week;
  const iAmRecipient = Boolean(week?.recipient && week.recipient.userId === currentUser.id);

  return (
    <div className="space-y-4 text-xs">
      <div className="p-3 rounded-xl bg-slate-900 text-white">
        <div className="font-bold text-amber-300 text-xs">Members pay each other directly</div>
        <p className="text-[11.5px] text-slate-200 mt-1 leading-relaxed">
          MutualPool never holds your money. Each week, everyone pays that week&apos;s recipient with Cash App, Venmo, PayPal or Zelle.
          A payment counts once the recipient confirms it arrived.
          {view.safetyNet?.model === 'SAFETY_NET' && ' If someone misses a payment, MutualPool\'s safety net pays the recipient instead.'}
        </p>
      </div>

      {(view.vacancies?.seats || []).map(v => (
        <SeatCard key={v.id} seat={v} pod={pod} busy={busy}
          onChoose={choice => run(`seat_${v.id}`, () => post(`/api/pods/${pod.id}/direct-pay/vacancies/${v.id}`, { choice }), choice === 'NO_REPLACEMENT' ? 'The pod continues without a replacement.' : choice === 'PUBLIC' ? 'The seat is listed publicly.' : 'Share the invite code with the person you have in mind.')}
          onCopy={copy} />
      ))}

      {view.safetyNet?.model === 'SAFETY_NET' && <SafetyNetCard status={view.status} net={view.safetyNet} />}

      {view.hostReward && (
        <p className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11.5px] text-emerald-900">
          {view.hostReward.mine
            ? <>You host this pod: you earn {view.hostReward.ratePct}% of each payment the other members receive, out of MutualPool&apos;s platform fee. So far: {money(view.hostReward.mine.earnedUsd)} earned, {money(view.hostReward.mine.paidUsd)} paid. See &quot;How you pay and get paid&quot;.</>
            : <>{view.hostReward.hostName} hosts this pod and earns {view.hostReward.ratePct}% of each payout, paid by MutualPool out of its platform fee. It costs members nothing extra.</>}
        </p>
      )}

      {view.status === 'FORMING' && <p className="text-sm text-[#374151]">Payments start when the pod is full and everyone has added how they get paid.</p>}
      {view.status === 'COMPLETED' && <p className="text-sm font-semibold text-emerald-700">This pod is complete: every member has had their payout week. 🎉</p>}

      {/* What I owe */}
      {view.myPayments.map(p => {
        const form = paidForm[p.id] || { method: '', note: '' };
        const open = p.status === 'DUE' || p.status === 'DISPUTED';
        return (
          <div key={p.id} className={`p-4 rounded-xl border-2 ${p.late ? 'border-amber-400 bg-amber-50/50' : 'border-[#005FB8]/30 bg-blue-50/30'} space-y-3`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">Week {p.cycleWeek} · {p.catchUp ? 'catch-up payment (you took an open seat)' : 'your payment'}</div>
                <div className="text-base font-extrabold text-[#111827]">Pay {p.recipientName} {money(p.amountUsd)}</div>
                <div className="text-[11px] text-[#6B7280]">{p.late ? 'Past due: please pay now.' : `Due by ${week && week.cycleWeek === p.cycleWeek ? week.dueLabel : new Date(p.dueAt).toLocaleString()}`}</div>
              </div>
              <StatusChip row={p} />
            </div>

            {p.status === 'SENT' && (
              <p className="text-[11.5px] text-[#374151]">You marked this paid{p.sentMethod ? ` with ${LABEL[p.sentMethod]}` : ''}. Waiting for {p.recipientName} to confirm it arrived.{p.inReview ? ' MutualPool is reviewing it.' : ''}</p>
            )}
            {p.status === 'DISPUTED' && (
              <p className="text-[11.5px] font-semibold text-rose-800">{p.recipientName} says it hasn&apos;t arrived. Check your app: if it went through, mark it sent again with the transaction ID. If not, send it now.</p>
            )}

            {open && (
              <>
                <div className="grid gap-2">
                  {p.methods.length === 0 && <p className="text-[11.5px] text-amber-800">{p.recipientName} hasn&apos;t added a way to get paid yet. Message them in the pod chat.</p>}
                  {p.methods.map(m => m.link ? (
                    <a key={m.type} href={m.link} target="_blank" rel="noopener noreferrer"
                      onClick={() => { void post(`/api/direct-pay/payments/${p.id}/opened`, { method: m.type }).catch(() => {}); setPaidForm(s => ({ ...s, [p.id]: { ...form, method: m.type } })); }}
                      className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-white border border-gray-300 hover:border-[#005FB8] hover:bg-blue-50 transition-colors">
                      <span><span className="font-bold text-[#111827]">Pay with {m.label}</span> <span className="font-mono text-[#374151]">{m.handle}</span><span className="block text-[10.5px] text-[#6B7280]">Shows as {m.accountName}</span></span>
                      <ExternalLink className="w-4 h-4 text-[#005FB8] shrink-0" />
                    </a>
                  ) : (
                    <div key={m.type} className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-white border border-gray-300">
                      <span><span className="font-bold text-[#111827]">{m.label}</span> <span className="font-mono text-[#374151]">{m.handle}</span><span className="block text-[10.5px] text-[#6B7280]">Shows as {m.accountName} · open your bank app to send</span></span>
                      <button type="button" onClick={() => { void copy(m.rawHandle, `${m.label} contact`); setPaidForm(s => ({ ...s, [p.id]: { ...form, method: m.type } })); }}
                        className="p-2 rounded-md hover:bg-gray-100 text-[#005FB8] cursor-pointer" aria-label={`Copy ${m.label} contact`}><Copy className="w-4 h-4" /></button>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/70 border border-dashed border-gray-300">
                  <span className="text-[11px] text-[#374151]">Payment note: <span className="font-mono font-bold">{p.note}</span></span>
                  <button type="button" onClick={() => copy(p.note, 'Note')} className="p-1.5 rounded-md hover:bg-gray-100 text-[#005FB8] cursor-pointer" aria-label="Copy payment note"><Copy className="w-3.5 h-3.5" /></button>
                </div>
                <p className="text-[10.5px] text-[#6B7280]">Tip: on Venmo, set the payment to private.</p>

                <div className="p-3 rounded-lg bg-white border border-gray-200 space-y-2">
                  <div className="font-bold text-[#111827]">Already sent it?</div>
                  <div className="flex flex-wrap gap-2">
                    {(p.methods.length ? p.methods.map(m => m.type) : (Object.keys(LABEL) as PayoutMethodType[])).map(t => (
                      <button key={t} type="button" onClick={() => setPaidForm(s => ({ ...s, [p.id]: { ...form, method: t } }))}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${form.method === t ? 'bg-[#005FB8] text-white border-[#005FB8]' : 'bg-white text-[#111827] border-gray-300'}`}>{LABEL[t]}</button>
                    ))}
                  </div>
                  <input type="text" value={form.note} maxLength={120} placeholder="Transaction ID (optional)"
                    onChange={e => setPaidForm(s => ({ ...s, [p.id]: { ...form, note: e.target.value } }))}
                    className="w-full px-2.5 py-1.5 rounded-md border border-gray-300 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#005FB8]" />
                  <button type="button" disabled={!form.method || busy === p.id}
                    onClick={() => run(p.id, () => post(`/api/direct-pay/payments/${p.id}/sent`, { method: form.method, note: form.note }), `Marked as sent. ${p.recipientName} will be asked to confirm.`)}
                    className="w-full px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5">
                    {busy === p.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />} I paid {p.recipientName}
                  </button>
                  <p className="text-[10.5px] text-[#6B7280]">This asks {p.recipientName} to check. It counts once they confirm it arrived.</p>
                </div>
              </>
            )}
          </div>
        );
      })}

      {/* What I need to confirm */}
      {view.toConfirm.length > 0 && (
        <div className="p-4 rounded-xl border-2 border-emerald-300 bg-emerald-50/40 space-y-2">
          <div className="font-extrabold text-sm text-[#111827]">Confirm what arrived</div>
          <p className="text-[11px] text-[#374151]">Check your Cash App, Venmo, PayPal or bank app before you confirm. Only you can confirm a payment to you.</p>
          {view.toConfirm.map(r => (
            <div key={r.id} className="p-3 rounded-lg bg-white border border-gray-200 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-[#111827]">{r.payerName} · {money(r.amountUsd)} · week {r.cycleWeek}</div>
                  <div className="text-[11px] text-[#6B7280]">
                    {r.sentMethod ? `Says they paid with ${LABEL[r.sentMethod]}` : 'Says they paid'}{r.reference ? ` · note ${r.reference}` : ''}{r.payerNote ? ` · ref ${r.payerNote}` : ''}
                  </div>
                </div>
                <StatusChip row={r} />
              </div>
              {disputeOpen === r.id ? (
                <div className="space-y-2">
                  <input type="text" maxLength={300} value={disputeNote[r.id] || ''} placeholder="What did you see? (optional)"
                    onChange={e => setDisputeNote(s => ({ ...s, [r.id]: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-md border border-gray-300 text-xs focus:outline-none focus:ring-2 focus:ring-rose-400" />
                  <div className="flex gap-2 justify-end">
                    <button type="button" onClick={() => setDisputeOpen(null)} className="px-3 py-1.5 rounded-md text-[11px] font-semibold hover:bg-gray-100 cursor-pointer">Cancel</button>
                    <button type="button" disabled={busy === r.id}
                      onClick={() => run(r.id, () => post(`/api/direct-pay/payments/${r.id}/not-received`, { note: disputeNote[r.id] || '' }), `${r.payerName} has been told, and MutualPool will review it.`).then(() => setDisputeOpen(null))}
                      className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold disabled:opacity-50 cursor-pointer">Report not received</button>
                  </div>
                </div>
              ) : r.status === 'SENT' ? (
                <div className="flex gap-2">
                  <button type="button" disabled={busy === r.id}
                    onClick={() => run(r.id, () => post(`/api/direct-pay/payments/${r.id}/received`), `Confirmed ${r.payerName}'s payment.`)}
                    className="flex-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> Received
                  </button>
                  <button type="button" onClick={() => setDisputeOpen(r.id)} className="px-3 py-2 rounded-lg border border-rose-300 text-rose-700 font-bold hover:bg-rose-50 cursor-pointer">Not received</button>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-[11px] text-rose-800">
                  <ShieldAlert className="w-4 h-4" /> You reported this as not received. MutualPool is reviewing it.
                  <button type="button" disabled={busy === r.id} onClick={() => run(r.id, () => post(`/api/direct-pay/payments/${r.id}/received`), `Confirmed ${r.payerName}'s payment.`)}
                    className="ml-auto px-2.5 py-1 rounded-md bg-emerald-600 text-white font-bold cursor-pointer">It arrived</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* The recipient checklist: every member sees the week */}
      {week && (
        <div className="p-4 rounded-xl border border-gray-200 bg-white space-y-3">
          <div className="flex items-center gap-4">
            <ProgressRing done={week.confirmedCount} total={week.expectedCount} />
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">Week {week.cycleWeek} of {week.totalCycles}</div>
              <div className="text-base font-extrabold text-[#111827]">{iAmRecipient ? 'Your payout week' : `${week.recipient?.displayName || 'Recipient'}'s payout week`}</div>
              <div className="text-[11.5px] text-[#374151]">{money(week.confirmedUsd)} of {money(week.expectedUsd)} confirmed{week.coveredCount ? ` · ${money(week.coveredUsd || 0)} covered by the safety net` : ''} · due {week.dueLabel}</div>
            </div>
          </div>
          {week.confirmedCount + (week.coveredCount || 0) === week.expectedCount && week.expectedCount > 0 && (
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-center">Every payment is in 🎉</div>
          )}
          <ul className="divide-y divide-gray-100">
            {week.payments.map(r => {
              const rec = view.memberRecords[r.payerUserId];
              return (
                <li key={r.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#111827] truncate">{r.payerName}{r.payerUserId === currentUser.id ? ' (you)' : ''}</div>
                    {rec && rec.total > 0 && <div className="text-[10.5px] text-[#6B7280]">Paid on time {rec.onTime} of {rec.total}</div>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusChip row={r} />
                    {r.canNudge && (
                      <button type="button" disabled={busy === `n_${r.id}`} title={`Send ${r.payerName} a friendly reminder`}
                        onClick={() => run(`n_${r.id}`, () => post(`/api/direct-pay/payments/${r.id}/nudge`), `Reminder sent to ${r.payerName}.`)}
                        className="p-1.5 rounded-md text-[#005FB8] hover:bg-blue-50 disabled:opacity-50 cursor-pointer" aria-label={`Remind ${r.payerName}`}>
                        <BellRing className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* The record so far */}
      {view.history.length > 1 && (
        <div className="p-4 rounded-xl border border-gray-200 bg-white">
          <div className="font-extrabold text-sm text-[#111827] mb-2">Pod record</div>
          <ul className="space-y-1">
            {view.history.map(h => (
              <li key={h.cycleWeek} className="flex items-center justify-between">
                <span>Week {h.cycleWeek} · {h.recipientName}</span>
                <span className={`font-mono font-bold ${h.confirmed + (h.covered || 0) === h.expected ? 'text-emerald-700' : 'text-[#374151]'}`}>{h.confirmed}/{h.expected} confirmed{h.covered ? ` · ${h.covered} covered` : ''}{h.late ? ` · ${h.late} late` : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

// A seat left by a member removed before their payout. The creator (or any
// member, if the creator left) chooses: invite someone, list it publicly, or
// continue smaller. Undecided after 48 hours: listed publicly.
const SeatCard: React.FC<{
  seat: VacanciesView['seats'][number];
  pod: Pod;
  busy: string | null;
  onChoose: (choice: 'INVITE' | 'PUBLIC' | 'NO_REPLACEMENT') => void;
  onCopy: (text: string, what: string) => void;
}> = ({ seat, pod, busy, onChoose, onCopy }) => {
  const by = new Date(seat.decideBy).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const who = seat.removedName ? `${seat.removedName}'s seat` : 'A seat';
  const btn = 'px-3 py-1.5 rounded-md font-bold disabled:opacity-50 cursor-pointer';
  const pending = busy === `seat_${seat.id}`;
  const link = pod.inviteCode ? `${getSiteUrl()}/?podId=${encodeURIComponent(pod.id)}&inviteCode=${encodeURIComponent(pod.inviteCode)}` : '';
  return (
    <div className="p-4 rounded-xl border-2 border-amber-300 bg-amber-50/50 space-y-2">
      <div className="font-extrabold text-sm text-[#111827]">{who} is open</div>
      <p className="text-[11.5px] text-[#374151] leading-relaxed">
        {seat.status === 'DECIDING' && <>A new member can take it: they're paid near the end, just before the creator (who stays last), and first pay anyone who was short a payment. {seat.canDecide ? 'You decide' : `${pod.creatorName || 'The creator'} decides`} by {by}; if nobody does, it&apos;s listed publicly.</>}
        {seat.status === 'INVITE' && <>{seat.decidedByName || 'The creator'} is finding a replacement. Know someone? Share the invite code. They&apos;re paid near the end, just before the creator.</>}
        {seat.status === 'FOLLOWER' && <>It goes to the next follower who joins through {pod.creatorName || 'the creator'}&apos;s link. They first pay anyone who was short a payment, and are paid near the end. If nobody takes it in time, the pod continues with {pod.members.length} members.</>}
        {seat.status === 'PUBLIC' && <>Listed publicly: any verified MutualPool member can take it. They&apos;re paid near the end, just before the creator.</>}
      </p>
      {seat.status === 'INVITE' && pod.inviteCode && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-bold text-[#111827] bg-white border border-gray-200 px-2 py-1 rounded">{pod.inviteCode}</span>
          <button type="button" onClick={() => onCopy(link || pod.inviteCode, 'Invite link')} className={`${btn} border border-gray-300 bg-white flex items-center gap-1`}><Copy className="w-3.5 h-3.5" />Copy invite link</button>
        </div>
      )}
      {seat.canDecide && (
        <div className="flex flex-wrap gap-2">
          {seat.status !== 'INVITE' && <button type="button" disabled={pending} onClick={() => onChoose('INVITE')} className={`${btn} bg-[#005FB8] text-white`}>Find a replacement</button>}
          {seat.status !== 'PUBLIC' && <button type="button" disabled={pending} onClick={() => onChoose('PUBLIC')} className={`${btn} bg-amber-600 text-white`}>List publicly</button>}
          <button type="button" disabled={pending} onClick={() => { if (window.confirm(`Continue with ${pod.members.length} members? The seat can't be filled after this.`)) onChoose('NO_REPLACEMENT'); }} className={`${btn} border border-gray-300 bg-white text-[#374151]`}>Continue with {pod.members.length} members</button>
        </div>
      )}
    </div>
  );
};

// The safety net on the pod page (SAFETY_NET_SPEC.md): the weekly fee, what
// the member has paid, the pod's share and any covered payments.
const SafetyNetCard: React.FC<{ status: string; net: SafetyNetView }> = ({ status, net }) => {
  const forming = status === 'FORMING';
  const covered = net.covered || [];
  const mine = net.mine;
  return (
    <div className="p-4 rounded-xl border border-violet-200 bg-violet-50/40 space-y-2">
      <div className="flex items-center gap-2 font-extrabold text-sm text-[#111827]"><LifeBuoy className="w-4 h-4 text-violet-700" />Safety net</div>
      <p className="text-[11.5px] text-[#374151] leading-relaxed">
        Each member pays a {net.ratePct ?? 5}% safety-net fee on each payment they make: <strong>{money(net.weeklyFeeUsd || 0)}</strong>, billed the Friday after the payment with MutualPool&apos;s other fees.
        That&apos;s {money(net.totalPerMemberUsd || 0)} in all over your {net.payments} payments, whichever week you&apos;re paid.
        {forming ? ' Nothing is charged until the pod starts.' : ''} If anyone misses a payment, MutualPool pays the recipient from the safety net.
      </p>
      {!forming && mine && (mine.paidUsd > 0 || mine.dueUsd > 0) && (
        <p className="text-[11px] text-[#6B7280]">You&apos;ve paid {money(mine.paidUsd)} in safety-net fees for this pod{mine.dueUsd > 0 ? `; ${money(mine.dueUsd)} is on your next fee bill` : ''}.</p>
      )}
      {!forming && (
        <>
          <p className="text-[11.5px] text-[#374151]">
            This pod&apos;s members put {money(net.share?.contributedUsd || 0)} into MutualPool&apos;s safety net{net.share?.usedUsd ? `, and it has paid out ${money(net.share.usedUsd)} for missed payments` : ''}.
            If anyone misses a payment, the recipient is paid from the safety net.
          </p>
          {covered.length > 0 && (
            <ul className="divide-y divide-violet-100">
              {covered.map(c => (
                <li key={c.id} className="py-1.5 flex items-center justify-between gap-2">
                  <span>Week {c.cycleWeek}: {c.payerName}&apos;s payment to {c.recipientName}</span>
                  <span className="font-mono font-bold text-violet-800">{money(c.netUsd)} {c.status === 'PAID' ? 'paid' : c.status === 'AWAITING_ACCOUNT' ? 'waiting for payout setup' : c.status === 'WITHHELD' ? 'on hold' : 'processing'}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
};
