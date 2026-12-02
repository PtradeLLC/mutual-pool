import React, { useEffect, useState } from 'react';
import { Banknote, RefreshCw, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';

interface CampaignFunding {
  id: string;
  title: string;
  brandName: string;
  status: string;
  dailyPayout: number;
  payoutBudgetUsd: number | null;
  payoutsUsedUsd: number;
  payoutsOwedUsd: number;
  payoutBudgetLeftUsd: number | null;
}

interface PayoutRow {
  shiftId: string;
  campaignTitle: string;
  brandName: string;
  courierName: string;
  completedAt: string | null;
  amountUsd: number;
  status: 'PROCESSING' | 'NEEDS_REVIEW' | 'PAID' | 'WITHHELD';
  inFlight: boolean;
  transferId?: string;
  paidAt: string | null;
  attempts: number;
  nextAttemptAt: string | null;
  error?: string;
  errorCode?: string;
  idempotencyKey: string | null;
  resolutionNote?: string;
}

const usd = (n: number | null | undefined) => (typeof n === 'number' ? `$${n.toFixed(2)}` : '—');

const WAITING_LABEL: Record<string, string> = {
  PAYOUT_ACCOUNT_REQUIRED: 'Courier has no Stripe payout account yet',
  AWAITING_CAMPAIGN_FUNDING: 'Campaign budget used up: record more funding',
  UNCLEAR: 'Unclear Stripe response: retrying with the same key',
  balance_insufficient: 'Not enough money in the Stripe balance',
};

/**
 * Admin Ops: brand-campaign shift pay. Couriers are paid by Stripe transfer
 * (src/server/shiftPayouts.ts) up to the funding recorded for each campaign.
 */
export const ShiftPayoutsPanel: React.FC = () => {
  const [campaigns, setCampaigns] = useState<CampaignFunding[]>([]);
  const [open, setOpen] = useState<PayoutRow[]>([]);
  const [recent, setRecent] = useState<PayoutRow[]>([]);
  const [stripeMode, setStripeMode] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [budgetDrafts, setBudgetDrafts] = useState<Record<string, string>>({});
  const [transferDrafts, setTransferDrafts] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/shift-payouts');
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setCampaigns(data.campaigns || []);
        setOpen(data.open || []);
        setRecent(data.recent || []);
        setStripeMode(data.stripeMode || '');
      }
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const post = async (url: string, body: unknown, success: string) => {
    setMessage(null);
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok ? { ok: true, text: success } : { ok: false, text: data.message || data.error || `Request failed (HTTP ${res.status}).` });
    await load();
  };

  const saveBudget = (c: CampaignFunding) => {
    const value = (budgetDrafts[c.id] ?? '').trim();
    if (!value) return;
    void post(`/api/admin/campaigns/${c.id}/payout-budget`, { payoutBudgetUsd: Number(value) }, `Funding for "${c.title}" set to $${Number(value).toFixed(2)}.`);
  };

  const resolve = (row: PayoutRow, resolution: 'PAID_IN_STRIPE' | 'NOT_PAID_RETRY' | 'CANCEL') => {
    if (resolution === 'NOT_PAID_RETRY' && (row.status === 'NEEDS_REVIEW' || row.inFlight)
      && !window.confirm(`Only continue if Stripe shows NO transfer for ${row.idempotencyKey || 'this shift'}. Send ${usd(row.amountUsd)} to ${row.courierName} again?`)) return;
    let note = '';
    if (resolution === 'CANCEL') {
      note = window.prompt(`Why is ${row.courierName}'s ${usd(row.amountUsd)} shift pay cancelled? They will see this reason.`) || '';
      if (!note.trim()) return;
    }
    void post(`/api/admin/shift-payouts/${row.shiftId}/resolve`, { resolution, transferId: transferDrafts[row.shiftId], note }, 'Payout updated.');
  };

  return (
    <div className="bg-white border border-[#DDE1E6] rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-extrabold text-sm flex items-center gap-2">
          <Banknote className="w-4 h-4 text-[#005FB8]" /> Shift pay
          {stripeMode && <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${stripeMode === 'live' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600'}`}>Stripe {stripeMode}</span>}
        </h3>
        <button type="button" onClick={load} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 text-[11px] font-semibold">
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>
      <p className="text-[11px] text-slate-600">
        Verified shifts are paid automatically by Stripe transfer from MutualPool's Stripe balance, up to the funding recorded for each campaign. Record funding once the advertiser has paid, and keep enough in the Stripe balance to cover it.
      </p>

      {message && (
        <div className={`p-2.5 rounded-lg text-xs ${message.ok ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' : 'bg-red-50 border border-red-200 text-red-800'}`}>{message.text}</div>
      )}

      <div>
        <h4 className="font-bold text-xs mb-2">Campaign funding</h4>
        {campaigns.length === 0 ? (
          <p className="text-xs text-slate-500">No campaigns yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-[10px] uppercase text-slate-500">
                <tr><th className="py-1 pr-3">Campaign</th><th className="pr-3">Per shift</th><th className="pr-3">Funded</th><th className="pr-3">Paid</th><th className="pr-3">Owed</th><th className="pr-3">Left</th><th>Record funding</th></tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {campaigns.map(c => (
                  <tr key={c.id}>
                    <td className="py-2 pr-3"><span className="font-semibold">{c.title}</span> <span className="text-slate-500">({c.brandName}, {c.status})</span></td>
                    <td className="pr-3 font-mono">{usd(c.dailyPayout)}</td>
                    <td className="pr-3 font-mono">{c.payoutBudgetUsd === null ? <span className="text-amber-700">not set</span> : usd(c.payoutBudgetUsd)}</td>
                    <td className="pr-3 font-mono">{usd(c.payoutsUsedUsd)}</td>
                    <td className="pr-3 font-mono">{usd(c.payoutsOwedUsd)}</td>
                    <td className="pr-3 font-mono">{usd(c.payoutBudgetLeftUsd)}</td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          placeholder={c.payoutBudgetUsd === null ? 'Total $' : String(c.payoutBudgetUsd)}
                          value={budgetDrafts[c.id] ?? ''}
                          onChange={e => setBudgetDrafts(d => ({ ...d, [c.id]: e.target.value }))}
                          className="w-24 px-2 py-1 border border-[#DDE1E6] rounded-md font-mono"
                          aria-label={`Total funded shift pay for ${c.title}`}
                        />
                        <button type="button" onClick={() => saveBudget(c)} className="px-2 py-1 rounded-md bg-[#005FB8] text-white font-bold text-[11px]">Save</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <h4 className="font-bold text-xs mb-2">Waiting or needs review ({open.length})</h4>
        {open.length === 0 ? (
          <p className="text-xs text-slate-500">Nothing waiting. Verified shifts are paid as soon as they finish.</p>
        ) : (
          <ul className="divide-y divide-[#E2E8F0]">
            {open.map(row => (
              <li key={row.shiftId} className="py-3 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold">{row.courierName} · {usd(row.amountUsd)} · {row.campaignTitle}</div>
                  {row.status === 'NEEDS_REVIEW'
                    ? <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-50 text-red-700 text-[10px] font-bold"><AlertTriangle className="w-3 h-3" /> Check Stripe</span>
                    : <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-bold"><Clock className="w-3 h-3" /> Waiting</span>}
                </div>
                <div className="text-slate-600">
                  {(row.errorCode && WAITING_LABEL[row.errorCode]) || row.error || 'Queued'}
                  {row.nextAttemptAt && row.status === 'PROCESSING' ? ` · next try ${new Date(row.nextAttemptAt).toLocaleString()}` : ''}
                  {row.attempts ? ` · ${row.attempts} attempt(s)` : ''}
                </div>
                {row.idempotencyKey && <div className="font-mono text-[10px] text-slate-500">Stripe idempotency key: {row.idempotencyKey}</div>}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {(row.status === 'NEEDS_REVIEW' || row.inFlight) && (
                    <>
                      <input
                        placeholder="tr_… from Stripe"
                        value={transferDrafts[row.shiftId] ?? ''}
                        onChange={e => setTransferDrafts(d => ({ ...d, [row.shiftId]: e.target.value }))}
                        className="w-40 px-2 py-1 border border-[#DDE1E6] rounded-md font-mono text-[11px]"
                        aria-label="Stripe transfer id"
                      />
                      <button type="button" onClick={() => resolve(row, 'PAID_IN_STRIPE')} className="px-2 py-1 rounded-md border border-emerald-300 bg-emerald-50 text-emerald-800 font-bold text-[11px]">Paid in Stripe</button>
                    </>
                  )}
                  <button type="button" onClick={() => resolve(row, 'NOT_PAID_RETRY')} className="px-2 py-1 rounded-md border border-[#DDE1E6] hover:bg-gray-50 font-bold text-[11px]">
                    {row.status === 'NEEDS_REVIEW' || row.inFlight ? 'Not paid: send again' : 'Try now'}
                  </button>
                  {!row.inFlight && (
                    <button type="button" onClick={() => resolve(row, 'CANCEL')} className="px-2 py-1 rounded-md border border-red-200 text-red-700 hover:bg-red-50 font-bold text-[11px]">Cancel payout</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h4 className="font-bold text-xs mb-2">Recently paid or cancelled</h4>
        {recent.length === 0 ? (
          <p className="text-xs text-slate-500">No shift pay sent yet.</p>
        ) : (
          <ul className="divide-y divide-[#E2E8F0] max-h-64 overflow-y-auto">
            {recent.map(row => (
              <li key={row.shiftId} className="py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                <span>
                  {row.status === 'PAID' ? <CheckCircle2 className="inline w-3 h-3 text-emerald-600 mr-1" /> : null}
                  {row.courierName} · {usd(row.amountUsd)} · {row.campaignTitle}{row.status === 'WITHHELD' ? ` · cancelled: ${row.resolutionNote || ''}` : ''}
                </span>
                <span className="font-mono text-[10px] text-slate-500">{row.transferId || ''} {row.paidAt ? new Date(row.paidAt).toLocaleDateString() : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
