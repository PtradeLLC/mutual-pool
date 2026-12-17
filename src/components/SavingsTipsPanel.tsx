import React, { useEffect, useState } from 'react';
import { Lightbulb, Pencil, RefreshCw, Send, SkipForward, Sparkles, Undo2 } from 'lucide-react';

type TipStatus = 'DRAFT' | 'SENDING' | 'SENT' | 'SKIPPED';
interface Tip {
  id: string; slot: string; sendAt: string; theme: 'COMMITMENT' | 'DISCIPLINE';
  subject: string; title: string; body: string; action: string;
  source: 'openai' | 'groq' | 'library' | 'admin'; status: TipStatus;
  sentAt?: string; recipients?: number; skippedReason?: string; editedAt?: string;
}
interface View {
  enabled: boolean; schedule: string;
  next: { slot: string; sendAt: string; theme: Tip['theme']; tip: Tip | null };
  upcoming: Tip[]; history: Tip[];
  recipients: number; unsubscribed: number; writer: string; mailer: boolean;
}

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York', timeZoneName: 'short' });
const SOURCE: Record<Tip['source'], string> = { openai: 'Written by AI (OpenAI)', groq: 'Written by AI (Groq)', library: 'Hand-written tip', admin: 'Edited by an admin' };
const THEME: Record<Tip['theme'], string> = { COMMITMENT: 'Monday: commitment', DISCIPLINE: 'Friday: discipline' };

/**
 * Admin Ops: the Monday and Friday savings tip emails (src/server/savingsTips.ts).
 * Turn them on or off, read the next tip before it goes out, edit, rewrite,
 * skip, or send a test to yourself.
 */
export const SavingsTipsPanel: React.FC = () => {
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<Tip | null>(null);

  const load = async () => {
    const res = await fetch('/api/admin/savings-tips');
    const data = await res.json().catch(() => ({}));
    if (res.ok) setView(data as View);
  };
  useEffect(() => { void load(); }, []);

  const call = async (key: string, url: string, body: unknown, done: (d: any) => string) => {
    setBusy(key);
    setMessage(null);
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
      const data = await res.json().catch(() => ({}));
      setMessage(res.ok ? { ok: true, text: done(data) } : { ok: false, text: data.message || 'Something went wrong.' });
      if (res.ok) await load();
      return res.ok;
    } finally {
      setBusy('');
    }
  };

  const toggle = () => {
    if (!view) return;
    const on = !view.enabled;
    if (on && !window.confirm(`Turn on savings tips? ${view.recipients} member(s) with a confirmed email will get a tip every Monday and Friday at 9am Eastern. The next tip is written now so you can read it first.`)) return;
    void call('toggle', '/api/admin/savings-tips/settings', { enabled: on }, () => (on ? 'Savings tips are on.' : 'Savings tips are off. Nothing more will be sent.'));
  };

  const saveEdit = async () => {
    if (!editing) return;
    const ok = await call('save', `/api/admin/savings-tips/${editing.id}`, { subject: editing.subject, title: editing.title, body: editing.body, action: editing.action }, () => 'Tip saved.');
    if (ok) setEditing(null);
  };

  const tipCard = (tip: Tip) => (
    <div key={tip.id} className="border border-[#DDE1E6] rounded-xl p-3 space-y-2 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-slate-800">{when(tip.sendAt)} · {THEME[tip.theme]}</span>
        <span className="text-slate-500">{SOURCE[tip.source]}</span>
      </div>
      {editing?.id === tip.id ? (
        <div className="space-y-2">
          {(['subject', 'title', 'action'] as const).map(f => (
            <label key={f} className="block">
              <span className="font-semibold text-slate-700 capitalize">{f === 'action' ? 'This week (action)' : f}</span>
              <input value={editing[f]} onChange={e => setEditing({ ...editing, [f]: e.target.value })} className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
            </label>
          ))}
          <label className="block">
            <span className="font-semibold text-slate-700">Tip</span>
            <textarea value={editing.body} onChange={e => setEditing({ ...editing, body: e.target.value })} rows={8} className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs leading-relaxed" />
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={saveEdit} disabled={!!busy} className="px-3 py-1.5 rounded-lg bg-[#005FB8] text-white font-bold disabled:opacity-50">{busy === 'save' ? 'Saving…' : 'Save'}</button>
            <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 font-semibold">Cancel</button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-slate-500">Subject: <span className="text-slate-800 font-semibold">{tip.subject}</span></p>
          <p className="font-bold text-slate-900 text-xs">{tip.title}</p>
          <p className="text-slate-700 whitespace-pre-line leading-relaxed">{tip.body}</p>
          <p className="text-slate-800"><span className="font-semibold">This week:</span> {tip.action}</p>
          {tip.status === 'DRAFT' && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" onClick={() => setEditing(tip)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 font-semibold"><Pencil className="w-3 h-3" /> Edit</button>
              <button type="button" disabled={!!busy} onClick={() => void call('test', `/api/admin/savings-tips/${tip.id}/test`, {}, d => `Test sent to ${d.to}.`)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 font-semibold disabled:opacity-50"><Send className="w-3 h-3" /> Send me a test</button>
              <button type="button" disabled={!!busy} onClick={() => window.confirm('Skip this tip? Nothing goes out at this time.') && void call('skip', `/api/admin/savings-tips/${tip.id}/skip`, { skip: true }, () => 'Tip skipped.')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold disabled:opacity-50"><SkipForward className="w-3 h-3" /> Skip</button>
            </div>
          )}
        </>
      )}
    </div>
  );

  const nextTip = view?.next.tip;
  return (
    <div className="bg-white border border-[#DDE1E6] rounded-2xl p-5 shadow-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-extrabold text-sm flex items-center gap-2"><Lightbulb className="w-4 h-4 text-[#005FB8]" /> Savings tips</h3>
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 text-[11px] font-semibold"><RefreshCw className="w-3 h-3" /> Refresh</button>
          {view && (
            <button type="button" onClick={toggle} disabled={!!busy} className={`px-3 py-1 rounded-lg text-[11px] font-bold disabled:opacity-50 ${view.enabled ? 'border border-rose-200 text-rose-700 hover:bg-rose-50' : 'bg-[#005FB8] text-white'}`}>
              {view.enabled ? 'Turn off' : 'Turn on'}
            </button>
          )}
        </div>
      </div>
      <p className="text-[11px] text-slate-600">
        An email on saving habits through discipline and commitment, {view?.schedule.toLowerCase() || 'Mondays and Fridays at 9:00 am Eastern'}. Each tip is written a day ahead so you can read, edit or skip it. Members can unsubscribe from any tip or in Edit Profile.
      </p>
      {view && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
          <div className="rounded-lg bg-slate-50 px-3 py-2"><span className="block text-slate-500">Status</span><span className={`font-bold ${view.enabled ? 'text-emerald-700' : 'text-slate-700'}`}>{view.enabled ? 'On' : 'Off'}</span></div>
          <div className="rounded-lg bg-slate-50 px-3 py-2"><span className="block text-slate-500">Recipients</span><span className="font-bold text-slate-800">{view.recipients}</span></div>
          <div className="rounded-lg bg-slate-50 px-3 py-2"><span className="block text-slate-500">Unsubscribed</span><span className="font-bold text-slate-800">{view.unsubscribed}</span></div>
          <div className="rounded-lg bg-slate-50 px-3 py-2"><span className="block text-slate-500">Written by</span><span className="font-bold text-slate-800">{view.writer.startsWith('AI') ? 'AI + backups' : 'Hand-written'}</span></div>
        </div>
      )}
      {view && !view.mailer && <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Email isn't set up on this server, so tips are only recorded in the email log.</p>}
      {message && <p className={`text-[11px] rounded-lg px-3 py-2 border ${message.ok ? 'text-emerald-800 bg-emerald-50 border-emerald-200' : 'text-rose-800 bg-rose-50 border-rose-200'}`}>{message.text}</p>}

      {view === null ? (
        <p className="text-[11px] text-slate-500">Loading…</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-800">Next tip · {when(view.next.sendAt)}</h4>
            {(!nextTip || nextTip.status === 'DRAFT') && (
              <button type="button" disabled={!!busy} onClick={() => (!nextTip || window.confirm('Write a new tip in place of this one?')) && void call('generate', '/api/admin/savings-tips/generate', {}, () => 'A new tip was written.')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 text-[11px] font-semibold disabled:opacity-50">
                <Sparkles className="w-3 h-3" /> {busy === 'generate' ? 'Writing…' : nextTip ? 'Write a different tip' : 'Write it now'}
              </button>
            )}
          </div>
          {nextTip ? (
            nextTip.status === 'SKIPPED' ? (
              <div className="border border-[#DDE1E6] rounded-xl p-3 text-[11px] flex items-center justify-between gap-2">
                <span className="text-slate-600">Skipped: {nextTip.skippedReason}</span>
                <button type="button" disabled={!!busy} onClick={() => void call('restore', `/api/admin/savings-tips/${nextTip.id}/skip`, { skip: false }, () => 'Tip restored.')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 font-semibold"><Undo2 className="w-3 h-3" /> Restore</button>
              </div>
            ) : tipCard(nextTip)
          ) : (
            <p className="text-[11px] text-slate-500">{view.enabled ? 'It will be written about a day before it goes out.' : 'Turn tips on, or write it now to see an example.'}</p>
          )}

          {view.history.length > 0 && (
            <details className="text-[11px]">
              <summary className="cursor-pointer font-bold text-slate-800">Sent and skipped ({view.history.length})</summary>
              <ul className="mt-2 divide-y divide-slate-100 border border-[#DDE1E6] rounded-xl">
                {view.history.map(t => (
                  <li key={t.id} className="px-3 py-2 flex flex-wrap justify-between gap-2">
                    <span><span className="font-semibold">{t.slot}</span> · {t.title}</span>
                    <span className="text-slate-500">{t.status === 'SENT' ? `Sent to ${t.recipients ?? 0}` : `Skipped${t.skippedReason ? `: ${t.skippedReason}` : ''}`}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
};
