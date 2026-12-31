import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle, ArrowLeft, ArrowRight, BadgeCheck, CalendarDays, CheckCircle2, Circle, Copy, CreditCard, FileSignature, KeyRound,
  Loader2, Lock, MapPin, ShieldCheck, Users, Wallet,
} from 'lucide-react';
import { Logo } from './Logo';
import { LanguageSelector } from './LanguageSelector';
import { useTranslation, type TranslationKey } from '../i18n';
import type { User } from '../types';

// Private page behind a partner organization's link: themutualpool.com/p/<handle>?code=...
// Its people take a seat in the group's pool; the organization's contact sees
// totals and the link to share. See PARTNER_POOLS_SPEC.md.

interface PartnerJoinPageProps {
  handle: string;
  initialCode: string;
  currentUser: User | null;
  onBack: () => void;
  onOpenAuth: (mode?: 'LOGIN' | 'REGISTER') => void;
  onOpenKyc: (code: string) => void;
  onOpenPayoutMethods: (code: string) => void;
  /** Changes when the viewer's payment details change. */
  refreshKey?: number;
  onGoToMyPods: () => void;
  onUserUpdated?: (user: User) => void;
}

interface PoolTotals { id: string; name: string; status: string; depositTier: number; podSize: number; joined: number; memberCap: number; signUpEndsAt: string; podsRunning: number; podsCompleted: number }
interface PartnerView {
  comingSoon: boolean;
  partner: { handle: string; name: string };
  access: boolean;
  codeRejected: boolean;
  workEmailAccepted: boolean;
  pool: null | {
    id: string; name: string; depositTier: number; podSize: number; payoutUsd: number; payoutAfterFeeUsd: number; safetyNetFeeUsd: number;
    signUpEndsAt: string; memberCap: number; agreementVersion: string; agreementText: string;
  };
  viewer: {
    signedIn: boolean; inUS?: boolean; kycVerified?: boolean; restricted?: boolean; hasPayoutMethod?: boolean; hasFeeMethod?: boolean; feesOverdue?: boolean;
    potLimitMessage?: string | null; podLimit?: number; activePods?: number; myPods?: { id: string; name: string; status: string }[];
  };
  host: null | { link: string; pools: PoolTotals[] };
}

const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(n);
const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);

export const PartnerJoinPage: React.FC<PartnerJoinPageProps> = ({
  handle, initialCode, currentUser, onBack, onOpenAuth, onOpenKyc, onOpenPayoutMethods, refreshKey, onGoToMyPods, onUserUpdated,
}) => {
  const { t, language } = useTranslation();
  const k = (key: string, params?: Record<string, string | number>) => t(key as TranslationKey, params);
  const day = (iso: string) => new Date(iso).toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric' });

  const [data, setData] = useState<PartnerView | null>(null);
  const [loadError, setLoadError] = useState<'NOT_FOUND' | 'UNAVAILABLE' | 'FAILED' | null>(null);
  const [code, setCode] = useState(cleanCode(initialCode));
  const [typed, setTyped] = useState('');
  const [signature, setSignature] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joined, setJoined] = useState<{ podName: string; payoutWeek: number | null; startsBy: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/p/${encodeURIComponent(handle)}${code ? `?code=${code}` : ''}`);
      if (res.status === 404) { setLoadError('NOT_FOUND'); return; }
      if (res.status === 410) { setLoadError('UNAVAILABLE'); return; }
      if (!res.ok) throw new Error(String(res.status));
      setData(await res.json());
      setLoadError(null);
    } catch {
      setLoadError('FAILED');
    }
  }, [handle, code]);

  useEffect(() => { void load(); }, [load, currentUser?.id, currentUser?.kycStatus, refreshKey]);
  useEffect(() => {
    const onFocus = () => { void load(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);
  useEffect(() => {
    if (!signature && currentUser?.displayName && currentUser.displayName !== 'Verified Member') setSignature(currentUser.displayName);
  }, [currentUser?.displayName]); // eslint-disable-line react-hooks/exhaustive-deps

  const pool = data?.pool || null;
  const v = data?.viewer;
  const org = data?.partner.name || '';
  const limitOk = (v?.activePods || 0) < (v?.podLimit || 1);
  const alreadyIn = (v?.myPods || [])[0];
  const steps = v?.signedIn ? [
    { key: 'us', ok: Boolean(v.inUS), icon: MapPin },
    { key: 'identity', ok: Boolean(v.kycVerified), icon: BadgeCheck, action: () => onOpenKyc(code) },
    { key: 'payout', ok: Boolean(v.hasPayoutMethod), icon: Wallet, action: () => onOpenPayoutMethods(code) },
    { key: 'fees', ok: Boolean(v.hasFeeMethod), icon: CreditCard, action: () => onOpenPayoutMethods(code) },
  ] : [];
  const ready = Boolean(v?.signedIn && !v.restricted && !v.feesOverdue && !v.potLimitMessage && limitOk && steps.every(s => s.ok));

  const join = async () => {
    if (!pool) return;
    setJoining(true);
    setJoinError(null);
    try {
      const res = await fetch(`/api/p/${encodeURIComponent(handle)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, poolId: pool.id, agreementAccepted: true, agreementVersion: pool.agreementVersion, signatureName: signature.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (body.error === 'AGREEMENT_CHANGED') setAccepted(false);
        setJoinError(body.message || k('creatorJoin.joinFailed'));
        void load();
        return;
      }
      if (body.user && onUserUpdated) onUserUpdated(body.user);
      setJoined({ podName: body.pod?.name || '', payoutWeek: body.payoutWeek ?? null, startsBy: body.startsBy });
    } catch {
      setJoinError(k('creatorJoin.joinFailed'));
    } finally {
      setJoining(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(data?.host?.link || '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { /* the link is shown: it can be copied by hand */ }
  };

  const card = 'rounded-2xl border border-[#DDE1E6] bg-white shadow-xs';
  const button = 'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-100 border border-slate-300 hover:bg-slate-200 disabled:opacity-50 text-slate-900 font-bold text-sm';
  const inputCls = 'w-full px-3 py-2.5 rounded-xl border border-[#DDE1E6] bg-white text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#005FB8]/30 focus:border-[#005FB8]';
  const signIn = (
    <div className="mt-4 flex flex-col sm:flex-row items-center justify-center gap-2">
      <button type="button" onClick={() => onOpenAuth('REGISTER')} className={button}>{k('creatorJoin.createAccount')} <ArrowRight className="w-4 h-4" /></button>
      <button type="button" onClick={() => onOpenAuth('LOGIN')} className="px-5 py-2.5 rounded-xl border border-[#DDE1E6] bg-white hover:bg-gray-50 font-semibold text-sm">{k('creatorJoin.signIn')}</button>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#111827]">
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-xs border-b border-[#DDE1E6]">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <button type="button" onClick={onBack} aria-label={k('creatorJoin.backHome')}><Logo size="md" /></button>
          <div className="flex items-center gap-2">
            <LanguageSelector />
            <button type="button" onClick={onBack} className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#DDE1E6] hover:bg-gray-50 text-xs font-semibold">
              <ArrowLeft className="w-3.5 h-3.5" /> {k('creatorJoin.backHome')}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-8 space-y-5">
        {!data && !loadError && <div className="flex justify-center py-24 text-[#005FB8]"><Loader2 className="w-6 h-6 animate-spin" /></div>}
        {loadError && (
          <div className={`${card} p-8 text-center`}>
            <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
            <h1 className="mt-3 text-lg font-extrabold">{k(loadError === 'NOT_FOUND' ? 'partnerJoin.notFound' : loadError === 'UNAVAILABLE' ? 'partnerJoin.unavailable' : 'creatorJoin.loadFailed')}</h1>
            <button type="button" onClick={onBack} className={`${button} mt-5`}>{k('creatorJoin.backHome')}</button>
          </div>
        )}

        {data && !loadError && (
          <>
            <section className={`${card} p-5 sm:p-6`}>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#005FB8]">{k('partnerJoin.eyebrow')}</div>
              <h1 className="mt-1 text-xl sm:text-2xl font-extrabold leading-tight">{k('partnerJoin.title', { name: org })}</h1>
              <p className="mt-2 text-sm text-[#4B5563] leading-relaxed">{k('partnerJoin.intro', { name: org })}</p>
            </section>

            {data.host && (
              <section className={`${card} p-5 sm:p-6`}>
                <h2 className="text-base font-extrabold">{k('partnerJoin.hostTitle')}</h2>
                <p className="mt-1 text-sm text-[#4B5563]">{k('partnerJoin.hostPrivacy')}</p>
                {data.host.pools.length === 0 && <p className="mt-3 text-sm text-[#6B7280]">{k('partnerJoin.hostNoPool')}</p>}
                {data.host.pools.map(p => (
                  <div key={p.id} className="mt-4 p-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
                    <div className="font-bold text-sm">{p.name} · {usd(p.depositTier)}</div>
                    <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                      {[[k('partnerJoin.hostJoined'), `${p.joined} / ${p.memberCap}`], [k('partnerJoin.hostRunning'), p.podsRunning], [k('partnerJoin.hostCompleted'), p.podsCompleted]].map(([label, value]) => (
                        <div key={String(label)}><dt className="text-[11px] text-[#6B7280]">{label}</dt><dd className="text-lg font-extrabold tabular-nums">{value}</dd></div>
                      ))}
                    </dl>
                    {p.status === 'OPEN' && <p className="mt-2 text-xs text-[#6B7280]">{k('partnerJoin.hostEnds', { date: day(p.signUpEndsAt) })}</p>}
                  </div>
                ))}
                <div className="mt-4 flex flex-col sm:flex-row gap-2">
                  <input readOnly value={data.host.link} aria-label={k('partnerJoin.hostLink')} className={inputCls} onFocus={e => e.target.select()} />
                  <button type="button" onClick={copyLink} className={`${button} shrink-0`}><Copy className="w-4 h-4" /> {k(copied ? 'partnerJoin.copied' : 'partnerJoin.copyLink')}</button>
                </div>
              </section>
            )}

            {data.comingSoon && !data.host && (
              <section className={`${card} p-6 text-center`}>
                <CalendarDays className="w-7 h-7 text-[#005FB8] mx-auto" />
                <h2 className="mt-2 text-lg font-extrabold">{k('partnerJoin.soonTitle')}</h2>
                <p className="mt-1 text-sm text-[#6B7280]">{k('partnerJoin.soonDesc', { name: org })}</p>
              </section>
            )}

            {!data.comingSoon && !data.access && (
              <section className={`${card} p-6`}>
                <h2 className="text-lg font-extrabold flex items-center gap-2"><KeyRound className="w-5 h-5 text-[#005FB8]" /> {k('partnerJoin.codeTitle')}</h2>
                <p className="mt-1 text-sm text-[#4B5563]">{k('partnerJoin.codeDesc', { name: org })}{data.workEmailAccepted ? ` ${k('partnerJoin.codeEmail')}` : ''}</p>
                <form className="mt-4 flex flex-col sm:flex-row gap-2" onSubmit={e => { e.preventDefault(); setCode(cleanCode(typed)); }}>
                  <input value={typed} onChange={e => setTyped(e.target.value)} aria-label={k('partnerJoin.codeLabel')} placeholder={k('partnerJoin.codeLabel')} autoCapitalize="characters" autoComplete="off" className={inputCls} />
                  <button type="submit" disabled={!cleanCode(typed)} className={`${button} shrink-0`}>{k('partnerJoin.codeUse')}</button>
                </form>
                {data.codeRejected && <p className="mt-2 text-sm text-rose-700">{k('partnerJoin.codeWrong')}</p>}
                {data.workEmailAccepted && !currentUser && signIn}
              </section>
            )}

            {!data.comingSoon && data.access && !pool && !data.host && !alreadyIn && (
              <section className={`${card} p-6 text-center`}>
                <Lock className="w-7 h-7 text-[#005FB8] mx-auto" />
                <h2 className="mt-2 text-lg font-extrabold">{k('partnerJoin.closedTitle')}</h2>
                <p className="mt-1 text-sm text-[#6B7280]">{k('partnerJoin.closedDesc', { name: org })}</p>
              </section>
            )}

            {pool && (
              <section className={`${card} p-5 sm:p-6`}>
                <h2 className="text-lg font-extrabold">{k('partnerJoin.howTitle')}</h2>
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { label: k('partnerJoin.pay'), value: usd(pool.depositTier), note: k('partnerJoin.payNote', { count: pool.podSize - 1 }) },
                    { label: k('partnerJoin.receive'), value: usd(pool.payoutUsd), note: k('partnerJoin.receiveNote', { amount: usd(pool.payoutAfterFeeUsd) }) },
                    { label: k('partnerJoin.length'), value: k('partnerJoin.weeks', { count: pool.podSize }), note: k('partnerJoin.lengthNote') },
                  ].map(s => (
                    <div key={s.label} className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                      <div className="text-xs font-semibold text-[#6B7280]">{s.label}</div>
                      <div className="mt-0.5 text-lg font-extrabold tabular-nums">{s.value}</div>
                      <div className="text-xs text-[#6B7280]">{s.note}</div>
                    </div>
                  ))}
                </div>
                <ul className="mt-4 space-y-2 text-sm text-[#374151]">
                  <li className="flex gap-2"><CalendarDays className="w-4 h-4 text-[#005FB8] shrink-0 mt-0.5" /><span>{k('partnerJoin.starts', { date: day(pool.signUpEndsAt), size: pool.podSize })}</span></li>
                  <li className="flex gap-2"><ShieldCheck className="w-4 h-4 text-[#005FB8] shrink-0 mt-0.5" /><span>{k('partnerJoin.safetyNet', { amount: usd(pool.safetyNetFeeUsd) })}</span></li>
                  <li className="flex gap-2"><Lock className="w-4 h-4 text-[#005FB8] shrink-0 mt-0.5" /><span>{k('partnerJoin.privacy', { name: org })}</span></li>
                </ul>
              </section>
            )}

            {joined ? (
              <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
                <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
                <h2 className="mt-2 text-lg font-extrabold text-emerald-900">{k('creatorJoin.joinedTitle')}</h2>
                <p className="mt-1 text-sm text-emerald-900">{joined.payoutWeek ? k('partnerJoin.joinedStarted', { pod: joined.podName, week: joined.payoutWeek }) : k('partnerJoin.joinedWaiting', { date: day(joined.startsBy) })}</p>
                <button type="button" onClick={onGoToMyPods} className={`${button} mt-5`}>{k('creatorJoin.goToMyPods')} <ArrowRight className="w-4 h-4" /></button>
              </section>
            ) : alreadyIn ? (
              <section className="rounded-2xl p-4 bg-blue-50 border border-blue-200 text-sm text-[#005FB8] flex items-center justify-between gap-3">
                <span className="flex items-center gap-2"><Users className="w-4 h-4 shrink-0" /> {k('creatorJoin.alreadyIn', { pod: alreadyIn.name })}</span>
                <button type="button" onClick={onGoToMyPods} className="shrink-0 font-bold underline">{k('creatorJoin.goToMyPods')}</button>
              </section>
            ) : pool && !data.host && (!v?.signedIn ? (
              <section className={`${card} p-6 text-center`}>
                <h2 className="text-lg font-extrabold">{k('creatorJoin.signInTitle')}</h2>
                <p className="mt-1 text-sm text-[#6B7280]">{k('creatorJoin.signInDesc')}</p>
                {signIn}
              </section>
            ) : (
              <section className={`${card} p-5 sm:p-6 space-y-5`}>
                <div>
                  <h2 className="text-base font-extrabold">{k('creatorJoin.stepsTitle')}</h2>
                  <ul className="mt-3 space-y-2">
                    {steps.map(s => (
                      <li key={s.key} className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${s.ok ? 'border-emerald-200 bg-emerald-50/60' : 'border-[#E2E8F0] bg-white'}`}>
                        <div className="flex items-center gap-2.5 min-w-0">
                          {s.ok ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" /> : <Circle className="w-5 h-5 text-slate-300 shrink-0" />}
                          <div className="min-w-0">
                            <div className="text-sm font-semibold">{k(`creatorJoin.step.${s.key}`)}</div>
                            {!s.ok && <div className="text-xs text-[#6B7280]">{k(s.key === 'us' ? 'partnerJoin.usHelp' : `creatorJoin.step.${s.key}Help`)}</div>}
                          </div>
                        </div>
                        {!s.ok && s.action && <button type="button" onClick={s.action} className="shrink-0 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-300 hover:bg-slate-200 text-slate-900 text-xs font-bold">{k(`creatorJoin.step.${s.key}Action`)}</button>}
                      </li>
                    ))}
                  </ul>
                  {v.feesOverdue && <p className="mt-3 text-sm text-rose-700">{k('creatorJoin.feesOverdue')} <button type="button" onClick={() => onOpenPayoutMethods(code)} className="font-bold underline">{k('creatorJoin.feesOverdueAction')}</button></p>}
                  {v.restricted && <p className="mt-3 text-sm text-rose-700">{k('creatorJoin.restricted')}</p>}
                  {v.potLimitMessage && <p className="mt-3 text-sm text-amber-800">{v.potLimitMessage}</p>}
                  {!limitOk && <p className="mt-3 text-sm text-amber-800">{k(v.podLimit === 1 ? 'partnerJoin.limitNew' : 'partnerJoin.limitFull')}</p>}
                </div>
                <div>
                  <h2 className="text-base font-extrabold flex items-center gap-2"><FileSignature className="w-4 h-4 text-[#005FB8]" /> {k('creatorJoin.agreementTitle')}</h2>
                  <pre tabIndex={0} className="mt-3 max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#374151] p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">{pool.agreementText}</pre>
                  <label className="mt-3 block text-xs font-bold text-slate-600" htmlFor="pj-signature">{k('creatorJoin.signatureLabel')}</label>
                  <input id="pj-signature" value={signature} onChange={e => setSignature(e.target.value)} maxLength={120} className={`${inputCls} mt-1`} />
                  <label className="mt-3 flex items-start gap-2 text-sm text-[#374151] cursor-pointer">
                    <input type="checkbox" className="accent-[#005FB8] mt-1" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
                    <span>{k('creatorJoin.acceptLabel')}</span>
                  </label>
                </div>
                {joinError && <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700 flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" /> {joinError}</div>}
                <button type="button" onClick={join} disabled={!ready || !accepted || signature.trim().length < 2 || joining} className={`${button} w-full py-3`}>
                  {joining ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} {k('creatorJoin.takeSeat')}
                </button>
                <p className="text-xs text-center text-[#6B7280]">{k('creatorJoin.safety', { name: org })}</p>
              </section>
            ))}
          </>
        )}
      </main>
    </div>
  );
};
