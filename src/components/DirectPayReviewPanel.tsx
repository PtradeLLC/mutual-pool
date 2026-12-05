import React, { useCallback, useEffect, useState } from 'react';
import { Scale, Loader2, RefreshCw } from 'lucide-react';
import type { DirectPayment } from '../types';
import { useToast } from '../context/ToastContext';

// Admin Ops: Direct Pay payments that need a decision (src/server/directPay.ts).
// A recipient said a payment didn't arrive, or a payment marked paid wasn't
// confirmed 48 hours after it was due. Nothing is ever confirmed automatically.

const LABEL: Record<string, string> = { CASHAPP: 'Cash App', VENMO: 'Venmo', PAYPAL: 'PayPal', ZELLE: 'Zelle' };

export const DirectPayReviewPanel: React.FC = () => {
  const toast = useToast();
  const [items, setItems] = useState<DirectPayment[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/direct-pay/review', { headers: { Accept: 'application/json' } });
      const body = await res.json().catch(() => ({}));
      setItems(res.ok && Array.isArray(body.payments) ? body.payments : []);
    } catch {
      setItems([]);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const resolve = async (p: DirectPayment, outcome: 'PAID' | 'NOT_PAID') => {
    setBusy(p.id);
    try {
      const res = await fetch(`/api/admin/direct-pay/payments/${p.id}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ outcome, note: notes[p.id] || '' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || 'Could not resolve.');
      toast.success(outcome === 'PAID' ? 'Marked as paid.' : 'Reopened as unpaid.');
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not resolve.');
    } finally {
      setBusy(null);
    }
  };

  if (items && items.length === 0) return null;

  return (
    <section className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-sm text-[#111827] flex items-center gap-2"><Scale className="w-4 h-4 text-[#005FB8]" /> Direct Pay review ({items?.length ?? '…'})</h3>
        <button type="button" onClick={() => void load()} className="p-1.5 rounded-md hover:bg-gray-100 cursor-pointer" aria-label="Refresh"><RefreshCw className="w-4 h-4" /></button>
      </div>
      <p className="text-[11px] text-[#6B7280]">Disputed payments, and payments marked paid but not confirmed 48 hours after the deadline. Ask both members for a screenshot or transaction ID before deciding.</p>
      {!items ? (
        <div className="flex items-center gap-2 text-xs text-[#6B7280]"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
      ) : items.map(p => (
        <div key={p.id} className="p-3 rounded-lg border border-gray-200 text-xs space-y-2">
          <div className="font-bold text-[#111827]">{p.payerName} → {p.recipientName} · ${p.amountUsd.toFixed(2)} · week {p.cycleWeek} · {p.podName}</div>
          <div className="text-[#374151]">
            {p.status === 'DISPUTED' ? 'Recipient says it did not arrive' : 'Marked paid, not confirmed'}
            {p.sentMethod ? ` · via ${LABEL[p.sentMethod] || p.sentMethod}` : ''}
            {p.sentAt ? ` · sent ${new Date(p.sentAt).toLocaleString()}` : ''}
            {` · note ${p.reference}`}
            {p.payerNote ? ` · payer ref "${p.payerNote}"` : ''}
            {p.late ? ' · late' : ''}
          </div>
          {(p.disputes || []).map((d, i) => <div key={i} className="text-rose-700">Dispute {new Date(d.at).toLocaleString()}{d.note ? `: "${d.note}"` : ''}</div>)}
          <input type="text" maxLength={300} value={notes[p.id] || ''} placeholder="Decision note (what you checked)"
            onChange={e => setNotes(s => ({ ...s, [p.id]: e.target.value }))}
            className="w-full px-2.5 py-1.5 rounded-md border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#005FB8]" />
          <div className="flex gap-2 justify-end">
            <button type="button" disabled={busy === p.id} onClick={() => resolve(p, 'NOT_PAID')} className="px-3 py-1.5 rounded-md border border-rose-300 text-rose-700 font-bold hover:bg-rose-50 disabled:opacity-50 cursor-pointer">Not paid</button>
            <button type="button" disabled={busy === p.id} onClick={() => resolve(p, 'PAID')} className="px-3 py-1.5 rounded-md bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">Paid</button>
          </div>
        </div>
      ))}
    </section>
  );
};
