import React, { useEffect, useState } from 'react';
import { BadgeCheck, RefreshCw, RotateCcw } from 'lucide-react';

interface ReviewAccount { email: string; signedUp: boolean; emailVerified: boolean; ready: boolean; samplePods: Array<{ id: string; name: string; dueAt: string | null }> }

/**
 * Admin Ops: the App Store / Google Play reviewer account(s) set in
 * REVIEW_ACCOUNT_EMAILS. Shows whether each is ready and resets its sample pods.
 */
export const ReviewAccountPanel: React.FC = () => {
  const [accounts, setAccounts] = useState<ReviewAccount[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = async () => {
    const res = await fetch('/api/admin/review-accounts');
    const data = await res.json().catch(() => ({}));
    if (res.ok) setAccounts(data.accounts || []);
  };
  useEffect(() => { load(); }, []);

  const reset = async () => {
    if (!window.confirm('Reset the sample pods? The reviewer gets fresh ones with this week\'s payments to try again.')) return;
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch('/api/admin/review-accounts/reset', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      setMessage(res.ok ? `Reset ${data.reset} account${data.reset === 1 ? '' : 's'}.` : (data.message || 'Could not reset.'));
      await load();
    } finally {
      setBusy(false);
    }
  };

  const status = (a: ReviewAccount) =>
    a.ready ? 'Ready' : !a.signedUp ? 'Not signed up yet' : !a.emailVerified ? 'Email not verified yet' : 'Sign in once to finish setup';

  return (
    <div className="bg-white border border-[#DDE1E6] rounded-2xl p-5 shadow-xs space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-extrabold text-sm flex items-center gap-2"><BadgeCheck className="w-4 h-4 text-[#005FB8]" /> App review account</h3>
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 text-[11px] font-semibold"><RefreshCw className="w-3 h-3" /> Refresh</button>
          <button type="button" onClick={reset} disabled={busy || !accounts?.some(a => a.ready)} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#005FB8] disabled:opacity-50 text-white text-[11px] font-bold"><RotateCcw className="w-3 h-3" /> Reset sample pods</button>
        </div>
      </div>
      <p className="text-[11px] text-slate-600">
        The account Apple and Google reviewers sign in with (REVIEW_ACCOUNT_EMAILS). It's treated as identity-verified, is never charged, and has two sample pods with fictional members, so reviewers can try receiving and paying without real money.
      </p>
      {message && <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{message}</p>}
      {accounts === null ? (
        <p className="text-[11px] text-slate-500">Loading…</p>
      ) : accounts.length === 0 ? (
        <p className="text-[11px] text-slate-500">No review account set. Add its email to REVIEW_ACCOUNT_EMAILS on the server.</p>
      ) : (
        <div className="divide-y divide-slate-100 border border-[#DDE1E6] rounded-xl">
          {accounts.map(a => (
            <div key={a.email} className="px-3 py-2 text-[11px] space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{a.email}</span>
                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${a.ready ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>{status(a)}</span>
              </div>
              {a.samplePods.map(p => (
                <div key={p.id} className="text-slate-500">{p.name}{p.dueAt ? ` · due ${new Date(p.dueAt).toLocaleDateString()}` : ''}</div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
