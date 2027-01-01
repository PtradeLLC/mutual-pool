import React, { useState } from 'react';
import { AlertTriangle, PlusCircle, Users } from 'lucide-react';
import { Pod } from '../types';
import { useTranslation } from '../i18n';
import { weeklyPayoutUsd } from '../lib/podAmounts';
import { inviteCodeFrom } from '../lib/inviteCode';

interface InviteCodeJoinProps {
  onJoinPod: (pod: Pod, inviteCode?: string) => void | Promise<void>;
  onClose: () => void;
  onCreatePod: () => void;
  joiningPodIds?: Set<string>;
}

/** Join a Pod while MutualPool is invite-only: enter a code, check the pod, join. */
export const InviteCodeJoin: React.FC<InviteCodeJoinProps> = ({ onJoinPod, onClose, onCreatePod, joiningPodIds }) => {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<{ pod: Pod; code: string; alreadyMember: boolean } | null>(null);

  const find = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = inviteCodeFrom(input);
    if (!code || looking) return;
    setLooking(true);
    setError(null);
    setFound(null);
    try {
      const res = await fetch('/api/pods/find-by-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ code }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.pod) setFound({ pod: body.pod, code, alreadyMember: Boolean(body.alreadyMember) });
      else setError(t(res.status === 404 ? 'sr.inviteNotFound' : res.status === 429 ? 'sr.inviteTooMany' : 'sr.inviteFailed'));
    } catch {
      setError(t('sr.inviteFailed'));
    } finally {
      setLooking(false);
    }
  };

  const pod = found?.pod;
  const joining = Boolean(pod && joiningPodIds?.has(pod.id));

  return (
    <div className="mt-4 space-y-4">
      <form onSubmit={find} className="space-y-1.5">
        <label htmlFor="join-invite-code" className="block text-xs font-bold text-slate-800">{t('sr.inviteLabel')}</label>
        <div className="flex gap-2">
          <input
            id="join-invite-code"
            type="text"
            required
            autoComplete="off"
            autoCapitalize="characters"
            value={input}
            onChange={e => { setInput(e.target.value); setError(null); setFound(null); }}
            placeholder={t('sr.invitePlaceholder')}
            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono font-bold text-slate-900 focus:outline-none focus:border-[#005FB8]"
          />
          <button type="submit" disabled={looking} className="px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-300 hover:bg-slate-200 disabled:opacity-60 text-slate-900 font-bold text-xs cursor-pointer shrink-0">
            {t(looking ? 'sr.inviteFinding' : 'sr.inviteFind')}
          </button>
        </div>
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2" role="alert">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {error}
        </div>
      )}

      {found && pod && (
        <div className="p-4 rounded-2xl border border-slate-200 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-black text-slate-950 break-words">{pod.name}</div>
              <div className="text-[11px] text-slate-600">{t('sr.inviteStartedBy', { name: pod.creatorName })}</div>
            </div>
            <div className="text-sm font-black text-slate-950 shrink-0">{t('sr.inviteWeekly', { amount: `$${pod.depositTier}` })}</div>
          </div>
          <div className="space-y-0.5 text-[11px] text-slate-600">
            <div className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> {t('sr.seats', { taken: pod.members?.length || 0, size: pod.sizeTier })}</div>
            <div>{t('createPod.customSizeSummary', { count: pod.sizeTier, pot: weeklyPayoutUsd(pod, pod.sizeTier).toLocaleString() })}</div>
          </div>
          {found.alreadyMember ? (
            <p className="text-xs font-semibold text-slate-700">{t('sr.inviteAlready')}</p>
          ) : (
            <button
              type="button"
              disabled={joining}
              onClick={async () => { await onJoinPod(pod, found.code); onClose(); }}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black text-xs cursor-pointer"
            >
              {t('sr.join')}
            </button>
          )}
        </div>
      )}

      <div className="p-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50 space-y-3">
        <p className="text-xs text-slate-600">{t('sr.inviteNoCode')}</p>
        <button type="button" onClick={onCreatePod} className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-900 font-bold text-xs flex items-center gap-1.5 cursor-pointer">
          <PlusCircle className="w-3.5 h-3.5 text-[#005FB8]" /> {t('sr.inviteCreate')}
        </button>
      </div>
    </div>
  );
};
