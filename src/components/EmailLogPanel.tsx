import React, { useEffect, useState } from 'react';
import { Mail, RefreshCw, Search } from 'lucide-react';

interface EmailRow { id: string; to: string; subject: string; kind: string; status: 'QUEUED' | 'SENT' | 'FAILED' | 'SKIPPED'; error: string | null; createdAt: string; sentAt: string | null }
interface MailerStatus { configured: boolean; from: string; queued: number; failed: number }

const STATUS_STYLE: Record<string, string> = {
  SENT: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  QUEUED: 'bg-slate-50 text-slate-700 border-slate-200',
  FAILED: 'bg-red-50 text-red-800 border-red-200',
  SKIPPED: 'bg-amber-50 text-amber-800 border-amber-200',
};

/** Admin Ops: emails MutualPool sent to members (newest first), with delivery status. */
export const EmailLogPanel: React.FC = () => {
  const [emails, setEmails] = useState<EmailRow[]>([]);
  const [status, setStatus] = useState<MailerStatus | null>(null);
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(false);

  const load = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/emails${to.trim() ? `?to=${encodeURIComponent(to.trim())}` : ''}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok) { setEmails(data.emails || []); setStatus(data.status || null); }
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="bg-white border border-[#DDE1E6] rounded-2xl p-5 shadow-xs space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="font-extrabold text-sm flex items-center gap-2">
          <Mail className="w-4 h-4 text-[#005FB8]" /> Email log
          {status && !status.configured && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">Not sending: no email provider set</span>}
          {status && status.failed > 0 && <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-bold">{status.failed} failed</span>}
        </h3>
        <form onSubmit={load} className="flex items-center gap-2">
          <input value={to} onChange={e => setTo(e.target.value)} placeholder="Filter by email address" className="px-2 py-1 border border-[#DDE1E6] rounded-lg text-[11px] w-48" />
          <button type="submit" className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 text-[11px] font-semibold">
            {loading ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Search className="w-3 h-3" />} {to.trim() ? 'Search' : 'Refresh'}
          </button>
        </form>
      </div>
      <p className="text-[11px] text-slate-600">Every email MutualPool sends to members (newest first): welcome, payment reminders and confirmations, pod updates, account notices and more. Failed ones show the reason.</p>
      {emails.length === 0 ? (
        <p className="text-[11px] text-slate-500">{loading ? 'Loading…' : 'No emails yet.'}</p>
      ) : (
        <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 border border-[#DDE1E6] rounded-xl">
          {emails.map(m => (
            <div key={m.id} className="px-3 py-2 text-[11px] flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 truncate">{m.subject}</div>
                <div className="text-slate-500 truncate">{m.to} · {m.kind.replace(/_/g, ' ')} · {new Date(m.createdAt).toLocaleString()}</div>
                {m.error && <div className="text-red-700">{m.error}</div>}
              </div>
              <span className={`shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${STATUS_STYLE[m.status] || STATUS_STYLE.QUEUED}`}>{m.status.toLowerCase()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
