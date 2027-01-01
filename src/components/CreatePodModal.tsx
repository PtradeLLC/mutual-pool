import React, { useState, useRef, useEffect } from 'react';
import { FEES } from '../lib/legal';
import { User, Pod, PodSizeTier, DepositTier, PodType, InvitedContact, ActivationPolicy, POD_SIZE_SUGGESTIONS, DEFAULT_POD_SIZE, MIN_POD_SIZE, MAX_POD_SIZE, MAX_UNLOCKED_POD_SIZE, higherTiersUnlocked, maxPodSizeFor } from '../types';
import { NEW_MEMBER_POT_CAP_USD } from '../server/rotation';
import { hasFleet } from '../lib/gigPlatform';
import { weeklyPayoutUsd } from '../lib/podAmounts';
import { useTranslation } from '../i18n/LanguageContext';
import { savePodToFirestore } from '../lib/firestoreService';
import { TrustedCircleInviter } from './TrustedCircleInviter';
import { getPodShareUrl } from '../utils/siteUrl';
import { isPhoneContact, normalizeInviteContact } from '../lib/inviteContacts';
import { KycVerificationModal } from './KycVerificationModal';
import { savePendingPodDraft, clearPendingPodDraft, topUpAmountFor } from '../lib/pendingPodDraft';
import { 
  PlusCircle, 
  Lock, 
  ShieldCheck, 
  AlertCircle, 
  Sparkles, 
  X, 
  CheckCircle2, 
  Users, 
  Clock, 
  Zap,
  Shield,
  Check,
  UserCheck,
  Wallet
} from 'lucide-react';

interface CreatePodModalProps {
  user: User;
  onClose: () => void;
  onPodCreated: (newPod?: Pod) => void;
  onUserUpdated?: (updatedUser: User) => void;
  existingPods?: Pod[];
  userCreatedPodsCount?: number;
  // The server requires a bank debit authorization before a pod can be created.
  onDebitMandateRequired?: (message: string) => void;
  // Opens the Add Funds modal (pre-filled with the shortfall) when the member's
  // balance cannot cover the first deposit. The form is saved as a draft first.
  onOpenAddFunds?: (amountUsd: number) => void;
  // Bank payments: pods are free to create; weekly debits start when full.
  // mode 'DIRECT': members pay each other (src/server/directPay.ts); invite-only. Nothing is charged
  // to create: the 5% safety-net fee is billed weekly once the pod runs (src/server/safetyNet.ts).
  bankPayments?: { enabled: boolean; ready: boolean; mode?: 'DIRECT' };
  onOpenPaymentSetup?: () => void;
  // "Start a new round" of a completed pod: fields are prefilled and the server
  // links the pods and invites the previous members (renewedFromPodId).
  prefill?: CreatePodPrefill;
}

export interface CreatePodPrefill {
  name: string;
  description?: string;
  category?: string;
  podType: PodType;
  activationPolicy?: ActivationPolicy;
  inviteWindowDays?: number;
  autoOpenOnExpire?: boolean;
  sizeTier: PodSizeTier;
  depositTier: DepositTier;
  invitedContacts?: InvitedContact[];
  renewedFromPodId?: string;
}

export const CreatePodModal: React.FC<CreatePodModalProps> = ({ 
  prefill,
  user, 
  onClose, 
  onPodCreated,
  onDebitMandateRequired, 
  onOpenAddFunds,
  bankPayments,
  onOpenPaymentSetup,
  onUserUpdated,
  existingPods = [],
  userCreatedPodsCount
}) => {
  const { t } = useTranslation();
  const [currentUserState, setCurrentUserState] = useState<User>(user);
  const [showKycModal, setShowKycModal] = useState(false);
  const [step, setStep] = useState<'CONFIG' | 'SUCCESS'>('CONFIG');
  
  // Pod configuration states
  const [name, setName] = useState(prefill?.name ?? '');
  const [description, setDescription] = useState(prefill?.description ?? '');
  const [category, setCategory] = useState(prefill?.category ?? (hasFleet(user.platform) ? 'Food Delivery & Rideshare' : 'Friends, Family & Community'));
  const [podType, setPodType] = useState<PodType>(prefill?.podType ?? 'TRUSTED_CIRCLE');
  const [activationPolicy, setActivationPolicy] = useState<ActivationPolicy>(prefill?.activationPolicy ?? 'WHEN_FULL');
  const [inviteWindowDays, setInviteWindowDays] = useState<number>(prefill?.inviteWindowDays ?? 7);
  const [autoOpenOnExpire, setAutoOpenOnExpire] = useState<boolean>(prefill?.autoOpenOnExpire ?? true);
  const [invitedContacts, setInvitedContacts] = useState<InvitedContact[]>(prefill?.invitedContacts ?? []);
  // Up to 20, or 50 once the $50 and $100 tiers are unlocked. A new round of a larger pod starts at the most allowed.
  const isSeasoned = higherTiersUnlocked(currentUserState);
  const maxSize = maxPodSizeFor(currentUserState);
  const isAllowedSize = (n: number) => Number.isInteger(n) && n >= MIN_POD_SIZE && n <= maxSize;
  const [sizeTier, setSizeTier] = useState<PodSizeTier>(() => {
    const wanted = Number(prefill?.sizeTier);
    return wanted > maxSize ? maxSize : isAllowedSize(wanted) ? wanted : DEFAULT_POD_SIZE;
  });
  // Text in the custom size field (may be mid-edit, e.g. empty); sizeTier holds the last valid value.
  const [sizeInput, setSizeInput] = useState(String(sizeTier));
  useEffect(() => { setSizeInput(String(sizeTier)); }, [sizeTier]);
  const [depositTier, setDepositTier] = useState<DepositTier>(prefill?.depositTier ?? 20);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Server/network error from the create request, shown next to the Pay button.
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Keep the balance current: it changes while this modal is open when the
  // member adds funds (Add Funds modal or returning from Stripe Checkout).
  useEffect(() => { setCurrentUserState(user); }, [user]);
  const [createdPodResult, setCreatedPodResult] = useState<Pod | null>(null);
  const submitLockRef = useRef(false);

  // Default invite code generator preview

  // 3-Pod Creation Limit Guard (Anti-Fraud & Community Solvency Protection)
  const activeCreatedCount = userCreatedPodsCount !== undefined ? userCreatedPodsCount : (
    (existingPods || []).filter(p => {
      if (!p || !p.id) return false;
      const isCreator = Boolean(currentUserState?.id && p.createdBy === currentUserState.id);
      return isCreator && p.status !== 'COMPLETED';
    }).length
  );
  const isCreationLimitReached = activeCreatedCount >= 3;

  const canCreateOpenPod = currentUserState.completedPodsCount >= 1 || isSeasoned;

  const baseDepositAmount = Number(depositTier) || 20;
  const platformFee = Math.round(baseDepositAmount * FEES.depositFeeRate * 100) / 100;
  const totalChargedAmount = baseDepositAmount + platformFee;
  const treasuryBalance = Number(currentUserState.treasury?.balanceUsd ?? 0);
  const hasSufficientBalance = treasuryBalance + 1e-9 >= totalChargedAmount;
  const bankMode = Boolean(bankPayments?.enabled);
  const directMode = bankPayments?.mode === 'DIRECT';
  // Direct Pay: the 5% safety-net fee on each payment, billed weekly; (members - 1) payments in all.
  const safetyNetPayments = Math.max(1, (Number(sizeTier) || 2) - 1);
  // Direct Pay: the recipient is paid by everyone else, so one payment fewer than the members.
  const payoutWith = (members: number) => weeklyPayoutUsd({ paymentRail: directMode ? 'DIRECT' : undefined, depositTier }, members);
  const fullPayout = payoutWith(sizeTier);
  const safetyNetWeekly = Math.round((Number(depositTier) || 0) * 0.05 * 100) / 100;
  const safetyNetTotal = Math.round(safetyNetWeekly * safetyNetPayments * 100) / 100;
  const shortfall = Math.max(0, Math.round((totalChargedAmount - treasuryBalance) * 100) / 100);

  // Contacts are held locally until the pod exists; the server validates them
  // again, stores them on the pod, and emails the real invite link.
  const handleAddContacts = (newItems: { name: string; emailOrPhone: string }[]) => {
    setInvitedContacts(prev => {
      const seen = new Set(prev.map(c => c.emailOrPhone.toLowerCase()));
      const fresh: InvitedContact[] = [];
      for (const item of newItems) {
        const n = normalizeInviteContact(item.emailOrPhone);
        if (!n || seen.has(n.value)) continue;
        seen.add(n.value);
        fresh.push({
          id: `ic_${Date.now()}_${Math.floor(Math.random() * 1000)}_${fresh.length}`,
          name: (item.name || '').trim() || n.value,
          emailOrPhone: n.value,
          isExistingMember: false,
          status: 'INVITED',
          invitedAt: new Date().toISOString(),
        });
      }
      return fresh.length ? [...prev, ...fresh] : prev;
    });
  };

  const [linkCopied, setLinkCopied] = useState(false);
  const createdInviteLink = createdPodResult && createdPodResult.podType === 'TRUSTED_CIRCLE' && createdPodResult.inviteCode
    ? getPodShareUrl(createdPodResult.id, createdPodResult.inviteCode)
    : null;
  const copyCreatedLink = async () => {
    if (!createdInviteLink || !createdPodResult) return;
    const text = `Join my private savings pod "${createdPodResult.name}" on MutualPool. Invite code: ${createdPodResult.inviteCode}. Tap: ${createdInviteLink}`;
    try {
      if (typeof navigator !== 'undefined' && (navigator as any).share) {
        await (navigator as any).share({ title: createdPodResult.name, text, url: createdInviteLink });
        return;
      }
      await navigator.clipboard.writeText(text);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2500);
    } catch {
      // user cancelled the share sheet or clipboard is unavailable
    }
  };

  // Balance too low: save the form as a draft and open Add Funds for the shortfall.
  const requestAddFunds = (requiredUsd?: number) => {
    savePendingPodDraft({
      name: name.trim(),
      description,
      category,
      podType,
      activationPolicy,
      inviteWindowDays,
      autoOpenOnExpire,
      sizeTier,
      depositTier,
      invitedContacts,
      renewedFromPodId: prefill?.renewedFromPodId || undefined,
    });
    setError(null);
    setSubmitError(null);
    if (onOpenAddFunds) {
      const missing = requiredUsd !== undefined ? requiredUsd - treasuryBalance : shortfall;
      onOpenAddFunds(topUpAmountFor(missing));
    } else {
      setSubmitError(t('createPod.insufficientDesc', {
        total: totalChargedAmount.toFixed(2),
        balance: treasuryBalance.toFixed(2),
        shortfall: shortfall.toFixed(2),
      }));
    }
  };

  // "Pay $X & Create Pod": validate, then charge the MutualPool balance (funded
  // through Stripe). If the balance is short, Add Funds opens instead.
  const handleProceedToPayment = (e: React.FormEvent) => {
    e.preventDefault();

    if (currentUserState.kycStatus !== 'VERIFIED') {
      setError(t('createPod.errorKyc'));
      setShowKycModal(true);
      return;
    }

    if (isCreationLimitReached) {
      setError(t('createPod.errorLimit', { count: activeCreatedCount }));
      return;
    }

    if (!name.trim()) {
      setError(t('createPod.errorName'));
      return;
    }

    if (podType === 'OPEN_POD' && !canCreateOpenPod) {
      setError(t('createPod.errorOpenPodReq'));
      return;
    }

    setError(null);
    if (bankMode) {
      if (!bankPayments?.ready) {
        onOpenPaymentSetup?.();
        return;
      }
      void handleCreatePod();
      return;
    }
    if (!hasSufficientBalance) {
      requestAddFunds();
      return;
    }
    void handleCreatePod();
  };

  // Parse a response body without throwing on empty / non-JSON payloads.
  const readJson = async (res: Response): Promise<any> => {
    const text = await res.text().catch(() => '');
    if (!text) return {};
    try { return JSON.parse(text); } catch { return { message: text.slice(0, 200) }; }
  };

  // The server creates the pod and charges the first deposit (+5% buffer) from
  // the member's balance. Exactly one request; no client fallback.
  const handleCreatePod = async () => {
    if (submitLockRef.current) return;

    if (currentUserState.kycStatus !== 'VERIFIED') {
      setError(t('createPod.errorKyc'));
      setShowKycModal(true);
      return;
    }
    if (isCreationLimitReached) {
      setError(t('createPod.errorLimit', { count: activeCreatedCount }));
      return;
    }
    if (!bankMode && !hasSufficientBalance) {
      requestAddFunds();
      return;
    }

    submitLockRef.current = true;
    setLoading(true);
    setError(null);
    setSubmitError(null);

    try {
      const res = await fetch('/api/pods', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description,
          category,
          podType,
          activationPolicy,
          inviteWindowDays,
          autoOpenOnExpire,
          invitedContacts,
          sizeTier,
          depositTier,
          renewedFromPodId: prefill?.renewedFromPodId,
        }),
      }).catch(() => null);

      if (!res) {
        throw new Error('Network error. Nothing was charged. Please check your connection and try again.');
      }

      const data = await readJson(res);

      if (!res.ok) {
        const message: string = data.message || data.error || `Could not create the pod (HTTP ${res.status}).`;
        if (data.error === 'KYC_REQUIRED' || /KYC/i.test(message)) {
          setShowKycModal(true);
        } else if (data.error === 'PAYMENTS_SETUP_REQUIRED') {
          onOpenPaymentSetup?.();
          return;
        } else if (data.error === 'DEBIT_MANDATE_REQUIRED') {
          onDebitMandateRequired?.(message);
        } else if (data.error === 'FEE_METHOD_REQUIRED') {
          // Direct Pay: add (or fix) the card or bank MutualPool's fees go on.
          onOpenPaymentSetup?.();
        } else if (res.status === 402 || data.error === 'INSUFFICIENT_FUNDS') {
          // The server's balance is lower than the one shown: top up the difference.
          requestAddFunds(Number(data.requiredUsd) || totalChargedAmount);
          return;
        }
        throw new Error(message);
      }

      const pod: Pod | null = data && data.pod && data.pod.id ? data.pod : (data && data.id ? data : null);
      if (!pod) {
        throw new Error('The server did not return the created pod. Please refresh before trying again.');
      }

      // The server returns the charged member record when it changes.
      if (data.user && data.user.id === currentUserState.id) {
        setCurrentUserState(data.user);
        onUserUpdated?.(data.user);
      }

      // Mirror the server-created pod so the realtime listener picks it up immediately.
      savePodToFirestore(pod).catch(() => {});

      clearPendingPodDraft();
      setCreatedPodResult(pod);
      setStep('SUCCESS');
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Pod creation failed.');
    } finally {
      setLoading(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white border border-[#DDE1E6] rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl relative my-auto max-h-[90vh] overflow-y-auto text-[#111827]">
        
        {/* Modal Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-gray-100 transition-colors z-10 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* ============================================================= */}
        {/* STEP 1: POD CONFIGURATION FORM                               */}
        {/* ============================================================= */}
        {step === 'CONFIG' && (
          <div>
            <div className="flex items-center gap-3 mb-5">
              <div className="p-3 rounded-xl bg-blue-50 text-[#005FB8]">
                <PlusCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-[#111827]">{t('createPod.modalTitle')}</h3>
                <p className="text-xs text-[#6B7280]">{t('createPod.modalSubtitle')}</p>
              </div>
            </div>

            {/* Welcome Match & First-Cycle Contingency Buffer Banner (paused on bank payments) */}
            {bankMode ? null : !user.welcomeMatchReceived ? (
              <div className="mb-5 p-4 rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 text-emerald-950 space-y-2 shadow-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-sm text-emerald-900">
                    <Sparkles className="w-4 h-4 text-emerald-600 fill-emerald-600 shrink-0" />
                    <span>{t('createPod.welcomeMatchTitle', { amount: depositTier })}</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white uppercase tracking-wider shrink-0">
                    {t('createPod.platformFundedBadge')}
                  </span>
                </div>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  {t('createPod.welcomeMatchDesc', { amount: depositTier })}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-semibold text-emerald-700 pt-1 border-t border-emerald-200/60">
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{currentUserState.kycStatus === 'VERIFIED' ? t('createPod.verifiedKycQualified') : t('createPod.requiresKyc')}</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{t('createPod.nonWithdrawalBuffer')}</span>
                  </span>
                </div>
              </div>
            ) : (
              <div className="mb-5 p-3 rounded-lg border border-gray-200 bg-gray-50 text-gray-700 text-xs flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{t('createPod.lifetimeMatchClaimed', { amount: user.welcomeMatchAmountUsd || 20 })}</span>
                </span>
                <span className="text-[11px] text-gray-500 font-mono">{t('createPod.oneMatchLimit')}</span>
              </div>
            )}

            {/* Unverified KYC Notice Banner */}
            {currentUserState.kycStatus !== 'VERIFIED' && (
              <div className="mb-5 p-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 space-y-2.5 shadow-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-sm text-amber-900">
                    <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0" />
                    <span>{t('createPod.kycRequiredTitle')}</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-600 text-white uppercase tracking-wider shrink-0">
                    {t('createPod.kycRequiredBadge')}
                  </span>
                </div>
                <p className="text-xs text-amber-800 leading-relaxed">
                  {t('createPod.kycRequiredDesc')}
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowKycModal(true)}
                    className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs transition-colors flex items-center gap-2 shadow-xs cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{t('createPod.completeKycBtn')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* 3-Pod Creation Limit & Fraud Prevention Policy Banner */}
            <div className={`mb-5 p-3.5 rounded-xl border text-xs flex items-start justify-between gap-3 ${
              isCreationLimitReached
                ? 'bg-rose-50 border-rose-200 text-rose-950'
                : activeCreatedCount === 2
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
            }`}>
              <div className="flex items-start gap-2.5">
                <div className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${
                  isCreationLimitReached 
                    ? 'bg-rose-100 text-rose-700' 
                    : activeCreatedCount === 2
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-slate-200 text-slate-700'
                }`}>
                  <Shield className="w-4 h-4" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold">
                      {isCreationLimitReached ? t('createPod.limitReachedTitle') : t('createPod.limitPolicyTitle')}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                      isCreationLimitReached
                        ? 'bg-rose-600 text-white'
                        : activeCreatedCount === 2
                          ? 'bg-amber-600 text-white'
                          : 'bg-blue-600 text-white'
                    }`}>
                      {t('createPod.activePodsBadge', { current: activeCreatedCount })}
                    </span>
                  </div>
                  <p className="text-[11.5px] leading-relaxed text-slate-600">
                    {isCreationLimitReached
                      ? t('createPod.limitReachedDesc')
                      : t('createPod.limitPolicyDesc')}
                  </p>
                </div>
              </div>
              {/* Visual 3-slot Indicator */}
              <div className="flex items-center gap-1 shrink-0 mt-1" title={`${activeCreatedCount} of 3 creation slots active`}>
                {[0, 1, 2].map((slotIdx) => (
                  <div
                    key={slotIdx}
                    title={`Slot ${slotIdx + 1}: ${slotIdx < activeCreatedCount ? 'In Use' : 'Available'}`}
                    className={`w-3 h-3 rounded-full border transition-all ${
                      slotIdx < activeCreatedCount
                        ? isCreationLimitReached ? 'bg-rose-600 border-rose-700' : 'bg-blue-600 border-blue-700'
                        : 'bg-white border-slate-300'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Tenure Rule Notice Banner */}
            <div className={`mb-5 p-3.5 rounded-lg border text-xs flex items-start gap-2.5 ${
              isSeasoned 
                ? 'bg-green-50 border-green-200 text-green-900' 
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}>
              {isSeasoned ? (
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-green-600" />
              ) : (
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              )}
              <div>
                <span className="font-bold block mb-0.5">
                  {isSeasoned ? t('createPod.tenureUnlockedTitle') : t('createPod.tenurePolicyTitle')}
                </span>
                <span>
                  {isSeasoned
                    ? t('createPod.tenureUnlockedDesc', { days: currentUserState.accountAgeDays })
                    : t('createPod.tenurePolicyDesc')}
                </span>
              </div>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
                {(error.includes('KYC') || error.includes('identity') || currentUserState.kycStatus !== 'VERIFIED') && (
                  <button
                    type="button"
                    onClick={() => setShowKycModal(true)}
                    className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer ml-6"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{t('createPod.verifyIdentityBtn')}</span>
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleProceedToPayment} className="space-y-5">
              
              {/* SECTION 1: POD TYPE SELECTION */}
              <div>
                <label className="block text-xs font-bold text-[#111827] mb-2">
                  {t('createPod.selectTypeLabel')}
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  
                  {/* TRUSTED CIRCLE CARD */}
                  <div
                    onClick={() => setPodType('TRUSTED_CIRCLE')}
                    className={`p-4 rounded-xl border cursor-pointer transition-all space-y-2 relative ${
                      podType === 'TRUSTED_CIRCLE'
                        ? 'bg-blue-50/70 border-[#005FB8] ring-2 ring-blue-500/20'
                        : 'bg-white border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#005FB8] text-sm flex items-center gap-1.5">
                        <Lock className="w-4 h-4" />
                        <span>{t('createPod.trustedCircleTitle')}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-[#005FB8]">{t('createPod.defaultBadge')}</span>
                    </div>
                    <p className="text-[#374151] text-[11px] leading-relaxed">
                      {t('createPod.trustedCircleDesc')}
                    </p>
                    <div className="text-[10px] text-[#005FB8] font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{t('createPod.trustedCircleFeature')}</span>
                    </div>
                  </div>

                  {/* OPENPODCARD*/}
                  <div
                    onClick={() => canCreateOpenPod && !directMode && setPodType('OPEN_POD')}
                    className={`p-4 rounded-xl border transition-all space-y-2 relative ${
                      !canCreateOpenPod || directMode
                        ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed opacity-75'
                        : podType === 'OPEN_POD'
                        ? 'bg-blue-50/70 border-[#005FB8] ring-2 ring-blue-500/20'
                        : 'bg-white border-gray-200 hover:bg-gray-50 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#111827] text-sm flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-[#005FB8]" />
                        <span>{t('createPod.openPodTitle')}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-gray-200 text-[#374151]">{t('createPod.autoMatchBadge')}</span>
                    </div>
                    <p className="text-[#374151] text-[11px] leading-relaxed">
                      {t('createPod.openPodDesc')}
                    </p>
                    {directMode ? (
                      <span className="text-[10px] text-amber-700 font-medium block">
                        MutualPool is invite-only for now: start a Trusted Circle with people you know.
                      </span>
                    ) : !canCreateOpenPod && (
                      <span className="text-[10px] text-amber-700 font-medium block">
                        {t('createPod.openPodRequirement')}
                      </span>
                    )}
                  </div>

                </div>
              </div>

              {/* SECTION: POD ACTIVATION POLICY SELECTION */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-[#111827]">
                    {t('createPod.activationTimingLabel')}
                  </label>
                  <span className="text-[10px] text-[#005FB8] font-bold uppercase tracking-wider bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                    {t('createPod.creatorSettingBadge')}
                  </span>
                </div>

                <p className="text-[11px] text-[#6B7280] mb-2.5 leading-relaxed">
                  {t('createPod.activationTimingDesc')}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  
                  {/* OPTION A: ACTIVATE ONLY WHEN FULL */}
                  <div
                    onClick={() => setActivationPolicy('WHEN_FULL')}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all space-y-2 relative ${
                      activationPolicy === 'WHEN_FULL'
                        ? 'bg-blue-50/70 border-[#005FB8] ring-2 ring-blue-500/20'
                        : 'bg-white border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#111827] text-xs flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-[#005FB8]" />
                        <span>{t('createPod.activateWhenFullTitle')}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded text-[9.5px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        {t('createPod.maxPayoutBadge')}
                      </span>
                    </div>

                    <p className="text-[#374151] text-[11px] leading-relaxed">
                      {t('createPod.activateWhenFullDesc', { count: sizeTier })}
                    </p>

                    <div className="pt-2 border-t border-gray-100 text-[10px] text-gray-600 flex items-center justify-between font-mono">
                      <span>{t('createPod.targetPayoutPool')}</span>
                      <strong className="text-emerald-700 font-bold">${fullPayout.toLocaleString()}/wk</strong>
                    </div>
                  </div>

                  {/* OPTION B: FLEXIBLE EARLY ACTIVATION */}
                  <div
                    onClick={() => setActivationPolicy('FLEXIBLE_EARLY')}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all space-y-2 relative ${
                      activationPolicy === 'FLEXIBLE_EARLY'
                        ? 'bg-blue-50/70 border-[#005FB8] ring-2 ring-blue-500/20'
                        : 'bg-white border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#111827] text-xs flex items-center gap-1.5">
                        <Zap className="w-4 h-4 text-amber-600" />
                        <span>{t('createPod.flexibleEarlyTitle')}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded text-[9.5px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                        {t('createPod.startBeforeMaxBadge')}
                      </span>
                    </div>

                    <p className="text-[#374151] text-[11px] leading-relaxed">
                      {t('createPod.flexibleEarlyDesc')}
                    </p>

                    <div className="pt-2 border-t border-gray-100 text-[10px] text-gray-600 flex items-center justify-between font-mono">
                      <span>{t('createPod.minThreshold')}</span>
                      <strong className="text-amber-800 font-bold">{t('createPod.minThresholdValue')}</strong>
                    </div>
                  </div>

                </div>
              </div>

              {/* SECTION 2: TRUSTED CIRCLE INVITE WINDOW & ACCESS CONFIG (IF TRUSTED_CIRCLE) */}
              {podType === 'TRUSTED_CIRCLE' && (
                <div className="p-4 bg-white border border-[#DDE1E6] rounded-xl space-y-3.5 text-xs">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#111827]">
                    <Clock className="w-4 h-4 text-[#005FB8]" />
                    <span>{t('createPod.inviteWindowLabel')}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    
                    <div>
                      <label className="block text-[11px] font-semibold text-[#111827] mb-1">
                        {t('createPod.inviteWindowDuration')}
                      </label>
                      <select
                        value={inviteWindowDays}
                        onChange={(e) => setInviteWindowDays(Number(e.target.value))}
                        className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#005FB8]"
                      >
                        <option value={3}>{t('createPod.inviteWindow3Days')}</option>
                        <option value={7}>{t('createPod.inviteWindow7Days')}</option>
                        <option value={14}>{t('createPod.inviteWindow14Days')}</option>
                        <option value={30}>{t('createPod.inviteWindow30Days')}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#111827] mb-1">
                        {t('createPod.expireActionLabel')}
                      </label>
                      <select
                        value={autoOpenOnExpire ? 'AUTO_OPEN' : 'KEEP_WAITING'}
                        onChange={(e) => setAutoOpenOnExpire(e.target.value === 'AUTO_OPEN')}
                        className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#005FB8]"
                      >
                        <option value="AUTO_OPEN">{t('createPod.autoOpenOption')}</option>
                        <option value="KEEP_WAITING">{t('createPod.keepWaitingOption')}</option>
                      </select>
                    </div>

                  </div>

                  {/* EMBEDDED TRUSTED CIRCLE INVITER TOOL */}
                  <TrustedCircleInviter
                    invitedContacts={invitedContacts}
                    podName={name || 'My Trusted Circle Pod'}
                    onAddContacts={handleAddContacts}
                    currentUser={user}
                  />
                </div>
              )}

              {/* SECTION 3: POD NAME & DETAILS */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">{t('createPod.podNameLabel')}</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm text-[#111827] focus:outline-none focus:border-[#005FB8]"
                    placeholder={t('createPod.podNamePlaceholder')}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">{t('createPod.categoryLabel')}</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  >
                    <option value="Food Delivery & Rideshare">{t('createPod.catFoodDelivery')}</option>
                    <option value="Grocery & Cargo">{t('createPod.catGroceryCargo')}</option>
                    <option value="Warehouse & Logistics">{t('createPod.catWarehouse')}</option>
                    <option value="General Gig Workers">{t('createPod.catGeneralGig')}</option>
                    <option value="Friends, Family & Community">{t('createPod.catCommunity')}</option>
                    <option value="High-Yield Reserve">{t('createPod.catHighYield')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">{t('createPod.descriptionLabel')}</label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg px-3.5 py-2 text-sm text-[#111827] focus:outline-none focus:border-[#005FB8]"
                    placeholder={t('createPod.descriptionPlaceholder')}
                  />
                </div>
              </div>

              {/* Member Size Tier Selection */}
              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1.5">
                  {t('createPod.memberCapacityLabel')}
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {POD_SIZE_SUGGESTIONS.map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setSizeTier(tier)}
                      className={`py-2 px-3 rounded-lg border text-xs font-bold transition-all flex flex-col items-center gap-0.5 cursor-pointer ${
                        sizeTier === tier
                          ? 'bg-slate-200 ring-1 ring-inset ring-slate-300 border-slate-300 text-slate-900 shadow-xs'
                          : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <span>{t('createPod.membersCount', { count: tier })}</span>
                      <span className="text-[9px] font-mono opacity-80">{t('createPod.cycleWeeks', { count: tier })}</span>
                    </button>
                  ))}
                </div>
                {/* Any size from 2: not everyone knows 10 people they trust. */}
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <label htmlFor="pod-size-custom" className="text-[#4B5563]">{t('createPod.customSizeLabel' as any, { min: MIN_POD_SIZE, max: maxSize })}</label>
                  <div className="inline-flex items-center rounded-lg border border-gray-300 bg-white overflow-hidden">
                    <button type="button" aria-label="−" disabled={sizeTier <= MIN_POD_SIZE}
                      onClick={() => setSizeTier(s => Math.max(MIN_POD_SIZE, s - 1))}
                      className="px-2.5 py-1.5 font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 cursor-pointer">−</button>
                    <input
                      id="pod-size-custom"
                      type="number"
                      inputMode="numeric"
                      min={MIN_POD_SIZE}
                      max={maxSize}
                      step={1}
                      value={sizeInput}
                      onChange={(e) => {
                        setSizeInput(e.target.value);
                        const n = Number(e.target.value);
                        if (isAllowedSize(n)) setSizeTier(n);
                      }}
                      onBlur={() => {
                        // Past the limit: use the most allowed; the note below says why.
                        const next = Number(sizeInput) > maxSize ? maxSize : sizeTier;
                        setSizeTier(next);
                        setSizeInput(String(next));
                      }}
                      className="w-14 text-center py-1.5 font-bold text-[#111827] focus:outline-none border-x border-gray-300"
                    />
                    <button type="button" aria-label="+" disabled={sizeTier >= maxSize}
                      onClick={() => setSizeTier(s => Math.min(maxSize, s + 1))}
                      className="px-2.5 py-1.5 font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 cursor-pointer">+</button>
                  </div>
                  <span className="text-[#6B7280]">{t('createPod.customSizeSummary' as any, { count: sizeTier, pot: fullPayout.toLocaleString() })}</span>
                </div>
                <p className="mt-1.5 text-[11px] text-[#6B7280] flex items-start gap-1.5">
                  {!isSeasoned && <Lock className="w-3.5 h-3.5 shrink-0 mt-px text-amber-600" />}
                  <span>{isSeasoned ? t('createPod.sizeUnlockedNote', { max: MAX_UNLOCKED_POD_SIZE }) : t('createPod.sizeLockedNote', { base: MAX_POD_SIZE, max: MAX_UNLOCKED_POD_SIZE })}</span>
                </p>
                {sizeTier * depositTier > NEW_MEMBER_POT_CAP_USD && (
                  <p className="mt-1.5 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                    {t('createPod.bigPotNote', { pot: (sizeTier * depositTier).toLocaleString(), cap: NEW_MEMBER_POT_CAP_USD.toLocaleString() })}
                  </p>
                )}
              </div>

              {/* Deposit Tier Selection */}
              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1.5">
                  {t('createPod.weeklyDepositLabel')}
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {([5, 10, 20, 50, 100] as DepositTier[]).map((tier) => {
                    const disabled = !isSeasoned && tier > 20;
                    return (
                      <button
                        key={tier}
                        type="button"
                        disabled={disabled}
                        onClick={() => setDepositTier(tier)}
                        className={`py-2 px-2 rounded-lg border text-xs font-bold transition-all flex flex-col items-center gap-0.5 cursor-pointer ${
                          depositTier === tier
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                            : disabled
                            ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed'
                            : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        <span>${tier}/wk</span>
                        {disabled && <span className="text-[9px] text-amber-700 font-mono">{t('createPod.lockedTier')}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Creator Skin-in-the-Game Guarantee Banner */}
              <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-xs flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-purple-700" />
                <div className="space-y-0.5">
                  <div className="font-bold text-purple-900 flex items-center gap-2">
                    <span>{t('createPod.skinInGameTitle')}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-purple-200 text-purple-900 border border-purple-300 font-mono">
                      {t('createPod.skinInGameBadge', { slot: sizeTier })}
                    </span>
                  </div>
                  <p className="text-[11px] text-purple-800 leading-relaxed">
                    {t('createPod.skinInGameDesc', { size: sizeTier })}
                  </p>
                </div>
              </div>

              {/* Calculated Weekly Payout & 5% Fee Breakdown Preview */}
              <div className="bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0] space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[#111827] font-bold block">{directMode ? 'Weekly payment' : bankMode ? 'Weekly contribution' : t('createPod.initialDepositLabel', { name: user.displayName })}</span>
                    <span className="text-[11px] text-gray-500">{directMode ? "Once the pod is full, you send it each week straight to that week's recipient (Cash App, Venmo, PayPal or Zelle), except in your own payout week" : bankMode ? 'Debited from your bank each Thursday once the pod is full' : t('createPod.initialDepositDesc')}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-bold text-[#111827] font-mono">
                      ${depositTier}.00
                    </span>
                  </div>
                </div>

                {directMode && <div className="flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[#005FB8] font-bold block">Safety-net fee, billed weekly</span>
                    <span className="text-[11px] text-gray-500">5% of each payment you make (${safetyNetTotal.toFixed(2)} over your {safetyNetPayments} payments). Pays the recipient if anyone misses a week. Nothing is charged now</span>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-bold text-[#005FB8] font-mono">
                      ${safetyNetWeekly.toFixed(2)}/wk
                    </span>
                  </div>
                </div>}

                {!directMode && <div className="flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[#005FB8] font-bold block">{bankMode ? '5% reserve fee' : t('createPod.platformFeeLabel')}</span>
                    <span className="text-[11px] text-gray-500">{bankMode ? 'Non-refundable; keeps pods going if someone misses a week' : t('createPod.platformFeeDesc')}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-bold text-[#005FB8] font-mono">
                      +${platformFee.toFixed(2)}
                    </span>
                  </div>
                </div>}

                {!directMode && <div className="pt-2 border-t border-gray-200 flex items-center justify-between bg-blue-50/60 p-2.5 rounded-lg border border-blue-100">
                  <div>
                    <span className="text-[#111827] font-bold block text-xs">{bankMode ? 'Weekly debit' : t('createPod.totalInitialPaymentLabel')}</span>
                    <span className="text-[10.5px] text-[#005FB8]">{bankMode ? 'Except in your payout week' : t('createPod.totalInitialPaymentDesc')}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-base font-extrabold text-[#005FB8] font-mono">
                      ${totalChargedAmount.toFixed(2)}
                    </span>
                  </div>
                </div>}

                <div className="pt-2 border-t border-gray-200 flex items-center justify-between">
                  <div>
                    <span className="text-[#111827] font-bold block">{t('createPod.fullCapacityTargetLabel')}</span>
                    <span className="text-[11px] text-gray-500">{t('createPod.fullCapacityCalculation', { size: directMode ? sizeTier - 1 : sizeTier, deposit: depositTier })}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-lg font-extrabold text-emerald-600 font-mono">
                      ${fullPayout.toLocaleString()}.00 / wk
                    </span>
                  </div>
                </div>

                <p className="text-[10.5px] text-[#6B7280] pt-1">
                  {t('createPod.dynamicPayoutNote', { min: payoutWith(5), size: sizeTier, max: fullPayout.toLocaleString() })}
                </p>
              </div>

              {/* Bank payments: free to create; Ledger: paid from the member's balance (added through Stripe) */}
              {bankMode ? (
              <div className={`p-3 rounded-lg border text-[11.5px] flex items-start gap-2 leading-relaxed ${bankPayments?.ready ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-300 text-amber-900'}`}>
                <Wallet className={`w-4 h-4 shrink-0 mt-0.5 ${bankPayments?.ready ? 'text-emerald-600' : 'text-amber-600'}`} />
                <span>
                  {directMode
                    ? `Free to create: MutualPool never charges or holds your pod's money. Once the pod runs, MutualPool's fees (the 5% safety-net fee each week, and 10% of your payout) are billed to the card or bank you add for fees. Before the pod starts, every member adds how they get paid (Cash App, Venmo, PayPal or Zelle). As the creator you take the last payout week and earn a 3% Host Reward on each other member's payout, out of their platform fee (paid monthly).`
                    : bankPayments?.ready
                    ? `Free to create: nothing is charged now. Once your pod is full, $${totalChargedAmount.toFixed(2)} ($${baseDepositAmount.toFixed(2)} + $${platformFee.toFixed(2)} reserve fee) is debited from your bank each Thursday, except in your payout week.`
                    : 'Set up bank payments (verify your details and link your bank) to create a pod. Nothing is charged until the pod is full.'}
                </span>
              </div>
              ) : (
              <div className={`p-3 rounded-lg border text-[11.5px] flex items-start gap-2 leading-relaxed ${
                hasSufficientBalance
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}>
                <Wallet className={`w-4 h-4 shrink-0 mt-0.5 ${hasSufficientBalance ? 'text-emerald-600' : 'text-amber-600'}`} />
                <span>
                  {hasSufficientBalance
                    ? t('createPod.paidFromBalance', { total: totalChargedAmount.toFixed(2), balance: treasuryBalance.toFixed(2) })
                    : t('createPod.insufficientDesc', {
                        total: totalChargedAmount.toFixed(2),
                        balance: treasuryBalance.toFixed(2),
                        shortfall: shortfall.toFixed(2),
                      })}
                </span>
              </div>
              )}

              {submitError && (
                <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-3 border-t border-gray-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-[#111827] font-semibold text-xs border border-gray-300 transition-colors cursor-pointer"
                >
                  {t('createPod.cancelBtn')}
                </button>
                <button
                  type="submit"
                  disabled={isCreationLimitReached || loading}
                  className={`px-5 py-2.5 rounded-lg text-slate-900 font-bold text-xs transition-colors flex items-center gap-2 shadow-xs ${
                    isCreationLimitReached
                      ? 'bg-gray-400 cursor-not-allowed opacity-75'
                      : 'bg-slate-100 border border-slate-300 hover:bg-slate-200 disabled:opacity-60 cursor-pointer'
                  }`}
                >
                  {loading ? (
                    <div className="w-4 h-4 border-2 border-slate-700 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Wallet className="w-4 h-4" />
                  )}
                  <span>
                    {isCreationLimitReached
                      ? t('createPod.limitReachedBadge')
                      : loading
                        ? t('createPod.creatingPod')
                        : bankMode
                          ? (directMode ? `Create ${t('createPod.typeTrustedCircle')} Pod (free)` : bankPayments?.ready ? `Create ${podType === 'TRUSTED_CIRCLE' ? t('createPod.typeTrustedCircle') : t('createPod.typeOpenPod')} Pod (free)` : 'Set up bank payments to create')
                          : t('createPod.payAndCreateBtn', { amount: totalChargedAmount.toFixed(2), type: podType === 'TRUSTED_CIRCLE' ? t('createPod.typeTrustedCircle') : t('createPod.typeOpenPod') })}
                  </span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ============================================================= */}
        {/* STEP 3: SUCCESS CONFIRMATION                                  */}
        {/* ============================================================= */}
        {step === 'SUCCESS' && (
          <div className="py-8 text-center space-y-4">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-md animate-bounce">
              <Check className="w-10 h-10 stroke-[3]" />
            </div>

            <div className="space-y-1">
              <h3 className="text-2xl font-extrabold text-slate-900">
                {t('createPod.successTitle')}
              </h3>
              <p className="text-xs text-slate-600">
                {t('createPod.successDesc', { amount: totalChargedAmount.toFixed(2) })}
              </p>
            </div>

            <div className="max-w-md mx-auto p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl text-left space-y-2 text-xs text-emerald-950">
              <div className="flex justify-between font-bold border-b border-emerald-200 pb-1.5">
                <span>{t('createPod.successPodName')}</span>
                <span className="font-mono text-emerald-800">{createdPodResult?.name || name}</span>
              </div>
              <div className="flex justify-between">
                <span>{t('createPod.totalDueNow')}</span>
                <span className="font-mono text-emerald-800">${totalChargedAmount.toFixed(2)}</span>
              </div>
              {createdPodResult?.holdingFinAccountId && (
                <div className="flex justify-between">
                  <span>{t('createPod.holdingAccount')}</span>
                  <span className="font-mono text-emerald-800">{createdPodResult.holdingFinAccountId}</span>
                </div>
              )}
              {createdPodResult?.welcomeMatchGranted && (
                <div className="flex justify-between text-emerald-700 font-bold pt-1 border-t border-emerald-200/80">
                  <span>{t('createPod.welcomeMatchGranted')}</span>
                  <span>{t('createPod.welcomeMatchAdded', { amount: createdPodResult.welcomeMatchAmountUsd || baseDepositAmount })}</span>
                </div>
              )}
            </div>

            {createdInviteLink && createdPodResult && (
              <div className="max-w-md mx-auto p-4 bg-blue-50 border border-blue-200 rounded-xl text-left space-y-2 text-xs text-[#003A70]">
                <div className="font-bold text-sm flex items-center gap-1.5"><Lock className="w-4 h-4 text-[#005FB8]" />{t('createPod.successInviteTitle')}</div>
                <div className="flex items-center justify-between gap-3">
                  <span>{t('createPod.successInviteCode')}</span>
                  <span className="font-mono font-black text-base text-[#005FB8] tracking-widest">{createdPodResult.inviteCode}</span>
                </div>
                <div className="flex items-center gap-2">
                  <input type="text" readOnly value={createdInviteLink} className="flex-1 min-w-0 bg-white border border-blue-200 rounded-lg px-3 py-1.5 font-mono text-[11px] text-[#374151] select-all focus:outline-none" />
                  <button type="button" onClick={copyCreatedLink} className="px-3.5 py-1.5 rounded-lg bg-slate-100 border border-slate-300 hover:bg-slate-200 text-slate-900 font-bold text-xs shrink-0 cursor-pointer">
                    {linkCopied ? t('createPod.linkCopied') : t('createPod.shareLinkBtn')}
                  </button>
                </div>
                {(() => {
                  const list = createdPodResult.invitedContacts || [];
                  const emails = list.filter(c => c && !isPhoneContact(c.emailOrPhone || '')).length;
                  const phones = list.length - emails;
                  return (
                    <div className="text-[11px] space-y-0.5">
                      {emails > 0 && <p>{t('createPod.successInvitesEmailed', { count: emails })}</p>}
                      {phones > 0 && <p className="text-amber-800">{t('createPod.successInvitesPhone', { count: phones })}</p>}
                    </div>
                  );
                })()}
              </div>
            )}

            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {t('createPod.successFormingDesc')}
            </p>

            <div className="pt-4 border-t border-gray-200">
              <button
                type="button"
                onClick={() => onPodCreated(createdPodResult || undefined)}
                className="w-full max-w-sm py-3 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm transition-colors shadow-md cursor-pointer mx-auto block"
              >
                {t('createPod.viewMyPodBtn')}
              </button>
            </div>
          </div>
        )}

        {/* KYC Verification Modal overlay */}
        {showKycModal && (
          <KycVerificationModal
            user={currentUserState}
            onClose={() => setShowKycModal(false)}
            onSuccess={(updatedUser) => {
              setCurrentUserState(updatedUser);
              setShowKycModal(false);
              setError(null);
              onUserUpdated?.(updatedUser);
            }}
          />
        )}

      </div>
    </div>
  );
};
