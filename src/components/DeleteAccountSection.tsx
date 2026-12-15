import React, { useState } from 'react';
import { AlertTriangle, Trash2, Loader2 } from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useTranslation } from '../i18n';

// Profile > Delete account (an App Store and Google Play requirement). The
// server refuses while money or other members would be left short, and says
// what to do (GET /api/account/deletion); otherwise it deletes the account
// after the member types DELETE (POST /api/account/delete).
export const DeleteAccountSection: React.FC = () => {
  const { t } = useTranslation();
  const [stage, setStage] = useState<'idle' | 'checking' | 'blocked' | 'confirm' | 'deleting'>('idle');
  const [blockers, setBlockers] = useState<Array<{ code: string; message: string }>>([]);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');

  const check = async () => {
    setStage('checking');
    setError('');
    try {
      const res = await fetch('/api/account/deletion');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'failed');
      setBlockers(data.blockers || []);
      setStage(data.canDelete ? 'confirm' : 'blocked');
    } catch {
      setError(t('account.delete.failed' as any));
      setStage('idle');
    }
  };

  const remove = async () => {
    setStage('deleting');
    setError('');
    try {
      const res = await fetch('/api/account/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: typed }) });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) { setBlockers(data.blockers || []); setStage('blocked'); return; }
      if (!res.ok) throw new Error(data.message || 'failed');
      try { await signOut(auth); } catch { /* the sign-in is already gone */ }
      try { localStorage.clear(); sessionStorage.clear(); } catch { /* ignore */ }
      window.alert(t('account.delete.done' as any));
      window.location.href = '/';
    } catch {
      setError(t('account.delete.failed' as any));
      setStage('confirm');
    }
  };

  return (
    <div className="mt-4 p-3 rounded-xl border border-red-200 bg-red-50/40 space-y-2">
      <div className="text-xs font-bold text-red-800 flex items-center gap-1.5"><Trash2 className="w-3.5 h-3.5" /> {t('account.delete.title' as any)}</div>
      <p className="text-[11px] text-gray-700 leading-relaxed">{t('account.delete.intro' as any)}</p>

      {(stage === 'idle' || stage === 'checking') && (
        <button type="button" onClick={check} disabled={stage === 'checking'} className="px-3 py-1.5 rounded-lg border border-red-300 text-red-700 hover:bg-red-100 disabled:opacity-50 text-[11px] font-bold inline-flex items-center gap-1.5">
          {stage === 'checking' ? <><Loader2 className="w-3 h-3 animate-spin" /> {t('account.delete.checking' as any)}</> : t('account.delete.check' as any)}
        </button>
      )}

      {stage === 'blocked' && (
        <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2 space-y-1">
          <div className="font-semibold flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> {t('account.delete.blocked' as any)}</div>
          <ul className="list-disc pl-4 space-y-0.5">{blockers.map(b => <li key={b.code}>{b.message}</li>)}</ul>
        </div>
      )}

      {(stage === 'confirm' || stage === 'deleting') && (
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-red-800 block">
            {t('account.delete.confirmLabel' as any)}
            <input value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" className="mt-1 w-full px-2 py-1.5 border border-red-300 rounded-lg text-xs font-mono" />
          </label>
          <button type="button" onClick={remove} disabled={stage === 'deleting' || typed.trim().toUpperCase() !== 'DELETE'} className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1.5">
            {stage === 'deleting' ? <><Loader2 className="w-3 h-3 animate-spin" /> {t('account.delete.deleting' as any)}</> : t('account.delete.confirmButton' as any)}
          </button>
        </div>
      )}

      {error && <p className="text-[11px] text-red-700">{error}</p>}
    </div>
  );
};
