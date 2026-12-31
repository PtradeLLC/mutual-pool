import React, { useState } from 'react';
import { Copy } from 'lucide-react';
import { useToast } from '../context/ToastContext';

// Admin Ops: an approved partner's link, work email domains and pools
// (PARTNER_POOLS_SPEC.md). Shown under its pilot request.

export interface PartnerPoolTotals {
  id: string; name: string; status: string; depositTier: number; podSize: number; joined: number; memberCap: number;
  signUpEndsAt: string; podsRunning: number; podsCompleted: number;
}
export interface PartnerRecord {
  id: string; inquiryId?: string; name: string; status: 'ACTIVE' | 'SUSPENDED'; emailDomains: string[]; link: string; pools: PartnerPoolTotals[];
}
export interface PartnerAdminData {
  enabled: boolean;
  limits: { podSizeMin: number; podSizeMax: number; podSizeDefault: number; deposits: number[]; memberCap: number; daysDefault: number; daysMax: number; newMemberPotCapUsd: number };
  partners: PartnerRecord[];
}

const SIZE_CHOICES = [10, 20, 30, 40, 50];
const field = 'mt-1 w-full px-2 py-1.5 rounded-lg border border-[#DDE1E6] bg-white text-xs text-[#111827]';
const button = 'px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-300 hover:bg-slate-200 disabled:opacity-50 text-slate-900 text-[11px] font-bold';

export const PartnerPoolControls: React.FC<{ partner: PartnerRecord; data: PartnerAdminData; onChange: (data: PartnerAdminData) => void }> = ({ partner, data, onChange }) => {
  const toast = useToast();
  const { limits } = data;
  const [busy, setBusy] = useState(false);
  const [podSize, setPodSize] = useState(limits.podSizeDefault);
  const [deposit, setDeposit] = useState(20);
  const [cap, setCap] = useState(limits.memberCap);
  const [days, setDays] = useState(limits.daysDefault);
  const [domains, setDomains] = useState(partner.emailDomains.join(', '));
  const open = partner.pools.find(p => p.status === 'OPEN');
  const pot = podSize * deposit;

  const send = async (path: string, body: unknown, done: string) => {
    setBusy(true);
    try {
      const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const out = await res.json().catch(() => null);
      if (!res.ok || !out?.partners) throw new Error(out?.message || 'Please try again.');
      onChange(out);
      toast.success(done);
    } catch (err: any) {
      toast.error(err?.message || 'Please try again.', { title: 'Not saved' });
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(partner.link); toast.success('Link copied.'); } catch { toast.error('Select the link and copy it.'); }
  };

  return (
    <div className="mt-3 p-3 rounded-xl border border-[#DDE1E6] bg-[#F8FAFC] text-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold">Partner savings pool {partner.status === 'SUSPENDED' && <span className="ml-1 text-rose-700">(suspended)</span>}</span>
        <button type="button" disabled={busy} className={button}
          onClick={() => {
            if (partner.status === 'ACTIVE' && !window.confirm(`Suspend ${partner.name}? Its link stops working and people waiting for a pod lose their seats. Running pods carry on.`)) return;
            void send(`/api/admin/partners/${partner.id}`, { status: partner.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' }, partner.status === 'ACTIVE' ? 'Partner suspended.' : 'Partner reactivated.');
          }}>{partner.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}</button>
      </div>

      <div>
        <div className="font-semibold text-slate-700">Private link for its people</div>
        <div className="mt-1 flex flex-wrap gap-2">
          <input readOnly value={partner.link} aria-label={`Private link for ${partner.name}`} onFocus={e => e.target.select()} className="flex-1 min-w-[180px] px-2 py-1.5 rounded-lg border border-[#DDE1E6] bg-white text-[11px]" />
          <button type="button" onClick={copy} className={`${button} inline-flex items-center gap-1`}><Copy className="w-3 h-3" /> Copy</button>
          <button type="button" disabled={busy} className={button} onClick={() => { if (window.confirm('Make a new code? The old link stops working.')) void send(`/api/admin/partners/${partner.id}`, { newCode: true }, 'New link ready.'); }}>New code</button>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700">Work email domains (optional)
          <span className="mt-1 flex gap-2">
            <input value={domains} onChange={e => setDomains(e.target.value)} placeholder="example.com" className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-[#DDE1E6] bg-white text-xs font-normal" />
            <button type="button" disabled={busy} className={button} onClick={() => send(`/api/admin/partners/${partner.id}`, { emailDomains: domains }, 'Domains saved.')}>Save</button>
          </span>
        </label>
        <p className="mt-1 text-[11px] text-slate-500">Anyone with a verified address there can join without the code.</p>
      </div>

      {partner.pools.map(p => (
        <div key={p.id} className="p-2.5 rounded-lg border border-[#E2E8F0] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{p.name}: ${p.depositTier} a week, pods of up to {p.podSize}</span>
            {p.status === 'OPEN' && (
              <button type="button" disabled={busy || !data.enabled} className={button}
                onClick={() => { if (window.confirm(`Close sign-up and start the pods now with the ${p.joined} people who joined?`)) void send(`/api/admin/partner-pools/${p.id}/start`, {}, 'Sign-up closed.'); }}>Close sign-up and start</button>
            )}
          </div>
          <p className="mt-1 text-slate-600">
            {p.joined} of {p.memberCap} joined · {p.podsRunning} {p.podsRunning === 1 ? 'pod' : 'pods'} running · {p.podsCompleted} finished
            {p.status === 'OPEN' ? ` · starts by ${new Date(p.signUpEndsAt).toLocaleDateString()}` : ''}
          </p>
        </div>
      ))}

      {partner.status === 'ACTIVE' && !open && (
        <div className="pt-1">
          <div className="font-semibold text-slate-700">Open a pool</div>
          <div className="mt-1 grid grid-cols-2 sm:grid-cols-4 gap-2">
            <label className="text-xs font-semibold text-slate-700">Pod size
              <select value={podSize} onChange={e => setPodSize(Number(e.target.value))} className={field}>{SIZE_CHOICES.map(n => <option key={n} value={n}>Up to {n}</option>)}</select>
            </label>
            <label className="text-xs font-semibold text-slate-700">Weekly payment
              <select value={deposit} onChange={e => setDeposit(Number(e.target.value))} className={field}>{limits.deposits.map(d => <option key={d} value={d}>${d}</option>)}</select>
            </label>
            <label className="text-xs font-semibold text-slate-700">Most people
              <input type="number" min={2} max={limits.memberCap} value={cap} onChange={e => setCap(Number(e.target.value))} className={field} />
            </label>
            <label className="text-xs font-semibold text-slate-700">Sign-up days
              <input type="number" min={1} max={limits.daysMax} value={days} onChange={e => setDays(Number(e.target.value))} className={field} />
            </label>
          </div>
          <p className="mt-2 text-slate-700">
            In a full pod, each person makes {podSize - 1} payments of ${deposit} and receives ${((podSize - 1) * deposit).toLocaleString()} once, before fees. The pod lasts {podSize} weeks. If the first person paid stops paying, the safety net could owe up to ${((podSize - 1) * deposit * 0.9).toLocaleString()}.
          </p>
          {pot > limits.newMemberPotCapUsd && (
            <p className="mt-1 text-amber-900">New members can't join this one: its pot is ${pot.toLocaleString()}, and until someone completes a pod they can join pots of up to ${limits.newMemberPotCapUsd.toLocaleString()}. Lower the payment or the pod size.</p>
          )}
          <button type="button" disabled={busy || !data.enabled} className={`${button} mt-2`}
            onClick={() => send(`/api/admin/partners/${partner.id}/pools`, { podSize, depositTier: deposit, memberCap: cap, signUpDays: days }, 'Pool open. Share the private link.')}>Open pool</button>
          {!data.enabled && <p className="mt-1 text-[11px] text-slate-500">Partner Pools are switched off, so pools can't be opened yet.</p>}
        </div>
      )}
    </div>
  );
};
