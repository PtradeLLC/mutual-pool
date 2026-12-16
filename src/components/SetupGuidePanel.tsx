// The dashboard's Setup guide panel (src/lib/setupGuide.ts decides the steps).
// Floats bottom-left on wide screens (Lainie sits bottom-right) and as a sheet
// along the bottom on phones. The dashboard's "Setup guide" button opens it
// until everything is done.
import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Clock, Lock, PartyPopper, X } from 'lucide-react';
import type { SetupGuide, SetupSectionId, SetupStep, SetupStepId } from '../lib/setupGuide';

interface Props {
  guide: SetupGuide;
  onClose: () => void;
  onAction: (step: SetupStepId) => void;
  /** Email step: send the confirmation link again. */
  onResendEmail: () => Promise<void>;
  /** Email step: the member says they clicked the link; check again (true once confirmed). */
  onRecheckEmail: () => Promise<boolean>;
}

function StepIcon({ step }: { step: SetupStep }) {
  if (step.status === 'done') {
    return (
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#005FB8]" aria-label="Done">
        <Check className="h-3 w-3 text-white" strokeWidth={3} />
      </span>
    );
  }
  if (step.status === 'in_review') {
    return (
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100" aria-label="In review">
        <Clock className="h-3 w-3 text-amber-700" strokeWidth={2.5} />
      </span>
    );
  }
  return <span className="mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 border-slate-300 bg-slate-100" aria-label="To do" />;
}

export function SetupGuidePanel({ guide, onClose, onAction, onResendEmail, onRecheckEmail }: Props) {
  const nextSection = guide.next?.section;
  const [openSection, setOpenSection] = useState<SetupSectionId | null>(nextSection || guide.sections[0]?.id || null);
  const [openStep, setOpenStep] = useState<SetupStepId | null>(guide.next?.id || null);
  const [emailBusy, setEmailBusy] = useState<'' | 'resend' | 'check'>('');
  const [emailNote, setEmailNote] = useState('');

  // When a step gets done, move on to the next one.
  useEffect(() => {
    setOpenSection(nextSection || null);
    setOpenStep(guide.next?.id || null);
  }, [guide.next?.id, nextSection]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pct = guide.total ? Math.round((guide.doneCount / guide.total) * 100) : 0;

  const runEmail = async (kind: 'resend' | 'check') => {
    setEmailBusy(kind);
    setEmailNote('');
    try {
      if (kind === 'resend') {
        await onResendEmail();
        setEmailNote('Sent. Check your inbox (and spam folder).');
      } else {
        if (!(await onRecheckEmail())) setEmailNote('Not confirmed yet. Click the link in the email, then try again.');
      }
    } catch (err) {
      setEmailNote(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setEmailBusy('');
    }
  };

  return (
    <div
      role="dialog"
      aria-labelledby="setup-guide-title"
      className="fixed inset-x-3 bottom-3 z-[60] max-h-[80vh] overflow-y-auto rounded-2xl border border-[#DDE1E6] bg-white shadow-2xl sm:inset-x-auto sm:bottom-6 sm:left-6 sm:w-[380px]"
    >
      <div className="sticky top-0 z-10 bg-white px-5 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <h2 id="setup-guide-title" className="text-lg font-bold text-[#111827]">Setup guide</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800" aria-label="Close setup guide">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-[#005FB8] transition-all duration-500" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-slate-500">{guide.doneCount} of {guide.total} done</p>
      </div>

      {guide.complete ? (
        <div className="px-5 pb-6 pt-2 text-center">
          <PartyPopper className="mx-auto h-10 w-10 text-[#005FB8]" />
          <p className="mt-3 text-base font-bold text-[#111827]">You're all set</p>
          <p className="mt-1 text-sm text-slate-600">Your pod goes live when every seat is filled. Invite members from the pod's page.</p>
          <button type="button" onClick={onClose} className="mt-4 rounded-xl bg-[#005FB8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#004a91]">Done</button>
        </div>
      ) : (
        <div className="px-2 pb-3">
          {guide.sections.map(section => {
            const expanded = openSection === section.id;
            return (
              <div key={section.id} className={`rounded-xl ${expanded ? 'bg-slate-50' : ''}`}>
                <button
                  type="button"
                  onClick={() => !section.locked && setOpenSection(expanded ? null : section.id)}
                  disabled={section.locked}
                  aria-expanded={expanded}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-3 text-left ${section.locked ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                  title={section.lockedReason}
                >
                  <span className={`flex items-center gap-2 text-sm font-bold ${section.locked ? 'text-slate-400' : 'text-[#111827]'}`}>
                    {section.done && <Check className="h-4 w-4 text-[#005FB8]" strokeWidth={3} />}
                    {section.title}
                  </span>
                  {section.locked
                    ? <span className="flex items-center gap-1 text-[11px] text-slate-400"><Lock className="h-4 w-4" />{section.lockedReason}</span>
                    : expanded ? <ChevronUp className="h-4 w-4 text-slate-500" /> : <ChevronDown className="h-4 w-4 text-slate-500" />}
                </button>

                {expanded && !section.locked && (
                  <ul className="pb-2">
                    {section.steps.map(step => {
                      const stepOpen = openStep === step.id && step.status !== 'done';
                      return (
                        <li key={step.id} className="px-3">
                          <button
                            type="button"
                            onClick={() => step.status !== 'done' && setOpenStep(stepOpen ? null : step.id)}
                            className={`flex w-full items-start gap-3 py-2 text-left ${step.status === 'done' ? 'cursor-default' : 'cursor-pointer'}`}
                          >
                            <StepIcon step={step} />
                            <span className={`text-sm ${step.status === 'done' ? 'text-slate-500 line-through decoration-slate-300' : 'font-semibold text-[#111827]'}`}>
                              {step.title}
                              {step.status === 'in_review' && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">In review</span>}
                            </span>
                          </button>
                          {stepOpen && (
                            <div className="mb-2 ml-8">
                              <p className="text-xs leading-relaxed text-slate-600">{step.description}</p>
                              {step.id === 'email' ? (
                                <div className="mt-2.5 flex flex-wrap gap-2">
                                  <button type="button" disabled={!!emailBusy} onClick={() => void runEmail('resend')} className="rounded-lg bg-[#005FB8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#004a91] disabled:opacity-60">
                                    {emailBusy === 'resend' ? 'Sending…' : step.actionLabel}
                                  </button>
                                  <button type="button" disabled={!!emailBusy} onClick={() => void runEmail('check')} className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60">
                                    {emailBusy === 'check' ? 'Checking…' : "I've confirmed it"}
                                  </button>
                                  {emailNote && <p className="w-full text-[11px] text-slate-500" role="status">{emailNote}</p>}
                                </div>
                              ) : (
                                <button type="button" onClick={() => onAction(step.id)} className="mt-2.5 rounded-lg bg-[#005FB8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#004a91]">
                                  {step.actionLabel}
                                </button>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
