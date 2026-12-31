import React, { useEffect, useState } from 'react';
import { Handshake, RefreshCw, Mail, Phone } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { PartnerPoolControls, type PartnerAdminData } from './PartnerPoolControls';

interface PartnerInquiry {
  id: string;
  orgName: string;
  orgType: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  workforceSize?: number;
  metro?: string;
  payCadence?: string;
  interests: string[];
  notes?: string;
  submittedAt: string;
  status: string;
  statusUpdatedAt?: string;
  statusUpdatedBy?: string;
}

const STATUSES: Array<{ id: string; label: string; cls: string }> = [
  { id: 'NEW', label: 'New', cls: 'bg-amber-50 text-amber-900 border-amber-300' },
  { id: 'CONTACTED', label: 'Contacted', cls: 'bg-blue-50 text-[#005FB8] border-blue-200' },
  { id: 'WON', label: 'Won', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
  { id: 'DECLINED', label: 'Declined', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
];

/** Admin Ops: leads from the Partners page (pods as a worker benefit). */
export const PartnerInquiriesPanel: React.FC = () => {
  const [items, setItems] = useState<PartnerInquiry[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [partners, setPartners] = useState<PartnerAdminData | null>(null);
  const toast = useToast();
  const newCount = items.filter(q => q.status === 'NEW').length;

  const setStatus = async (id: string, status: string) => {
    setSavingId(id);
    try {
      const res = await fetch(`/api/admin/partner-inquiries/${encodeURIComponent(id)}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.inquiry) throw new Error(data?.error);
      setItems(list => list.map(q => (q.id === id ? data.inquiry : q)));
    } catch {
      toast.error('Could not save the status. Please try again.', { title: 'Not saved' });
    } finally {
      setSavingId(null);
    }
  };

  const approve = async (q: PartnerInquiry) => {
    if (!window.confirm(`Approve ${q.orgName} as a partner? ${q.contactEmail} will be the contact who sees its totals. Nothing opens and nobody is emailed.`)) return;
    setSavingId(q.id);
    try {
      const res = await fetch(`/api/admin/partner-inquiries/${encodeURIComponent(q.id)}/approve`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.partners) throw new Error(data?.message);
      setPartners(data);
      setItems(list => list.map(x => (x.id === q.id ? data.inquiry : x)));
    } catch (err: any) {
      toast.error(err?.message || 'Could not approve this partner. Please try again.', { title: 'Not approved' });
    } finally {
      setSavingId(null);
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/partner-inquiries');
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.inquiries)) setItems(data.inquiries);
      const pr = await fetch('/api/admin/partners');
      const pd = await pr.json().catch(() => null);
      if (pr.ok && Array.isArray(pd?.partners)) setPartners(pd);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  return (
    <div className="bg-white border border-[#DDE1E6] rounded-2xl p-5 shadow-xs">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h3 className="font-extrabold text-sm flex items-center gap-2"><Handshake className="w-4 h-4 text-[#005FB8]" /> Partner pilot requests ({items.length}){newCount > 0 && <span className="whitespace-nowrap px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-900 text-[10px] font-bold">{newCount} new</span>}</h3>
        <button type="button" onClick={load} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 text-[11px] font-semibold">
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-slate-500">No partner requests yet. They arrive from the Partners page.</p>
      ) : (
        <ul className="divide-y divide-[#E2E8F0]">
          {items.map(q => {
            const partner = partners?.partners.find(p => p.inquiryId === q.id);
            return (
            <li key={q.id} className="py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm">{q.orgName} <span className="ml-1 px-1.5 py-0.5 rounded bg-blue-50 text-[#005FB8] text-[10px] font-bold uppercase">{q.orgType}</span></div>
                <span className="font-mono text-[10px] text-slate-500">{new Date(q.submittedAt).toLocaleString()}</span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
                <span>{q.contactName}</span>
                <a href={`mailto:${q.contactEmail}`} className="inline-flex items-center gap-1 text-[#005FB8]"><Mail className="w-3 h-3" /> {q.contactEmail}</a>
                {q.contactPhone && <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3" /> {q.contactPhone}</span>}
                {q.workforceSize ? <span>{q.workforceSize} workers</span> : null}
                {q.metro && <span>{q.metro}</span>}
                {q.payCadence && <span>Paid {q.payCadence}</span>}
              </div>
              {q.interests?.length > 0 && <div className="mt-1 text-slate-500">Interested in: {q.interests.join(', ')}</div>}
              {q.notes && <p className="mt-1 text-slate-700 whitespace-pre-wrap">{q.notes}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Status of the request from ${q.orgName}`}
                  value={q.status}
                  disabled={savingId === q.id}
                  onChange={e => setStatus(q.id, e.target.value)}
                  className={`px-2 py-1 rounded-lg border text-[11px] font-bold disabled:opacity-60 ${STATUSES.find(s => s.id === q.status)?.cls || STATUSES[0].cls}`}
                >
                  {STATUSES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
                {partners && !partner && (
                  <button type="button" onClick={() => approve(q)} disabled={savingId === q.id} className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 hover:bg-slate-200 disabled:opacity-50 text-slate-900 text-[11px] font-bold">Approve as partner</button>
                )}
                {q.statusUpdatedAt && <span className="text-[11px] text-slate-500">Updated by {q.statusUpdatedBy}, {new Date(q.statusUpdatedAt).toLocaleString()}</span>}
              </div>
              {partners && partner && <PartnerPoolControls partner={partner} data={partners} onChange={setPartners} />}
            </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
