import React, { useState, useEffect, useRef, useCallback } from 'react';
import { FEES } from '../lib/legal';
import { hasFleet } from '../lib/gigPlatform';
import { Pod, User, PodMembership, ReprioritizationRequest, AuditLogEntry, Deposit, HardshipFundRequest, PodDetailTab } from '../types';
import { FDICNoticeBanner } from './FDICNoticeBanner';
import { TrustedCircleInviter } from './TrustedCircleInviter';
import { CampaignAdAgreementModal } from './CampaignAdAgreementModal';
import { PodMilestoneProgress } from './PodMilestoneProgress';
import { PlatformScheduleBanner } from './PlatformScheduleBanner';
import { DirectPayPanel } from './DirectPayPanel';
import { directPayTotals, weeklyPayoutUsd } from '../lib/podAmounts';
import { ActivityFeed } from './ActivityFeed';
import { subscribeToAuditLogs } from '../lib/firestoreService';
import { useChat } from '../context/ChatContext';
import { useTranslation, TranslationKey } from '../i18n';
import { useToast } from '../context/ToastContext';
import { getPodShareUrl } from '../utils/siteUrl';
import { getTraditionName } from '../data/roscaTraditions';
import { TREASURY_PROGRAM_ENABLED } from '../lib/treasuryClaims';
import { avatarUrlFor } from '../utils/avatar';

// Parse a response body without throwing on empty / non-JSON payloads.
const readJson = async (res: Response): Promise<any> => {
  const text = await res.text().catch(() => '');
  if (!text) return {};
  try { return JSON.parse(text); } catch { return { message: text.slice(0, 200) }; }
};

// Neutral wording unless the MutualPool account program is live.
const BALANCE_LABEL = TREASURY_PROGRAM_ENABLED ? 'MutualPool account Account' : 'MutualPool balance';
const HOLDING_LABEL = TREASURY_PROGRAM_ENABLED ? 'Treasury holding account' : "the pod's holding balance";
import { 
  X, ShieldCheck, FileText, Lock, Users, ArrowRightLeft, DollarSign, Sparkles,
  Vote, CheckCircle2, AlertTriangle, Activity, Calendar, Award, RefreshCw, Send, ChevronRight, Share2, Clock, Zap, HeartHandshake, AlertCircle, Shirt, MessageSquare, Bot, Cpu,
  Copy, Check, ExternalLink, MessageCircle, Building2
} from 'lucide-react';

interface PodDetailModalProps {
  pod: Pod;
  initialTab?: PodDetailTab;
  currentUser: User;
  allUsers: User[];
  onClose: () => void;
  onRefreshPod: () => void;
  onOpenAgreementModal: () => void;
  // Opens the Treasury & payouts (bank link) modal when no payout bank is linked.
  onOpenBankModal?: () => void;
  // Creator of a completed pod chose "start a new round": opens Create Pod prefilled.
  onRenewPod?: (pod: Pod) => void;
}

export const PodDetailModal: React.FC<PodDetailModalProps> = ({
  pod,
  initialTab = 'rotation',
  currentUser,
  allUsers,
  onClose,
  onRefreshPod,
  onRenewPod,
  onOpenAgreementModal,
  onOpenBankModal,
}) => {
  const { t, language } = useTranslation();
  const { openPodChat, startDirectChat } = useChat();
  const toast = useToast();
  // Direct Pay pods: members pay each other; "This week" replaces the ledger and hardship tabs.
  const isDirectPay = pod.paymentRail === 'DIRECT';
  const [activeTab, setActiveTab] = useState<PodDetailTab>(() =>
    isDirectPay && (initialTab === 'deposits' || initialTab === 'hardship' || (initialTab === 'rotation' && pod.status !== 'FORMING')) ? 'payments' : initialTab);
  const [podLogs, setPodLogs] = useState<AuditLogEntry[]>([]);
  // Direct Pay: each member's payment record ("Paid on time 8 of 9"), shown on their card.
  const [directRecords, setDirectRecords] = useState<Record<string, { onTime: number; total: number; late: number }>>({});
  // Direct Pay: what members have really paid, this week and so far (null until loaded).
  const [directTotals, setDirectTotals] = useState<ReturnType<typeof directPayTotals> | null>(null);
  const onDirectView = useCallback((v: Parameters<typeof directPayTotals>[0]) => setDirectTotals(directPayTotals(v, pod.depositTier)), [pod.depositTier]);
  useEffect(() => {
    if (!isDirectPay || pod.status === 'FORMING') return;
    let cancelled = false;
    fetch(`/api/pods/${pod.id}/direct-pay`, { headers: { Accept: 'application/json' } })
      .then(r => (r.ok ? r.json() : null))
      .then(v => { if (cancelled || !v) return; if (v.memberRecords) setDirectRecords(v.memberRecords); onDirectView(v); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isDirectPay, pod.id, pod.status, pod.currentCycleWeek, onDirectView]);
  const [depositing, setDepositing] = useState(false);
  const [processingPayout, setProcessingPayout] = useState(false);
  const [reasonInput, setReasonInput] = useState('');
  const [submittingReason, setSubmittingReason] = useState(false);
  const [swapTargetUserId, setSwapTargetUserId] = useState('');
  const [swapping, setSwapping] = useState(false);
  const [convertingOpen, setConvertingOpen] = useState(false);
  const [withdrawingPayout, setWithdrawingPayout] = useState(false);
  // In-flight locks for money-moving actions (in addition to the disabled state).
  const depositLockRef = useRef(false);
  const payoutLockRef = useRef(false);
  const withdrawLockRef = useRef(false);
  const memberBalance = Number(currentUser.treasury?.balanceUsd ?? 0);
  const hasLinkedBank = currentUser.externalBank?.status === 'LINKED' && Boolean(currentUser.externalBank?.last4);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Share Pod Invite States
  const [showShareModal, setShowShareModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const getPodDeepLink = () => {
    return getPodShareUrl(pod.id, pod.podType === 'TRUSTED_CIRCLE' ? pod.inviteCode : undefined);
  };

  // The member's own word for a savings circle ("Tanda", "Susu"...), if they chose one.
  const traditionName = getTraditionName(currentUser);
  const circleWord = traditionName || 'savings pod';

  const getShareMessage = () => {
    const link = getPodDeepLink();
    const codePart = (pod.podType === 'TRUSTED_CIRCLE' && pod.inviteCode)
      ? ` (Private Invite Code: ${pod.inviteCode})`
      : '';
    return `Join my ${circleWord} "${pod.name}" on MutualPool! We each put in $${pod.depositTier}/week and take turns ${isDirectPay ? 'being paid by everyone else, directly to each other with Cash App, Venmo, PayPal or Zelle' : 'receiving the pot, with payouts straight to your MutualPool account'}${codePart}. Tap to view and join: ${link}`;
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(getPodDeepLink());
      setCopiedLink(true);
      toast.success('Pod invite deep link copied to clipboard!');
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      toast.info('Deep link ready to share');
    }
  };

  const handleCopyCode = async () => {
    if (!pod.inviteCode) return;
    try {
      await navigator.clipboard.writeText(pod.inviteCode);
      setCopiedCode(true);
      toast.success(`Invite code ${pod.inviteCode} copied!`);
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      toast.info('Invite code ready');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Join my ${circleWord} "${pod.name}" on MutualPool`,
          text: getShareMessage(),
          url: getPodDeepLink(),
        });
      } catch {
        // user cancelled or share failed silently
      }
    } else {
      handleCopyLink();
    }
  };

  // Financial Hardship Fund States
  const [hardshipRequests, setHardshipRequests] = useState<HardshipFundRequest[]>([]);
  const [showHardshipForm, setShowHardshipForm] = useState(false);
  const [hardshipReason, setHardshipReason] = useState('');
  const [submittingHardship, setSubmittingHardship] = useState(false);
  const [repayingHardship, setRepayingHardship] = useState(false);

  // Partner Ad Campaign Agreement Modal States (For Pod Creator right before Active status)
  const [showCampaignAgreementModal, setShowCampaignAgreementModal] = useState(false);
  const [submittingAgreement, setSubmittingAgreement] = useState(false);
  const [recoveringMemberId, setRecoveringMemberId] = useState<string | null>(null);
  const [injectingEscrow, setInjectingEscrow] = useState(false);

  const handleSystemEscrowDeposit = async () => {
    setInjectingEscrow(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/pods/${pod.id}/system-deposit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-id': currentUser.id },
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || data.error || 'Failed to inject system escrow deposit');
      setActionSuccess('🤖 Platform System Deposits Escrow successfully disbursed deposit into weekly pot!');
      onRefreshPod();
    } catch (err: any) {
      setActionError(err.message || 'System escrow injection failed');
    } finally {
      setInjectingEscrow(false);
    }
  };

  const fetchHardshipRequests = async () => {
    try {
      const res = await fetch('/api/hardship/requests', {
        headers: { 'x-user-id': currentUser.id },
      });
      if (res.ok) {
        const data = await readJson(res);
        if (Array.isArray(data)) setHardshipRequests(data);
      }
    } catch (err) {
      console.error('Error fetching hardship requests:', err);
    }
  };

  useEffect(() => {
    fetchHardshipRequests();

    const fetchPodLogs = async () => {
      try {
        const res = await fetch('/api/audit-logs');
        if (res.ok) {
          const data = await readJson(res);
          if (Array.isArray(data)) setPodLogs((data as AuditLogEntry[]).filter(l => l.podId === pod.id));
        }
      } catch (err) {
        console.error('Failed to fetch pod audit logs:', err);
      }
    };
    fetchPodLogs();
    const unsubscribe = subscribeToAuditLogs((firestoreLogs) => {
      if (firestoreLogs && firestoreLogs.length > 0) {
        setPodLogs(firestoreLogs.filter(l => l.podId === pod.id));
      }
    }, undefined, pod.id);
    return () => unsubscribe();
  }, [pod.id, currentUser.id]);

  const handleRequestHardship = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingHardship(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      const res = await fetch('/api/hardship/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify({
          podId: pod.id,
          reason: hardshipReason,
        }),
      });

      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || 'Request failed');

      setActionSuccess(`Financial Hardship Fund requested ($${data.depositAmount}.00). MutualPool will review it and notify you of the decision.`);
      setShowHardshipForm(false);
      setHardshipReason('');
      fetchHardshipRequests();
      onRefreshPod();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Hardship request failed');
    } finally {
      setSubmittingHardship(false);
    }
  };

  const handleRepayHardship = async (requestId: string) => {
    setRepayingHardship(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      const res = await fetch('/api/hardship/repay', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify({ requestId }),
      });

      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || 'Repayment failed');

      setActionSuccess(`Hardship Fund paid off ($${data.request.totalPayoffAmount.toFixed(2)} including 7% fee)! Account reactivated for pool participation.`);
      fetchHardshipRequests();
      onRefreshPod();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Repayment failed');
    } finally {
      setRepayingHardship(false);
    }
  };

  // Membership is decided by userId only; the server owns the member list.
  const activeId = currentUser?.id && currentUser.id !== 'usr_guest' ? currentUser.id : undefined;
  const userMembership = activeId ? pod.members?.find(m => m && m.userId === activeId) : undefined;
  const isCreator = Boolean(activeId && pod.createdBy === activeId);
  const isMember = Boolean(userMembership || isCreator);

  // Default controls: pause vote (two or more members in unsettled default).
  const pauseVote = pod.pauseVote;
  const [pauseVoting, setPauseVoting] = useState(false);
  const canVoteOnPause = Boolean(pauseVote && pauseVote.status === 'OPEN' && activeId && pauseVote.eligibleVoterIds.includes(activeId));
  const myPauseVote = pauseVote && activeId ? pauseVote.votes[activeId] : undefined;
  const pauseDefaulterNames = (pauseVote?.defaulterUserIds || []).map(id => pod.members.find(m => m.userId === id)?.displayName || 'a former member');
  const pauseVoteCloses = pauseVote ? new Date(pauseVote.closesAt).toLocaleString(language === 'es' ? 'es-US' : language === 'fr' ? 'fr-FR' : 'en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }) + ' ET' : '';
  const pauseTally = pauseVote ? pauseVote.eligibleVoterIds.reduce((acc, id) => {
    const v = pauseVote.votes[id];
    if (v === 'PAUSE') acc.pause += 1; else if (v === 'COVER') acc.cover += 1;
    return acc;
  }, { pause: 0, cover: 0 }) : { pause: 0, cover: 0 };
  // Default controls: replacement vote (list publicly after a removal) and the
  // creator's renew-or-close choice once the pod is complete.
  const replacementVote = pod.replacementVote;
  const [replacementVoting, setReplacementVoting] = useState(false);
  const canVoteOnReplacement = Boolean(replacementVote && replacementVote.status === 'OPEN' && activeId && replacementVote.eligibleVoterIds.includes(activeId));
  const myReplacementVote = replacementVote && activeId ? replacementVote.votes[activeId] : undefined;
  const replacementTally = replacementVote ? replacementVote.eligibleVoterIds.reduce((acc, id) => {
    const v = replacementVote.votes[id];
    if (v === 'OPEN') acc.open += 1; else if (v === 'KEEP') acc.keep += 1;
    return acc;
  }, { open: 0, keep: 0 }) : { open: 0, keep: 0 };
  const replacementVoteCloses = replacementVote ? new Date(replacementVote.closesAt).toLocaleString(language === 'es' ? 'es-US' : language === 'fr' ? 'fr-FR' : 'en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }) + ' ET' : '';
  const castReplacementVote = async (choice: 'OPEN' | 'KEEP') => {
    if (replacementVoting) return;
    setReplacementVoting(true);
    try {
      const res = await fetch(`/api/pods/${pod.id}/replacement-vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ choice }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || 'Vote failed');
      toast.success(t('podPause.youVoted', { choice: choice === 'OPEN' ? t('replace.openBtn') : t('replace.keepBtn') }));
      onRefreshPod();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Vote failed');
    } finally {
      setReplacementVoting(false);
    }
  };
  const [closingPod, setClosingPod] = useState(false);
  const closeCompletedPod = async () => {
    if (closingPod) return;
    setClosingPod(true);
    try {
      const res = await fetch(`/api/pods/${pod.id}/renewal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: 'CLOSE' }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || 'Could not close the pod');
      toast.success(t('complete.closedNote'));
      onRefreshPod();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not close the pod');
    } finally {
      setClosingPod(false);
    }
  };
  const castPauseVote = async (choice: 'PAUSE' | 'COVER') => {
    if (pauseVoting) return;
    setPauseVoting(true);
    try {
      const res = await fetch(`/api/pods/${pod.id}/pause-vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ choice }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || 'Vote failed');
      toast.success(t('podPause.youVoted', { choice: choice === 'PAUSE' ? t('podPause.pauseBtn') : t('podPause.coverBtn') }));
      onRefreshPod();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Vote failed');
    } finally {
      setPauseVoting(false);
    }
  };

  const effectiveMembers = [...(pod.members || [])];

  const memberCount = Math.max(
    1,
    pod.memberCount || 0,
    effectiveMembers.length,
    pod.members ? pod.members.length : 0
  );
  const isFull = memberCount >= pod.sizeTier;
  const currentRecipientIndex = pod.currentCycleWeek - 1;
  const currentRecipientMember = effectiveMembers.find(m => m.rotationIndex === currentRecipientIndex);

  const currentActivePool = weeklyPayoutUsd(pod, memberCount);
  const fullCapacityTarget = weeklyPayoutUsd(pod, pod.sizeTier);

  // Handle adding contacts to Trusted Circle
  const handleAddContacts = async (newContacts: { name: string; emailOrPhone: string }[]) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await fetch(`/api/pods/${pod.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify({ contacts: newContacts }),
      });

      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || 'Failed to add contacts');

      const rejected: string[] = Array.isArray(data.rejected) ? data.rejected : [];
      setActionSuccess(`Invited ${data.addedContacts.length} contact(s) to your Trusted Circle.${rejected.length ? ` Skipped ${rejected.length} that were not valid emails or phone numbers.` : ''}`);
      onRefreshPod();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Adding contacts failed');
    }
  };

  // Convert Trusted Circle to Open Pod
  const handleConvertOpen = async () => {
    setConvertingOpen(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await fetch(`/api/pods/${pod.id}/convert-open`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
      });

      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || 'Failed to convert pod');

      setActionSuccess('Pod converted to Open Pod! Remaining spots are now open to all verified members.');
      onRefreshPod();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Conversion failed');
    } finally {
      setConvertingOpen(false);
    }
  };

  // Initiate Lock / Activate Pod
  const handleLockPod = (forceEarly = false) => {
    // If the user is the creator and the partner campaign agreement hasn't been submitted/decided yet,
    // open the Partner Campaign Agreement modal first for First & Last Name signature and Opt-in / Opt-out!
    // Creators with no fleet ("Other") aren't offered brand campaigns, so they skip it.
    if (isCreator && hasFleet(currentUser.platform) && (!pod.campaignAgreement || pod.campaignAgreement.status === 'PENDING_SIGNATURE')) {
      setShowCampaignAgreementModal(true);
      return;
    }
    handleExecuteLockPod(forceEarly);
  };

  // Lock Pod Action Execution
  const handleExecuteLockPod = async (
    forceEarly = false,
    campaignAgreementData?: {
      optedIn: boolean;
      firstName: string;
      lastName: string;
      acknowledgedTerms?: boolean;
    }
  ) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await fetch(`/api/pods/${pod.id}/lock`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify({ 
          forceEarly,
          campaignAgreement: campaignAgreementData ? {
            optedIn: campaignAgreementData.optedIn,
            signerFirstName: campaignAgreementData.firstName,
            signerLastName: campaignAgreementData.lastName,
            acknowledgedTerms: campaignAgreementData.acknowledgedTerms,
          } : undefined,
        }),
      });

      const data = await readJson(res);
      if (!res.ok) {
        if (data.requiresConfirmation) {
          if (window.confirm(`${data.message}\n\nDo you want to lock rotation order and activate early with ${pod.members.length} members now?`)) {
            handleExecuteLockPod(true, campaignAgreementData);
            return;
          }
        }
        throw new Error(data.message || 'Failed to lock rotation order');
      }

      if (campaignAgreementData?.optedIn) {
        setActionSuccess('Pod successfully activated! Partner Campaign Drip enrolled & daily route pay tracking enabled.');
      } else {
        setActionSuccess('Pod successfully locked! Fixed rotation order generated via crypto-secure shuffle.');
      }
      onRefreshPod();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Locking failed');
    }
  };

  const handleConfirmCampaignOptIn = async (agr: { firstName: string; lastName: string; acknowledgedTerms: boolean }) => {
    setSubmittingAgreement(true);
    try {
      await handleExecuteLockPod(pod.activationPolicy === 'WHEN_FULL' && memberCount < pod.sizeTier, {
        optedIn: true,
        firstName: agr.firstName,
        lastName: agr.lastName,
        acknowledgedTerms: agr.acknowledgedTerms,
      });
      setShowCampaignAgreementModal(false);
    } finally {
      setSubmittingAgreement(false);
    }
  };

  const handleConfirmCampaignOptOut = async (agr: { firstName: string; lastName: string }) => {
    setSubmittingAgreement(true);
    try {
      await handleExecuteLockPod(pod.activationPolicy === 'WHEN_FULL' && memberCount < pod.sizeTier, {
        optedIn: false,
        firstName: agr.firstName,
        lastName: agr.lastName,
        acknowledgedTerms: false,
      });
      setShowCampaignAgreementModal(false);
    } finally {
      setSubmittingAgreement(false);
    }
  };

  // Deposit Action
  const handleDeposit = async () => {
    if (depositLockRef.current) return;
    depositLockRef.current = true;
    setDepositing(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      const res = await fetch(`/api/pods/${pod.id}/deposit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
      });

      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || 'Deposit failed');

      setActionSuccess(`Deposited $${Number(pod.depositTier).toFixed(2)} into ${HOLDING_LABEL} for "${pod.name}".`);
      onRefreshPod();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Deposit failed');
    } finally {
      setDepositing(false);
      depositLockRef.current = false;
    }
  };

  // Cycle Payout Action
  const handleProcessPayout = async () => {
    if (payoutLockRef.current) return;
    payoutLockRef.current = true;
    setProcessingPayout(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      const res = await fetch(`/api/pods/${pod.id}/cycle/process`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
      });

      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || 'Payout failed');

      const gross = data.grossPayoutAmount || currentActivePool;
      const fee = data.payoutFee || gross * FEES.payoutFeeRate;
      const net = data.payoutAmount || (gross - fee);
      const creatorReward = data.creatorHostReward || 0;

      const rewardNote = creatorReward > 0 
        ? ` (Includes +$${creatorReward.toFixed(2)} [3%] Host Reward to Creator ${pod.creatorName})`
        : pod.hostType === 'MUTUALPOOL'
        ? ` (MutualPool-hosted pod: the full 10% fee goes to MutualPool)`
        : pod.stewardshipMode === 'AUTONOMOUS_AI'
        ? ` (100% of 10% fee directed to System Escrow Liquidity Account)`
        : '';

      setActionSuccess(`Week ${pod.currentCycleWeek} payout sent to ${data.recipientName || 'the rotation recipient'}${data.stripeTransferId ? ` (ref ${data.stripeTransferId})` : ''}. Gross pool: $${gross.toFixed(2)} • 10% payout fee (-$${fee.toFixed(2)})${rewardNote} -> net paid: $${net.toFixed(2)}.`);
      onRefreshPod();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Payout execution failed');
    } finally {
      setProcessingPayout(false);
      payoutLockRef.current = false;
    }
  };

  // Option A Earmarked Payout Withdrawal Action
  const handleWithdrawPayout = async () => {
    if (withdrawLockRef.current) return;
    if (!hasLinkedBank) {
      setActionError('Link a payout bank account before withdrawing.');
      return;
    }
    withdrawLockRef.current = true;
    setWithdrawingPayout(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      // The server withdraws the member's current balance; the client never sends an amount.
      const res = await fetch('/api/treasury/payouts/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ podId: pod.id }),
      });

      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || data.error || 'Withdrawal failed');

      const withdrawn = Number(data.amountWithdrawn || 0);
      setActionSuccess(`Withdrawal of $${withdrawn.toFixed(2)} to your linked bank account has been initiated${data.withdrawTransferId ? ` (ref ${data.withdrawTransferId})` : ''}.`);
      onRefreshPod();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Payout withdrawal failed');
    } finally {
      setWithdrawingPayout(false);
      withdrawLockRef.current = false;
    }
  };

  // Recover Missed Deposit: Deduct from Account Balance & Welcome Match Fallback
  const handleRecoverMissedDeposit = async (memberUserId: string, memberName: string) => {
    setRecoveringMemberId(memberUserId);
    setActionError(null);
    setActionSuccess(null);

    try {
      const res = await fetch(`/api/pods/${pod.id}/recover-missed-deposit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify({
          memberUserId,
          actionChoice: 'COVER_GAP',
        }),
      });

      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || 'Recovery failed');

      if (data.removedFromPod) {
        setActionSuccess(`⚠️ Insufficient Balance: $${(data.balanceDeducted || 0).toFixed(2)} deducted from balance, remainder $${(data.welcomeMatchUsed || 0).toFixed(2)} covered by Welcome Match Reserve. ${memberName} was removed from pod due to missed deposit default, and "${pod.name}" is now publicly listed as an Open Pod with replacement priority.`);
      } else {
        setActionSuccess(`💳 Full $${(data.balanceDeducted || pod.depositTier).toFixed(2)} deposit auto-deducted directly from ${memberName}'s account balance. Delinquency resolved and standing is now CLEAN.`);
      }
      onRefreshPod();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Missed deposit recovery failed');
    } finally {
      setRecoveringMemberId(null);
    }
  };

  // Submit Reprioritization Request
  const handleSubmitReprioritize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonInput) return;

    setSubmittingReason(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      const res = await fetch(`/api/pods/${pod.id}/reprioritize/request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify({ reason: reasonInput }),
      });

      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || 'Reprioritization request failed');

      setActionSuccess('Submitted emergency reprioritization request to pod members.');
      setReasonInput('');
      onRefreshPod();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setSubmittingReason(false);
    }
  };

  // Cast Vote on Request
  const handleVote = async (requestId: string, vote: 'FOR' | 'AGAINST') => {
    setActionError(null);
    setActionSuccess(null);

    try {
      const res = await fetch(`/api/pods/${pod.id}/reprioritize/vote`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify({ requestId, vote }),
      });

      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || 'Voting failed');

      setActionSuccess(`Vote cast (${vote}) on reprioritization request.`);
      onRefreshPod();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Vote failed');
    }
  };

  // Execute Slot Swap
  const handleSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!swapTargetUserId) return;

    setSwapping(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      const res = await fetch(`/api/pods/${pod.id}/swap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify({ targetMemberUserId: swapTargetUserId }),
      });

      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || 'Swap failed');

      setActionSuccess('Voluntary slot swap executed and recorded in audit log.');
      onRefreshPod();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Swap failed');
    } finally {
      setSwapping(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white border border-[#DDE1E6] rounded-2xl max-w-4xl w-full shadow-2xl relative my-auto max-h-[90vh] flex flex-col text-[#111827] overflow-hidden">
        
        {/* Fixed Header */}
        <div className="p-4 sm:p-5 pb-3.5 border-b border-gray-200 shrink-0 bg-white relative">
          {/* Close Button */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pod details"
            className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-gray-100 transition-colors z-10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="pr-8">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-1.5">
              <div>
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#005FB8] block">
                    {pod.category}{TREASURY_PROGRAM_ENABLED && pod.holdingFinAccountId ? ` • Treasury Account ${pod.holdingFinAccountId}` : ''}
                  </span>

                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1 ${
                    pod.podType === 'TRUSTED_CIRCLE' 
                      ? 'bg-blue-50 text-[#005FB8] border-blue-200' 
                      : 'bg-gray-100 text-gray-700 border-gray-200'
                  }`}>
                    {pod.podType === 'TRUSTED_CIRCLE' ? <Lock className="w-3 h-3" /> : <Users className="w-3 h-3 text-[#005FB8]" />}
                    <span>{pod.partnerPool ? t('podPartner.group' as any, { name: pod.creatorName }) : pod.creatorPoolId ? t('podCreator.hostedBy' as any, { name: pod.creatorName }) : pod.podType === 'TRUSTED_CIRCLE' ? 'Trusted Circle' : 'Open Pod'}</span>
                  </span>

                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1 ${
                    pod.activationPolicy === 'FLEXIBLE_EARLY'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  }`}>
                    {pod.activationPolicy === 'FLEXIBLE_EARLY' ? (
                      <>
                        <Zap className="w-3 h-3 text-amber-600" />
                        <span>Early Start Allowed</span>
                      </>
                    ) : (
                      <>
                        <Users className="w-3 h-3 text-emerald-600" />
                        <span>{pod.partnerPool ? t(pod.status === 'FORMING' ? 'podPartner.startTitle' : 'podPartner.started') : 'Full Capacity Required'}</span>
                      </>
                    )}
                  </span>
                </div>

                <h2 className="text-xl sm:text-2xl font-bold text-[#111827] flex items-center gap-2 flex-wrap">
                  <span>{pod.name}</span>
                  {traditionName && (
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#005FB8] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                      {traditionName}
                    </span>
                  )}
                </h2>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {!pod.creatorPoolId && (
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                  title="Share Pod Invite Link (WhatsApp, SMS, Telegram)"
                >
                  <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Share Pod Invite</span>
                </button>
                )}

                <button
                  type="button"
                  onClick={() => openPodChat(pod)}
                  className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#005FB8] border border-blue-200 font-bold text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                  title="Open Real-Time Pod Group Chat"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Pod Chat</span>
                </button>

                <button
                  onClick={onOpenAgreementModal}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-gray-50 text-[#111827] border border-[#DDE1E6] font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#005FB8]" />
                  <span>{pod.creatorPoolId ? t('podCreator.agreementButton' as any) : 'Pod Agreement v2.0'}</span>
                </button>

                {pod.status === 'FORMING' && memberCount >= 2 && !pod.partnerPool && (
                  <button
                    onClick={() => handleLockPod()}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lock Rotation Order</span>
                  </button>
                )}
              </div>
            </div>

            <p className="text-xs text-[#6B7280] leading-relaxed max-w-3xl line-clamp-2 sm:line-clamp-none">
              {pod.description}
            </p>
          </div>
        </div>

        {/* Fixed Sub-Navigation Tabs Bar */}
        <div className="px-4 sm:px-5 py-2.5 bg-gray-50 border-b border-gray-200 shrink-0 flex items-center gap-2 overflow-x-auto scrollbar-none">
          {isDirectPay && (
            <button
              onClick={() => setActiveTab('payments')}
              className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer ${
                activeTab === 'payments'
                  ? 'bg-slate-200 ring-1 ring-inset ring-slate-300 text-slate-900 shadow-xs'
                  : 'text-[#4B5563] hover:bg-gray-200/60'
              }`}
            >
              <DollarSign className="w-3.5 h-3.5" />
              <span>This week</span>
            </button>
          )}
          <button
            onClick={() => setActiveTab('rotation')}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer ${
              activeTab === 'rotation'
                ? 'bg-slate-200 ring-1 ring-inset ring-slate-300 text-slate-900 shadow-xs'
                : 'text-[#4B5563] hover:bg-gray-200/60'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Fixed Rotation ({memberCount}/{pod.sizeTier})</span>
          </button>

          {pod.podType === 'TRUSTED_CIRCLE' && !pod.creatorPoolId && (
            <button
              onClick={() => setActiveTab('circle')}
              className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer ${
                activeTab === 'circle'
                  ? 'bg-slate-200 ring-1 ring-inset ring-slate-300 text-slate-900 shadow-xs'
                  : 'text-[#4B5563] hover:bg-gray-200/60'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Trusted Circle Invites ({pod.invitedContacts?.length || 0})</span>
            </button>
          )}

          {!isDirectPay && <button
            onClick={() => setActiveTab('deposits')}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer ${
              activeTab === 'deposits'
                ? 'bg-slate-200 ring-1 ring-inset ring-slate-300 text-slate-900 shadow-xs'
                : 'text-[#4B5563] hover:bg-gray-200/60'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            <span>Deposit & Payout Ledger</span>
          </button>}

          <button
            onClick={() => setActiveTab('activity')}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer ${
              activeTab === 'activity'
                ? 'bg-slate-200 ring-1 ring-inset ring-slate-300 text-slate-900 shadow-xs'
                : 'text-[#4B5563] hover:bg-gray-200/60'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Activity Feed</span>
            {podLogs.length > 0 && (
              <span className={`px-1.5 py-0.2 text-[10px] font-bold rounded-full ${
                activeTab === 'activity' ? 'bg-white text-slate-700' : 'bg-slate-200 text-slate-700'
              }`}>
                {podLogs.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('reprioritize')}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer ${
              activeTab === 'reprioritize'
                ? 'bg-slate-200 ring-1 ring-inset ring-slate-300 text-slate-900 shadow-xs'
                : 'text-[#4B5563] hover:bg-gray-200/60'
            }`}
          >
            <Vote className="w-3.5 h-3.5" />
            <span>Emergency Swaps & Votes</span>
          </button>

          {!isDirectPay && <button
            onClick={() => setActiveTab('hardship')}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer ${
              activeTab === 'hardship'
                ? 'bg-slate-200 ring-1 ring-inset ring-slate-300 text-slate-900 shadow-xs'
                : 'text-[#4B5563] hover:bg-gray-200/60'
            }`}
          >
            <HeartHandshake className="w-3.5 h-3.5" />
            <span>Financial Hardship Fund</span>
            {hardshipRequests.filter(r => r.podId === pod.id && r.status === 'PENDING').length > 0 && (
              <span className="px-1.5 py-0.2 bg-rose-500 text-white text-[10px] font-bold rounded-full">
                {hardshipRequests.filter(r => r.podId === pod.id && r.status === 'PENDING').length}
              </span>
            )}
          </button>}
        </div>

        {/* Scrollable Body Container */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
          
          {/* Feedback Message Banners */}
          {actionError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{actionError}</span>
            </div>
          )}
          {actionSuccess && (
            <div className="p-3 rounded-lg bg-green-50 border border-green-200 text-green-900 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-green-600" />
              <span>{actionSuccess}</span>
            </div>
          )}

          {/* Key Metrics Dashboard Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#F8FAFC] p-3 rounded-lg border border-[#E2E8F0] text-xs">
              <span className="text-[#6B7280] text-[10px] uppercase font-bold block">{isDirectPay ? 'Weekly payout now' : 'Active Weekly Pool'}</span>
              <span className="font-mono font-bold text-[#005FB8] text-base">
                ${currentActivePool.toLocaleString()}
              </span>
              <span className="text-[10px] text-[#6B7280] block font-mono">
                {isDirectPay ? `${Math.max(0, memberCount - 1)} × $${pod.depositTier} from other members` : `${memberCount} member${memberCount === 1 ? '' : 's'} × $${pod.depositTier}/wk`}
              </span>
            </div>

            <div className="bg-[#F8FAFC] p-3 rounded-lg border border-[#E2E8F0] text-xs">
              <span className="text-[#6B7280] text-[10px] uppercase font-bold block">{isDirectPay ? 'Weekly payout when full' : 'Full Capacity Target'}</span>
              <span className="font-mono font-bold text-slate-700 text-base">
                ${fullCapacityTarget.toLocaleString()}
              </span>
              <span className="text-[10px] text-[#6B7280] block font-mono">
                At {pod.sizeTier} max capacity
              </span>
            </div>

            <div className="bg-[#F8FAFC] p-3 rounded-lg border border-[#E2E8F0] text-xs">
              <span className="text-[#6B7280] text-[10px] uppercase font-bold block">{isDirectPay ? 'Received this week' : 'This Week Collected'}</span>
              <span className="font-mono font-bold text-emerald-600 text-base">
                {isDirectPay ? (directTotals?.week ? `$${directTotals.week.receivedUsd.toLocaleString()} / $${directTotals.week.expectedUsd.toLocaleString()}` : '—') : `$${pod.currentWeeklyCollected} / $${currentActivePool}`}
              </span>
              <span className="text-[10px] text-[#6B7280] block">
                {isDirectPay
                  ? (directTotals?.week ? `${directTotals.week.receivedCount} of ${directTotals.week.expectedCount} payments` : pod.status === 'FORMING' ? 'The pod has not started' : 'No open week')
                  : `${Math.min(100, Math.round((pod.currentWeeklyCollected / (currentActivePool || 1)) * 100))}% deposited`}
              </span>
            </div>

            <div className="bg-[#F8FAFC] p-3 rounded-lg border border-[#E2E8F0] text-xs">
              <span className="text-[#6B7280] text-[10px] uppercase font-bold block">Current Turn Recipient</span>
              <span className="font-semibold text-[#111827] text-xs truncate block">
                {currentRecipientMember ? currentRecipientMember.displayName : 'Awaiting Lock'}
              </span>
              <span className="text-[10px] font-bold text-amber-700 uppercase font-mono block">
                Status: {pod.status}
              </span>
            </div>
          </div>

          {/* Pod Progress Markers & Motivating Timeline */}
          <PodMilestoneProgress pod={pod} currentUser={currentUser} receivedUsd={directTotals?.allWeeksUsd} />

          {/* Trusted Circle Creator Banner & Conversion Controls */}
          {pod.podType === 'TRUSTED_CIRCLE' && !pod.creatorPoolId && (
            <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg text-xs text-blue-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#005FB8] shrink-0" />
                <div>
                  <span className="font-bold block text-[#111827]">
                    Trusted Circle Pod • Private Invite Code: <code className="font-mono text-[#005FB8] bg-white px-1.5 py-0.5 rounded border border-blue-300">{pod.inviteCode || 'No invite code'}</code>
                  </span>
                  <span className="text-[11px] text-[#4B5563]">
                    Invite Window: {pod.inviteWindowDays || 7} Days • {pod.invitedContacts?.length || 0} Contacts Invited • {pod.autoOpenOnExpire ? 'Auto-opens to Open Pod members after window expires' : 'Stays invite-only'}
                  </span>
                </div>
              </div>

              {isCreator && (
                <button
                  onClick={handleConvertOpen}
                  disabled={convertingOpen}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-gray-50 text-[#005FB8] border border-blue-300 font-bold text-[11px] shrink-0 transition-colors shadow-2xs flex items-center gap-1 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>{convertingOpen ? 'Converting...' : 'Open Remaining Spots to Public'}</span>
                </button>
              )}
            </div>
          )}

          {/* Completed pod: the creator chooses a new round or closing; members see a thank-you */}
          {pod.status === 'COMPLETED' && (
            <div id="pod-complete-card" className="p-3.5 rounded-xl border-2 bg-emerald-50 border-emerald-300 text-emerald-950 text-xs space-y-2">
              <div className="flex items-center gap-2 font-extrabold text-sm">
                <Award className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{t('complete.title')}</span>
              </div>
              <p className="text-[11px] leading-relaxed text-emerald-900">{isCreator ? t('complete.creatorBody') : t('complete.memberBody')}</p>
              {pod.renewalDecision === 'RENEWED' && <div className="text-[11px] font-semibold">{t('complete.renewedNote')}</div>}
              {pod.renewalDecision === 'CLOSED' && <div className="text-[11px] font-semibold">{pod.hostType === 'MUTUALPOOL' ? t('hosted.completeNote') : t('complete.closedNote')}</div>}
              {isCreator && pod.renewalDecision !== 'RENEWED' && pod.renewalDecision !== 'CLOSED' && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onRenewPod?.(pod)}
                    disabled={!onRenewPod}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{t('complete.renewBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={closeCompletedPod}
                    disabled={closingPod}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-100/60 text-emerald-900 border border-emerald-300 font-bold text-xs cursor-pointer disabled:opacity-50"
                  >
                    {t('complete.closeBtn')}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Replacement vote after a removal: list the pod publicly or keep it private */}
          {replacementVote && replacementVote.status === 'OPEN' && pod.status !== 'COMPLETED' && (
            <div id="pod-replacement-vote-card" className="p-3.5 rounded-xl border-2 bg-indigo-50 border-indigo-300 text-indigo-950 text-xs space-y-2.5">
              <div className="flex items-center gap-2 font-extrabold text-sm">
                <Vote className="w-4 h-4 text-indigo-700 shrink-0" />
                <span>{t('replace.voteTitle')}</span>
              </div>
              <p className="text-[11px] leading-relaxed text-indigo-900">{t('replace.voteBody', { name: replacementVote.removedUserName, count: pod.members.length })}</p>
              <ul className="text-[11px] space-y-1 text-indigo-900/90 pl-1">
                <li>🌐 {t('replace.openOption')}</li>
                <li>🔒 {t('replace.keepOption')}</li>
              </ul>
              {canVoteOnReplacement ? (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={replacementVoting}
                    onClick={() => castReplacementVote('OPEN')}
                    className={`px-3 py-1.5 rounded-lg font-bold text-xs border transition-colors cursor-pointer disabled:opacity-50 ${myReplacementVote === 'OPEN' ? 'bg-indigo-600 text-white border-indigo-700' : 'bg-white text-indigo-700 border-indigo-300 hover:bg-indigo-50'}`}
                  >
                    {t('replace.openBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={replacementVoting}
                    onClick={() => castReplacementVote('KEEP')}
                    className={`px-3 py-1.5 rounded-lg font-bold text-xs border transition-colors cursor-pointer disabled:opacity-50 ${myReplacementVote === 'KEEP' ? 'bg-slate-700 text-white border-slate-800' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}
                  >
                    {t('replace.keepBtn')}
                  </button>
                  {myReplacementVote && (
                    <span className="text-[11px] font-semibold text-indigo-900">
                      {t('podPause.youVoted', { choice: myReplacementVote === 'OPEN' ? t('replace.openBtn') : t('replace.keepBtn') })}
                    </span>
                  )}
                </div>
              ) : (
                <div className="text-[11px] font-semibold text-indigo-800">{t('podPause.notEligible')}</div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-indigo-800/90 font-mono">
                <span>{t('replace.tally', { open: replacementTally.open, keep: replacementTally.keep, eligible: replacementVote.eligibleVoterIds.length })}</span>
                <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{t('replace.closes', { closes: replacementVoteCloses })}</span>
              </div>
            </div>
          )}

          {/* Default controls: paused pod, cover-share in effect, or an open pause vote */}
          {pod.status === 'PAUSED' && (
            <div className="p-3 rounded-lg border bg-rose-50 border-rose-200 text-rose-950 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">{t('podPause.pausedTitle')}</div>
                <div className="text-[11px] text-rose-900/90 mt-0.5 leading-relaxed">{t('podPause.pausedBody')}</div>
              </div>
            </div>
          )}
          {pod.status === 'ACTIVE' && pod.coverShareActive && (
            <div className="p-3 rounded-lg border bg-sky-50 border-sky-200 text-sky-950 text-xs flex items-start gap-2">
              <Users className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">{t('podPause.coverActiveTitle')}</div>
                <div className="text-[11px] text-sky-900/90 mt-0.5 leading-relaxed">{t('podPause.coverActiveBody')}</div>
              </div>
            </div>
          )}
          {pauseVote && pauseVote.status === 'OPEN' && pod.status === 'ACTIVE' && (
            <div id="pod-pause-vote-card" className="p-3.5 rounded-xl border-2 bg-amber-50 border-amber-300 text-amber-950 text-xs space-y-2.5">
              <div className="flex items-center gap-2 font-extrabold text-sm">
                <Vote className="w-4 h-4 text-amber-700 shrink-0" />
                <span>{t('podPause.voteTitle')}</span>
              </div>
              <p className="text-[11px] leading-relaxed text-amber-900">{t('podPause.voteBody', { names: pauseDefaulterNames.join(' & ') })}</p>
              <ul className="text-[11px] space-y-1 text-amber-900/90 pl-1">
                <li>⏸️ {t('podPause.pauseOption')}</li>
                <li>🤝 {t('podPause.coverOption')}</li>
              </ul>
              {canVoteOnPause ? (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={pauseVoting}
                    onClick={() => castPauseVote('PAUSE')}
                    className={`px-3 py-1.5 rounded-lg font-bold text-xs border transition-colors cursor-pointer disabled:opacity-50 ${myPauseVote === 'PAUSE' ? 'bg-rose-600 text-white border-rose-700' : 'bg-white text-rose-700 border-rose-300 hover:bg-rose-50'}`}
                  >
                    {t('podPause.pauseBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={pauseVoting}
                    onClick={() => castPauseVote('COVER')}
                    className={`px-3 py-1.5 rounded-lg font-bold text-xs border transition-colors cursor-pointer disabled:opacity-50 ${myPauseVote === 'COVER' ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-50'}`}
                  >
                    {t('podPause.coverBtn')}
                  </button>
                  {myPauseVote && (
                    <span className="text-[11px] font-semibold text-amber-900">
                      {t('podPause.youVoted', { choice: myPauseVote === 'PAUSE' ? t('podPause.pauseBtn') : t('podPause.coverBtn') })}
                    </span>
                  )}
                </div>
              ) : (
                <div className="text-[11px] font-semibold text-amber-800">{t('podPause.notEligible')}</div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-amber-800/90 font-mono">
                <span>{t('podPause.tally', { pause: pauseTally.pause, cover: pauseTally.cover, eligible: pauseVote.eligibleVoterIds.length })}</span>
                <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{t('podPause.closes', { closes: pauseVoteCloses })}</span>
              </div>
            </div>
          )}

          {/* Pod Activation Policy Information Banner */}
          {pod.status === 'FORMING' && (
            <div className={`p-3 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
              pod.activationPolicy === 'FLEXIBLE_EARLY'
                ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                : 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
            }`}>
              <div className="flex items-center gap-2">
                {pod.activationPolicy === 'FLEXIBLE_EARLY' ? (
                  <Zap className="w-4 h-4 text-amber-600 shrink-0" />
                ) : (
                  <Users className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
                <div>
                  <span className="font-bold block text-[#111827]">
                    {pod.partnerPool ? t('podPartner.startTitle' as any) : <>Activation Policy: {pod.activationPolicy === 'FLEXIBLE_EARLY' ? '⚡ Flexible Early Activation Allowed' : '🎯 Activate Only When 100% Full'}</>}
                  </span>
                  <span className="text-[11px] text-gray-700">
                    {pod.partnerPool ? t('podPartner.startDesc' as any, { name: pod.creatorName, date: pod.startsBy ? new Date(pod.startsBy).toLocaleDateString() : '' }) : pod.activationPolicy === 'FLEXIBLE_EARLY'
                      ? `Pod creator (${pod.creatorName}) can lock rotation and start weekly cycles as soon as 2+ members join (${memberCount}/${pod.sizeTier} members current).`
                      : `Configured to auto-lock when all ${pod.sizeTier} member spots fill (${memberCount}/${pod.sizeTier} joined). Creator can also manually lock early if needed.`}
                  </span>
                </div>
              </div>

              {isCreator && memberCount >= 2 && (
                <button
                  onClick={() => handleLockPod(pod.activationPolicy === 'WHEN_FULL')}
                  className={`px-3 py-1.5 rounded-lg font-bold text-xs shrink-0 transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer ${
                    pod.activationPolicy === 'FLEXIBLE_EARLY'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white'
                      : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{pod.activationPolicy === 'FLEXIBLE_EARLY' ? 'Lock & Start Early Now' : 'Lock & Activate Early'}</span>
                </button>
              )}
            </div>
          )}

          {/* FDIC Disclosure Banner */}
          <FDICNoticeBanner />

          {/* Contingency Buffer Banner */}
          {((pod.contingencyBufferInitialUsd || 0) > 0 || (pod.feeBufferContributedUsd || 0) > 0 || (pod.contingencyBufferUsd || 0) > 0) && (
            <div className="p-3.5 bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-start sm:items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5 sm:mt-0 fill-emerald-600/20" />
                <div>
                  <div className="flex items-center gap-2 font-bold text-emerald-900 text-sm">
                    <span>Contingency Buffer: ${(pod.contingencyBufferUsd || 0).toFixed(2)} available</span>
                    {(pod.contingencyBufferUsd || 0) > 0 ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-600 text-white uppercase tracking-wider">
                        Protected
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 uppercase tracking-wider">
                        Fully Drawn
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-emerald-800 leading-relaxed mt-0.5">
                    Funded by the 5% contribution on every deposit (${(pod.feeBufferContributedUsd || 0).toFixed(2)} so far){(pod.contingencyBufferInitialUsd || 0) > 0 ? ` plus the MutualPool Welcome Match ($${(pod.contingencyBufferInitialUsd || 0).toFixed(2)})` : ''}. It covers a member's missed deposit so the payout schedule holds. When the pod completes, unused contributions are refunded to members in proportion to the deposits they made.
                  </p>
                </div>
              </div>
              <div className="text-[10px] font-semibold text-emerald-800 shrink-0 bg-white/80 backdrop-blur-xs px-2.5 py-1 rounded-lg border border-emerald-200">
                Non-Withdrawable Pod Reserve
              </div>
            </div>
          )}

          {/* Autonomous AI Custodian & System Deposits Escrow Banner */}
          {!isDirectPay && pod.stewardshipMode === 'AUTONOMOUS_AI' && (
            <div className="p-4 bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 text-white rounded-xl shadow-md border border-purple-400/30 text-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start sm:items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-purple-500/20 border border-purple-400/40 flex items-center justify-center shrink-0">
                    <Bot className="w-5 h-5 text-purple-300" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-sm text-purple-200">
                        🤖 Autonomous AI Custodian Active
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-500 text-slate-950 uppercase tracking-wider">
                        100% Platform Protected
                      </span>
                    </div>
                    <p className="text-[11px] text-purple-200/80 leading-relaxed mt-0.5">
                      Pod stewardship has autonomously transferred to <strong>Lainie (Autonomous System Custodian)</strong>. All weekly deposits and rotation payouts are seamlessly funded and backstopped by the <strong>System Deposits Escrow Account</strong> with zero extra burden on members.
                    </p>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSystemEscrowDeposit}
                    disabled={injectingEscrow}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    <span>{injectingEscrow ? 'Disbursing...' : `Disburse System Escrow Deposit ($${pod.depositTier})`}</span>
                  </button>
                </div>
              </div>

              <div className="pt-2.5 border-t border-purple-500/20 flex items-center justify-between flex-wrap gap-2 text-[11px] text-purple-300">
                <div className="flex items-center gap-4">
                  <span>Custodian: <strong>{pod.stewardName || '🤖 Lainie AI'}</strong></span>
                  <span>Escrow Liquidity Advanced: <strong>${(pod.systemEscrowDrawnUsd || 0).toFixed(2)}</strong></span>
                </div>
                <div className="text-[10px] text-purple-200/70 font-mono">
                  Autonomous Protocol v2.0 • Zero Governance Burden
                </div>
              </div>
            </div>
          )}

          {/* Partner Ad Campaign Status Banner (hidden for members with no fleet) */}
          {pod.campaignAgreement && hasFleet(currentUser.platform) && (
            <div className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs ${
              pod.campaignAgreement.optedIn
                ? 'bg-gradient-to-r from-blue-50 via-indigo-50 to-blue-50 border-blue-200 text-blue-950'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}>
              <div className="flex items-start sm:items-center gap-2.5">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold shrink-0 ${
                  pod.campaignAgreement.optedIn ? 'bg-[#005FB8] text-white' : 'bg-slate-200 text-slate-600'
                }`}>
                  <Shirt className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2 font-bold text-slate-900 text-xs sm:text-sm flex-wrap">
                    <span>
                      {pod.campaignAgreement.optedIn 
                        ? '🎯 Partner Brand Advertising Campaign: Active' 
                        : 'Standard Pod Savings (Partner Ad Campaign: Opted Out)'}
                    </span>
                    {pod.campaignAgreement.optedIn && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-600 text-white uppercase tracking-wider">
                        Free Drip & Daily Pay
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed mt-0.5">
                    {pod.campaignAgreement.optedIn
                      ? `Signed by Pod Creator ${pod.campaignAgreement.signerFullName} on ${new Date(pod.campaignAgreement.signedAt).toLocaleDateString()}. Campaign shirts & gear dispatched to members for daily route earnings.`
                      : `Pod Creator opted out of brand partner campaign. Operating strictly as mutual savings circle.`}
                  </p>
                </div>
              </div>

              {isCreator && (
                <button
                  type="button"
                  onClick={() => setShowCampaignAgreementModal(true)}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-[11px] font-bold shrink-0 cursor-pointer shadow-2xs self-start sm:self-auto"
                >
                  View Agreement Details
                </button>
              )}
            </div>
          )}

          {/* Capacity & Dynamic Payout Explanation Banner */}
          <div className="p-3 bg-blue-50/80 border border-blue-200/90 rounded-lg text-xs text-blue-950 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-[#005FB8]">
              <Users className="w-4 h-4 text-[#005FB8]" />
              <span>How Member Capacity & Dynamic Weekly Payouts Work</span>
            </div>
            <p className="text-[11.5px] leading-relaxed text-[#374151]">
              {isDirectPay ? <>Each week one member is paid <strong>${pod.depositTier}</strong> by each of the others. With {memberCount} member{memberCount === 1 ? '' : 's'}, a payout is <strong>${currentActivePool.toLocaleString()}</strong> before MutualPool&apos;s 10% fee. If the pod fills to {pod.sizeTier}, it is <strong>${fullCapacityTarget.toLocaleString()}</strong>. More members also means more weeks.</> : <>Weekly payouts in Mutual Savings Pods are directly funded by active participating members. Currently, <strong>{memberCount} participating member{memberCount === 1 ? '' : 's'}</strong> contribute <strong>${pod.depositTier}/wk</strong> each, making the active weekly payout pool <strong>${currentActivePool.toLocaleString()}</strong> per rotation turn. As new members join, weekly payouts automatically scale up to the maximum capacity target of <strong>${fullCapacityTarget.toLocaleString()}</strong> ({pod.sizeTier} members).</>}
            </p>
          </div>

          {activeTab === 'payments' && isDirectPay && (
            <DirectPayPanel pod={pod} currentUser={currentUser} onLoaded={onDirectView} />
          )}

          {/* TAB 1: FIXED ROTATION LIST */}
          {activeTab === 'rotation' && (
            <div className="space-y-3">
            <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 text-xs text-[#4B5563] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 mb-2">
              <div>
                <span className="text-[#111827]">
                  <strong>Permanent Fixed Order:</strong> Set once at pod lock via cryptographic shuffle. Re-randomization is strictly forbidden.
                  {' '}{pod.creatorPoolId ? t('podCreator.orderRule' as any) : <>The first {pod.earlySlotCount ?? Math.floor(pod.members.length / 2)} slot{(pod.earlySlotCount ?? Math.floor(pod.members.length / 2)) === 1 ? '' : 's'} go to the members with the longest track record (completed pods, then 90+ days on MutualPool); newer members take later slots.</>}
                </span>
                <div className="text-[10px] text-[#005FB8] font-medium mt-1 flex items-center gap-1.5">
                  <Users className="w-3 h-3 text-[#005FB8]" />
                  <span>
                    Network Lineage: Pod Creator ({pod.creatorName}) • {pod.members.filter(m => m.invitedByUserId && m.invitedByUserId !== pod.createdBy).length} Friends of Friends referrals joined
                  </span>
                </div>
              </div>
              {pod.status === 'ACTIVE' && isMember && !isDirectPay && (
                <button
                  type="button"
                  onClick={handleDeposit}
                  disabled={depositing}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs transition-colors shrink-0 flex items-center gap-1 shadow-xs"
                >
                  <DollarSign className="w-3.5 h-3.5" />
                  <span>Deposit ${pod.depositTier} This Week</span>
                </button>
              )}
            </div>

            {pod.members.map((member) => {
              const isCurrentTurn = pod.status === 'ACTIVE' && member.rotationIndex === currentRecipientIndex;
              const isCurrentUserMember = member.userId === currentUser.id;
              const isPodCreator = member.userId === pod.createdBy;
              const activeHostRewardUserId = pod.hostRewardRecipientUserId || pod.createdBy;
              const isHostRewardBeneficiary = member.userId === activeHostRewardUserId;
              const isTransferredBeneficiary = isHostRewardBeneficiary && !isPodCreator;

              return (
                <div
                  key={member.id}
                  className={`p-3 rounded-lg border transition-all flex items-center justify-between gap-3 text-xs ${
                    isCurrentTurn
                      ? 'bg-emerald-50 border-emerald-300 shadow-sm'
                      : isCurrentUserMember
                      ? 'bg-blue-50 border-blue-200'
                      : 'bg-white border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`w-7 h-7 rounded font-mono font-bold text-xs flex items-center justify-center shrink-0 ${
                      isCurrentTurn ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'
                    }`}>
                      #{member.rotationIndex + 1}
                    </span>

                    <img
                      src={avatarUrlFor(member.displayName, member.avatarUrl)}
                      alt={member.displayName}
                      className="w-8 h-8 rounded-full object-cover ring-1 ring-gray-300 shrink-0"
                    />

                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#111827] text-sm">{member.displayName}</span>
                        {pod.creatorPoolId && member.userId === pod.creatorId && (
                          <span title={t('podCreator.lastBadgeHelp' as any, { name: pod.creatorName })} className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-bold border border-purple-200 flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3 text-purple-700" />
                            {t('podCreator.lastBadge' as any)}
                          </span>
                        )}
                        {isDirectPay && directRecords[member.userId] && directRecords[member.userId].total > 0 && (
                          <span
                            title="Direct Pay payments confirmed on time, across all their pods"
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${directRecords[member.userId].late > 0 ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'}`}
                          >
                            On time {directRecords[member.userId].onTime}/{directRecords[member.userId].total}
                          </span>
                        )}
                        {isPodCreator && isDirectPay && (
                          <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-bold border border-purple-200 flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3 text-purple-700" />
                            <span>POD CREATOR</span>
                          </span>
                        )}
                        {isPodCreator && !isDirectPay && (
                          <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-bold border border-purple-200 flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3 text-purple-700" />
                            <span>
                              POD CREATOR
                              {isHostRewardBeneficiary
                                ? ` (3% Host Reward: +$${(pod.creatorStewardshipEarningsUsd || 0).toFixed(2)})`
                                : ' (Swapped Spot • 3% Reward Transferred)'}
                            </span>
                          </span>
                        )}
                        {isTransferredBeneficiary && !isDirectPay && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold border border-emerald-300 flex items-center gap-1">
                            <Sparkles className="w-3 h-3 text-emerald-600" />
                            <span>
                              3% HOST REWARD BENEFICIARY (+${(pod.creatorStewardshipEarningsUsd || 0).toFixed(2)})
                            </span>
                          </span>
                        )}
                        {isCurrentUserMember && (
                          <span className="px-2 py-0.5 rounded-full bg-blue-100 text-[#005FB8] text-[10px] font-semibold">
                            YOU
                          </span>
                        )}
                        {member.delinquencyStatus === 'DELINQUENT' && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold border border-rose-200 animate-pulse">
                            MISSED DEPOSIT ($+{pod.depositTier})
                          </span>
                        )}
                        {member.delinquencyStatus === 'GRACE_PERIOD' && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold border border-amber-200">
                            GRACE PERIOD
                          </span>
                        )}
                        {isCurrentTurn && (
                          <span className="px-2 py-0.5 rounded-full bg-green-100 text-green-800 text-[10px] font-bold animate-pulse">
                            THIS WEEK'S RECIPIENT
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-[#6B7280]">
                        <span>{hasFleet(member.platform) ? `${member.platform} • ` : ''}Joined {new Date(member.joinedAt).toLocaleDateString()}</span>
                        {member.invitedByName && !isPodCreator && (
                          <span className="text-[10px] text-[#005FB8] font-medium bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">
                            Invited by {member.invitedByName} {member.invitedByUserId === pod.createdBy ? '(1st Degree)' : '(Friend of Friend)'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {(member.delinquencyStatus === 'DELINQUENT' || member.delinquencyStatus === 'GRACE_PERIOD') && (isCreator || isCurrentUserMember || currentUser.isAdmin || currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'POD_ADMIN' || currentUser.role === 'Admin') && (
                      <button
                        type="button"
                        onClick={() => handleRecoverMissedDeposit(member.userId, member.displayName)}
                        disabled={recoveringMemberId === member.userId}
                        className="px-2 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] shadow-2xs cursor-pointer flex items-center gap-1 transition-colors disabled:opacity-50"
                        title="Deduct deposit from member account balance. If balance is insufficient, Welcome Match covers remainder and member is removed & pod is publicly listed."
                      >
                        {recoveringMemberId === member.userId ? 'Deducting...' : '⚡ Auto-Deduct / WM Fallback'}
                      </button>
                    )}

                    {!isCurrentUserMember && (
                      <button
                        type="button"
                        onClick={() => startDirectChat({
                          id: member.userId,
                          displayName: member.displayName,
                          avatarUrl: member.avatarUrl,
                          platform: member.platform,
                        })}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-[#005FB8] border border-slate-200 hover:border-blue-300 transition-colors shadow-2xs cursor-pointer flex items-center gap-1 text-[11px] font-semibold"
                        title={`Send direct message to ${member.displayName}`}
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Message</span>
                      </button>
                    )}

                    {member.agreementSignedAt ? (
                      <span className="px-2 py-1 rounded bg-green-50 text-green-700 text-[10px] font-mono border border-green-200 flex items-center gap-1 font-semibold">
                        <CheckCircle2 className="w-3 h-3 text-green-600" />
                        Signed
                      </span>
                    ) : (
                      <span className="px-2 py-1 rounded bg-amber-50 text-amber-700 text-[10px] font-mono border border-amber-200">
                        Unsigned
                      </span>
                    )}

                    {member.hasReceivedPayout ? (
                      <span className="px-2.5 py-1 rounded bg-blue-50 text-[#005FB8] font-bold text-[10px] border border-blue-200">
                        Paid Out Wk {member.payoutCycleWeek}
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded bg-gray-100 text-gray-600 font-mono text-[10px] border border-gray-200">
                        Pending
                      </span>
                    )}
                  </div>
                </div>
              );
            })}

            {pod.creatorPoolId && (pod.heldSlots || []).map(slot => (
              <div key={`open_${slot.rotationIndex}`} className="p-3 rounded-lg border border-dashed border-blue-300 bg-blue-50/40 flex items-center gap-3 text-xs">
                <span className="w-7 h-7 rounded font-mono font-bold text-xs flex items-center justify-center shrink-0 bg-blue-100 text-[#005FB8]">#{slot.rotationIndex + 1}</span>
                <span className="text-[#005FB8] font-semibold">{t('podCreator.openSlot' as any, { week: slot.rotationIndex + 1 })}</span>
              </div>
            ))}

            {pod.creatorPoolId && !pod.partnerPool && !pod.members.some(m => m.userId === pod.creatorId) && (
              <div className="p-3 rounded-lg border border-purple-200 bg-purple-50/60 flex items-start gap-3 text-xs">
                <span className="w-7 h-7 rounded font-mono font-bold text-[10px] flex items-center justify-center shrink-0 bg-purple-100 text-purple-800">21</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-[#111827] text-sm">{pod.creatorName}</span>
                    <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-bold border border-purple-200 flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-purple-700" />
                      {t('podCreator.lastBadge' as any)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-purple-900">{t('podCreator.lastBadgeHelp' as any, { name: pod.creatorName })}</p>
                </div>
              </div>
            )}

            {pod.creatorPoolId && pod.status === 'ACTIVE' && isMember && (
              <p className="text-[11px] text-[#005FB8] bg-blue-50 border border-blue-200 rounded-lg p-2.5">{t('podCreator.swapPrompt' as any)}</p>
            )}
          </div>
        )}

        {/* TAB 1b: TRUSTED CIRCLE MANAGEMENT */}
        {activeTab === 'circle' && (
          <div className="space-y-4">
            <TrustedCircleInviter
              invitedContacts={pod.invitedContacts || []}
              inviteCode={pod.inviteCode || ''}
              podId={pod.id}
              podName={pod.name}
              onAddContacts={handleAddContacts}
              currentUser={currentUser}
            />
          </div>
        )}
        {activeTab === 'deposits' && (
          <div className="space-y-4 text-xs">
            {/* Synchronized Platform Settlement Heartbeat (Thursdays 12AM Deposits / Fridays 12AM Payouts) */}
            <PlatformScheduleBanner onRefreshData={onRefreshPod} />

            {/* Option A Rule Explanation Banner */}
            <div className="p-3 bg-slate-900 text-white rounded-xl space-y-1.5 shadow-sm">
              <div className="flex items-center gap-2 font-bold text-amber-400 text-xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Automated Weekly Rotation Settlement Protocol (Option A)</span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-300">
                At the end of each weekly cycle, collected pool funds are transferred to the rotation recipient's <strong>{BALANCE_LABEL}</strong>. Funds stay earmarked there until claimed, and members can withdraw to their linked bank account at any time. <strong>Subsequent rotation cycles never wait, pause, or block for delayed withdrawals.</strong>
              </p>
            </div>

            {/* Payout Earmarked Balance & Bank Withdrawal Control for Current Member */}
            {isMember && (
              <div className="bg-emerald-50/80 p-4 rounded-xl border border-emerald-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-emerald-800 tracking-wider block">
                      Your {BALANCE_LABEL}
                    </span>
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl font-black font-mono text-emerald-900">
                        ${memberBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                      {userMembership?.hasReceivedPayout && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-200 text-emerald-900 font-bold text-[10px]">
                          Payout Earmarked
                        </span>
                      )}
                    </div>
                    {hasLinkedBank ? (
                      <span className="text-[11px] text-emerald-700 block">
                        Payout bank: {currentUser.externalBank.bankName || 'Linked bank'} (••••{currentUser.externalBank.last4})
                      </span>
                    ) : (
                      <span className="text-[11px] text-amber-800 block">
                        No payout bank linked yet.{' '}
                        <button
                          type="button"
                          onClick={() => onOpenBankModal?.()}
                          className="font-bold underline text-[#005FB8] hover:text-[#004C93] cursor-pointer"
                        >
                          Link one in Treasury &amp; payouts
                        </button>
                      </span>
                    )}
                  </div>

                  {hasLinkedBank ? (
                    <button
                      type="button"
                      onClick={handleWithdrawPayout}
                      disabled={withdrawingPayout || memberBalance <= 0}
                      className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs transition-colors flex items-center gap-2 shadow-xs shrink-0"
                    >
                      {withdrawingPayout ? (
                        <span>Starting bank transfer...</span>
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
                          <span>Withdraw ${memberBalance.toFixed(2)} to linked bank</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenBankModal?.()}
                      className="px-4 py-2.5 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-50 text-emerald-900 font-bold text-xs transition-colors flex items-center gap-2 shadow-xs shrink-0 cursor-pointer"
                    >
                      <Building2 className="w-4 h-4" />
                      <span>Link payout bank</span>
                    </button>
                  )}
                </div>

                {userMembership?.payoutStripeTransferId && (
                  <div className="pt-2 border-t border-emerald-200/80 text-[11px] text-emerald-800 flex items-center justify-between font-mono">
                    <span>Payout transfer ref:</span>
                    <span className="font-bold">{userMembership.payoutStripeTransferId}</span>
                  </div>
                )}
              </div>
            )}

            {/* Weekly Cycle Processor Box */}
            <div className="bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-0.5">
                    <h4 className="font-bold text-[#111827] text-sm">Week {pod.currentCycleWeek} Automated Cycle Settlement</h4>
                    <span className="text-[10px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded">
                      10% Payout Fee Tagged
                    </span>
                  </div>
                  <p className="text-[#6B7280] text-xs">Transfers net pool funds to the rotation recipient's balance after the 10% platform payout fee.</p>
                </div>

                <button
                  onClick={handleProcessPayout}
                  disabled={processingPayout || pod.status !== 'ACTIVE'}
                  className="px-4 py-2 rounded-lg bg-slate-100 border border-slate-300 hover:bg-slate-200 disabled:opacity-50 text-slate-900 font-bold text-xs transition-colors flex items-center gap-2 shadow-xs shrink-0 cursor-pointer"
                >
                  {processingPayout ? (
                    <span>Processing Treasury OutboundTransfer...</span>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Execute Week {pod.currentCycleWeek} Payout (${(currentActivePool * 0.90).toFixed(2)} Net)</span>
                    </>
                  )}
                </button>
              </div>

              {/* 10% Payout Fee Calculation Breakdown */}
              <div className="p-3 bg-white border border-gray-200 rounded-lg text-xs space-y-1.5 font-mono">
                <div className="flex justify-between text-gray-700">
                  <span>Collective Pool Amount ({memberCount} Members × ${pod.depositTier}):</span>
                  <span>${currentActivePool}.00</span>
                </div>
                <div className="space-y-0.5">
                  <div className="flex justify-between text-rose-600">
                    <span>10% Platform Payout Service Fee:</span>
                    <span>-${(currentActivePool * FEES.payoutFeeRate).toFixed(2)}</span>
                  </div>
                  {pod.hostType === 'MUTUALPOOL' ? (
                    <div className="text-[10px] text-gray-600 font-sans pl-2 border-l-2 border-[#005FB8]">
                      🏛️ <strong>-${(currentActivePool * FEES.payoutFeeRate).toFixed(2)} (10%)</strong> {t('hosted.feeNote')}
                    </div>
                  ) : pod.stewardshipMode === 'AUTONOMOUS_AI' ? (
                    <div className="text-[10px] text-purple-700 font-sans pl-2 border-l-2 border-purple-300">
                      🤖 <strong>100% (-${(currentActivePool * FEES.payoutFeeRate).toFixed(2)})</strong> directed to System Escrow & Platform Reserves (Autonomous Custodian Active)
                    </div>
                  ) : (
                    <div className="text-[10px] text-gray-600 font-sans pl-2 border-l-2 border-emerald-400 space-y-0.5">
                      <div className="text-emerald-700 font-semibold">
                        🎉 <strong>+${(currentActivePool * FEES.hostRewardRate).toFixed(2)} (3%)</strong> Host Stewardship Reward to {pod.hostRewardRecipientName || pod.creatorName}
                        {pod.hostRewardRecipientUserId && pod.hostRewardRecipientUserId !== pod.createdBy && (
                          <span className="text-[10px] text-emerald-800 font-normal ml-1">
                            (Transferred via Creator spot swap)
                          </span>
                        )}
                      </div>
                      <div className="text-gray-500">
                        🏛️ <strong>-${(currentActivePool * (FEES.payoutFeeRate - FEES.hostRewardRate)).toFixed(2)} (7%)</strong> Platform Treasury & Network Reserves
                      </div>
                    </div>
                  )}
                </div>
                <div className="flex justify-between font-bold text-emerald-700 pt-1.5 border-t border-gray-100 text-sm">
                  <span>Net Total Paid to User ({currentRecipientMember?.displayName || 'Recipient'}):</span>
                  <span>${(currentActivePool * 0.90).toFixed(2)}</span>
                </div>
              </div>

              <div className="pt-2 border-t border-gray-200 text-[#6B7280] flex items-center justify-between text-[11.5px]">
                <div>
                  <span>Current Recipient: </span>
                  <strong className="text-[#005FB8]">
                    {currentRecipientMember ? currentRecipientMember.displayName : 'N/A'}
                  </strong>
                  <span> (Lump-Sum Payout #{currentRecipientIndex + 1})</span>
                </div>
                <span className="font-mono text-emerald-600 font-bold">
                  Collected: ${pod.currentWeeklyCollected} / ${currentActivePool}
                </span>
              </div>
            </div>

            {/* Weekly Deposit Instructions Card */}
            <div className="bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0] space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-[#111827] text-xs">Submit Weekly Contribution</h4>
                <span className="text-[10px] font-semibold text-[#005FB8] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                  5% Platform Fee Tagged
                </span>
              </div>
              <p className="text-[#6B7280] text-xs">
                Contributions transfer directly from your linked external bank into this pod's Treasury Holding Account <code className="text-[#005FB8] font-mono bg-blue-50 px-1 py-0.5 rounded">{pod.holdingFinAccountId}</code>.
              </p>
              
              <div className="p-3 bg-white border border-gray-200 rounded-lg text-xs space-y-1 font-mono">
                <div className="flex justify-between text-gray-700">
                  <span>Base Contribution Deposit:</span>
                  <span>${pod.depositTier}.00</span>
                </div>
                <div className="flex justify-between text-[#005FB8]">
                  <span>Refundable pod buffer (5%):</span>
                  <span>+${(pod.depositTier * FEES.depositFeeRate).toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-bold text-[#111827] pt-1 border-t border-gray-100">
                  <span>Total Total Payment Charged:</span>
                  <span>${(pod.depositTier * (1 + FEES.depositFeeRate)).toFixed(2)}</span>
                </div>
              </div>

              {isMember && (
                <button
                  type="button"
                  onClick={handleDeposit}
                  disabled={depositing}
                  className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs transition-colors flex items-center gap-2 shadow-xs cursor-pointer"
                >
                  <DollarSign className="w-4 h-4" />
                  <span>Submit ${(pod.depositTier * (1 + FEES.depositFeeRate)).toFixed(2)} Weekly Contribution</span>
                </button>
              )}
            </div>

            {/* Pod Deposit & Payout Activity Ledger */}
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-[#111827] text-xs flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[#005FB8]" />
                  <span>{t('audit.podLedgerTitle', { count: podLogs.length })}</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setActiveTab('activity')}
                  className="text-xs text-[#005FB8] hover:underline font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span>Open Full Activity Feed</span>
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>

              <ActivityFeed
                pod={pod}
                currentUser={currentUser}
                allUsers={allUsers}
                auditLogs={podLogs}
                onRefresh={onRefreshPod}
              />
            </div>
          </div>
        )}

        {/* TAB: ACTIVITY FEED */}
        {activeTab === 'activity' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-[#005FB8]" />
                  <span>Pod Activity Feed</span>
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chronological timeline of member deposits, rotational payouts, and delinquency status changes.
                </p>
              </div>
            </div>

            <ActivityFeed
              pod={pod}
              currentUser={currentUser}
              allUsers={allUsers}
              auditLogs={podLogs}
              onRefresh={onRefreshPod}
            />
          </div>
        )}

        {/* TAB 3: EMERGENCY REPRIORITIZATION & VOLUNTARY SWAPS */}
        {activeTab === 'reprioritize' && (
          <div className="space-y-5 text-xs">
            
            {/* Voluntary Slot Swap Box */}
            {isMember && userMembership && !userMembership.hasReceivedPayout && (
              <div className="bg-[#F8FAFC] p-4 rounded-lg border border-[#E2E8F0] space-y-3">
                <div className="flex items-center gap-2 text-[#005FB8] font-bold">
                  <ArrowRightLeft className="w-4 h-4" />
                  <span>Voluntary Rotation Slot Swap</span>
                </div>
                <p className="text-[#6B7280]">
                  Swap rotation queue positions with another consenting pod member. Both positions will update instantly and be recorded in the audit log.
                </p>
                {pod.creatorPoolId ? (
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-2.5 text-[11px] text-[#005FB8] flex items-start gap-2">
                    <Sparkles className="w-4 h-4 text-[#005FB8] shrink-0 mt-0.5" />
                    <span>{t('podCreator.swapPrompt' as any)}</span>
                  </div>
                ) : pod.hostType === 'MUTUALPOOL' ? null : pod.createdBy === currentUser.id ? (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-[11px] text-amber-900 flex items-start gap-2">
                    <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Pod Creator Policy:</strong> As pod creator, you are entitled to switch spots with any member for an early payout. When you switch spots, the <strong>3% weekly Host Stewardship Reward</strong> on all teammate payouts will be transferred to whomever you switch spots with.
                    </span>
                  </div>
                ) : (
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-2.5 text-[11px] text-[#005FB8] flex items-start gap-2">
                    <Sparkles className="w-4 h-4 text-[#005FB8] shrink-0 mt-0.5" />
                    <span>
                      <strong>Creator Spot Swap Perk:</strong> If you trade spots with the Pod Creator ({pod.creatorName}), the Creator's <strong>3% weekly Host Stewardship Reward</strong> will automatically transfer to you once the swap is approved and active!
                    </span>
                  </div>
                )}

                <form onSubmit={handleSwap} className="flex items-center gap-2">
                  <select
                    value={swapTargetUserId}
                    onChange={(e) => setSwapTargetUserId(e.target.value)}
                    className="bg-white border border-gray-300 rounded-lg px-3 py-2 text-xs text-[#111827] flex-1 focus:outline-none focus:border-[#005FB8]"
                  >
                    <option value="">Select Member to Swap With...</option>
                    {pod.members
                      .filter(m => m.userId !== currentUser.id && !m.hasReceivedPayout)
                      .map(m => (
                        <option key={m.userId} value={m.userId}>
                          {m.displayName} (Lump-Sum Payout #{m.rotationIndex + 1})
                        </option>
                      ))}
                  </select>

                  <button
                    type="submit"
                    disabled={swapping || !swapTargetUserId}
                    className="px-4 py-2 rounded-lg bg-slate-100 border border-slate-300 hover:bg-slate-200 disabled:opacity-50 text-slate-900 font-bold text-xs transition-colors shrink-0 shadow-xs"
                  >
                    Execute Swap
                  </button>
                </form>
              </div>
            )}

            {/* Submit Emergency Reprioritization Request */}
            {isMember && (
              <div className="bg-[#F8FAFC] p-4 rounded-lg border border-[#E2E8F0] space-y-3">
                <div className="flex items-center gap-2 text-amber-700 font-bold">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Submit Emergency Reprioritization Request</span>
                </div>
                <p className="text-[#6B7280]">
                  Experiencing hardship (e.g. vehicle repair)? Request early advancement. Requires a pod vote meeting 50%+1 quorum ({Math.floor(memberCount / 2) + 1} votes).
                </p>

                <form onSubmit={handleSubmitReprioritize} className="space-y-3">
                  <textarea
                    rows={2}
                    required
                    value={reasonInput}
                    onChange={(e) => setReasonInput(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-3 text-xs text-[#111827] focus:outline-none focus:border-[#005FB8]"
                    placeholder="State reason for emergency reprioritization request..."
                  />

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submittingReason || !reasonInput}
                      className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold text-xs transition-colors shadow-xs"
                    >
                      Submit Hardship Request
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: FINANCIAL HARDSHIP FUND */}
        {activeTab === 'hardship' && (
          <div className="space-y-5 text-xs text-[#111827]">
            {/* Hardship Overview Header */}
            <div className="bg-gradient-to-r from-blue-900 to-[#005FB8] text-white p-4 sm:p-5 rounded-xl space-y-3 shadow-sm">
              <div className="flex items-center gap-2">
                <HeartHandshake className="w-5 h-5 text-blue-200" />
                <h4 className="font-bold text-sm">Financial Hardship Fund Assistance</h4>
              </div>
              <p className="text-blue-100 text-xs leading-relaxed">
                We understand gig workers can face unexpected vehicle repairs or financial strain. If you struggle to make your weekly deposit, you can request a <strong>Financial Hardship Fund</strong> disbursed on your behalf equal to your deposit tier (<strong>${pod.depositTier}.00</strong>).
              </p>
              
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 text-[11px] font-mono border-t border-blue-400/40">
                <div className="bg-white/10 p-2 rounded border border-white/10">
                  <span className="text-blue-200 block text-[10px] uppercase">Disbursed Amount</span>
                  <span className="font-bold text-white">${pod.depositTier}.00 Covered</span>
                </div>
                <div className="bg-white/10 p-2 rounded border border-white/10">
                  <span className="text-blue-200 block text-[10px] uppercase">Service Fee Tagged</span>
                  <span className="font-bold text-amber-200">+7% (${(pod.depositTier * FEES.hardshipRepaymentFeeRate).toFixed(2)})</span>
                </div>
                <div className="bg-white/10 p-2 rounded border border-white/10">
                  <span className="text-blue-200 block text-[10px] uppercase">Frequency Limit</span>
                  <span className="font-bold text-emerald-300">1x Every 4 Months</span>
                </div>
              </div>
            </div>

            {/* Section 1: For Members - Request Button / Status */}
            {isMember && (
              <div className="bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0] space-y-3">
                <div className="flex items-center justify-between">
                  <h5 className="font-bold text-[#111827]">Submit Hardship Request</h5>
                  <span className="text-[10px] bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded font-mono font-bold">
                    Reviewed by MutualPool
                  </span>
                </div>

                {currentUser.isHardshipInactive ? (
                  <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg space-y-2">
                    <div className="flex items-center gap-2 font-bold text-amber-900">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      <span>Your Account is Currently INACTIVE / ON HOLD</span>
                    </div>
                    <p className="text-amber-800 text-[11.5px]">
                      A Financial Hardship Fund deposit was disbursed on your behalf. Your account is on hold and placed on pause for future pool participation.
                    </p>
                    <div className="flex items-center justify-between pt-2 border-t border-amber-200 text-xs font-mono font-bold text-amber-950">
                      <span>Payoff Required (Deposit + 7% Fee):</span>
                      <span>${(currentUser.hardshipOwedUsd || (pod.depositTier * (1 + FEES.hardshipRepaymentFeeRate))).toFixed(2)}</span>
                    </div>
                    <button
                      onClick={() => {
                        const activeReq = hardshipRequests.find(r => r.userId === currentUser.id && r.status === 'APPROVED');
                        if (activeReq) handleRepayHardship(activeReq.id);
                      }}
                      disabled={repayingHardship}
                      className="w-full mt-2 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                    >
                      <DollarSign className="w-4 h-4" />
                      <span>{repayingHardship ? 'Processing Repayment...' : `Pay $${(currentUser.hardshipOwedUsd || (pod.depositTier * (1 + FEES.hardshipRepaymentFeeRate))).toFixed(2)} & Reactivate Account`}</span>
                    </button>
                  </div>
                ) : showHardshipForm ? (
                  <form onSubmit={handleRequestHardship} className="space-y-3 bg-white p-3 rounded-lg border border-gray-200">
                    <div>
                      <label className="block font-bold text-xs text-gray-700 mb-1">
                        Reason for Financial Hardship Fund Request:
                      </label>
                      <textarea
                        value={hardshipReason}
                        onChange={(e) => setHardshipReason(e.target.value)}
                        placeholder="Brief description of unexpected expense or earnings dip (e.g. car repair, medical expense)..."
                        rows={2}
                        required
                        className="w-full p-2 border border-gray-300 rounded-lg text-xs focus:outline-none focus:border-[#005FB8]"
                      />
                    </div>
                    <div className="p-2 bg-blue-50 border border-blue-200 rounded text-[11px] text-blue-900 space-y-1 font-mono">
                      <div>• Policy: Eligible after 3 months (90 days) of pod membership</div>
                      <div>• Frequency: Subsequent requests allowed every 4 months once account is paid up</div>
                      <div>• Deposit Funded: ${pod.depositTier}.00</div>
                      <div>• 7% Fee Added on Payoff: +${(pod.depositTier * FEES.hardshipRepaymentFeeRate).toFixed(2)} (${(pod.depositTier * (1 + FEES.hardshipRepaymentFeeRate)).toFixed(2)} total)</div>
                      <div>• Account Status: Set to INACTIVE / HOLD once approved by MutualPool, until paid off</div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowHardshipForm(false)}
                        className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-lg text-xs"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={submittingHardship}
                        className="px-4 py-1.5 bg-slate-100 border border-slate-300 hover:bg-slate-200 text-slate-900 font-bold rounded-lg text-xs transition-colors flex items-center gap-1.5"
                      >
                        <HeartHandshake className="w-4 h-4" />
                        <span>{submittingHardship ? 'Submitting...' : 'Confirm & Request Hardship Fund'}</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-[#F8FAFC] p-3.5 rounded-xl border border-[#E2E8F0]">
                    <div>
                      <span className="font-bold text-xs text-[#111827] block">
                        Need Help Covering This Week's ${pod.depositTier}.00 Deposit?
                      </span>
                      <span className="text-[11px] text-[#6B7280]">
                        Request a hardship fund. If approved by MutualPool, ${pod.depositTier}.00 is deposited into the pool. Payoff is ${(pod.depositTier * (1 + FEES.hardshipRepaymentFeeRate)).toFixed(2)}.
                      </span>
                    </div>
                    <button
                      onClick={() => setShowHardshipForm(true)}
                      className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg text-xs transition-colors flex items-center gap-1.5 shrink-0 shadow-xs cursor-pointer"
                    >
                      <HeartHandshake className="w-4 h-4" />
                      <span>Request Hardship Fund</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Section 2: Pending requests (read-only for creators; MutualPool admins decide in Admin Ops) */}
            {isCreator && (
              <div className="bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0] space-y-3">
                <div className="flex items-center justify-between">
                  <h5 className="font-bold text-[#111827]">
                    Pending Hardship Requests ({hardshipRequests.filter(r => r.podId === pod.id && r.status === 'PENDING').length})
                  </h5>
                  <span className="text-[10px] text-[#005FB8] font-mono font-bold">Reviewed by MutualPool</span>
                </div>

                {hardshipRequests.filter(r => r.podId === pod.id && r.status === 'PENDING').length === 0 ? (
                  <div className="p-4 bg-white border border-gray-200 rounded-lg text-center text-xs text-gray-500">
                    No pending Financial Hardship Fund requests for this pod.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {hardshipRequests.filter(r => r.podId === pod.id && r.status === 'PENDING').map((req) => (
                      <div key={req.id} className="p-3 bg-white border border-rose-200 rounded-lg shadow-2xs space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-bold text-xs text-[#111827] flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-[#005FB8]" />
                            <span>{req.userName}</span>
                          </div>
                          <span className="text-[10px] bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded font-mono font-bold">
                            Requested ${req.depositAmount}.00 Deposit
                          </span>
                        </div>

                        <p className="text-xs text-gray-600 bg-gray-50 p-2 rounded italic">
                          "{req.reason}"
                        </p>

                        <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-[11px] text-gray-500 font-mono">
                          <span>Payoff with 7% fee: ${req.totalPayoffAmount.toFixed(2)}</span>
                          <span>Requested {new Date(req.requestedAt).toLocaleDateString()}</span>
                        </div>

                        <div className="w-full py-2 bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[11px] rounded-lg text-center">
                          Awaiting MutualPool review. You'll be notified of the decision.
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Section 3: Hardship Request History for Pod */}
            <div className="bg-white p-4 rounded-xl border border-gray-200 space-y-3">
              <h5 className="font-bold text-xs text-[#111827]">Hardship Fund Activity Log for Pod</h5>
              {hardshipRequests.filter(r => r.podId === pod.id).length === 0 ? (
                <p className="text-xs text-gray-500">No hardship activity recorded for this pod yet.</p>
              ) : (
                <div className="space-y-2">
                  {hardshipRequests.filter(r => r.podId === pod.id).map((req) => (
                    <div key={req.id} className="p-2.5 bg-gray-50 rounded-lg border border-gray-200 text-xs flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#111827]">{req.userName}</span>
                        <span className="text-gray-500 text-[11px] ml-1">
                          — ${req.depositAmount}.00 deposit disbursed ({req.status})
                        </span>
                      </div>
                      <span className={`px-2 py-0.5 text-[10px] font-bold rounded font-mono ${
                        req.status === 'APPROVED' ? 'bg-amber-100 text-amber-800' :
                        req.status === 'PAID_OFF' ? 'bg-emerald-100 text-emerald-800' :
                        req.status === 'PENDING' ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-700'
                      }`}>
                        {req.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        </div>
      </div>

      {/* Partner Ad Campaign Agreement Modal for Creator */}
      {showCampaignAgreementModal && (
        <CampaignAdAgreementModal
          isOpen={showCampaignAgreementModal}
          onClose={() => setShowCampaignAgreementModal(false)}
          pod={pod}
          currentUser={currentUser}
          onConfirmOptIn={handleConfirmCampaignOptIn}
          onConfirmOptOut={handleConfirmCampaignOptOut}
          isSubmitting={submittingAgreement}
        />
      )}

      {/* Share Pod Invite Modal */}
      {showShareModal && (
        <div className="fixed inset-0 z-60 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white border border-[#DDE1E6] rounded-2xl max-w-lg w-full p-6 shadow-2xl relative space-y-5 text-[#111827]">
            {/* Modal Header */}
            <div className="flex items-start justify-between pb-3 border-b border-gray-100">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                  <Share2 className="w-4 h-4" />
                  <span>Invite Friends & Fellow Couriers</span>
                </div>
                <h3 className="text-lg font-bold text-gray-900">
                  Share Pod Invite
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Pod Summary Card */}
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-gray-900">{pod.name}</span>
                <span className="font-mono text-xs font-bold text-[#005FB8] bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                  ${pod.depositTier}/wk
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-500 font-medium">
                <span>{pod.podType === 'TRUSTED_CIRCLE' ? 'Trusted Circle' : 'Open Pod'}</span>
                <span aria-hidden="true">·</span>
                <span>{pod.members.length}/{pod.sizeTier} Members</span>
                <span aria-hidden="true">·</span>
                <span>{pod.category}</span>
              </div>
              {pod.podType === 'TRUSTED_CIRCLE' && pod.inviteCode && (
                <div className="pt-2 flex items-center justify-between border-t border-slate-200/70 text-xs">
                  <span className="text-gray-600 font-medium">Private Invite Code:</span>
                  <div className="flex items-center gap-1.5">
                    <code className="font-mono font-bold text-blue-700 bg-white px-2 py-0.5 rounded border border-blue-300 tracking-wider">
                      {pod.inviteCode}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="p-1 text-gray-500 hover:text-blue-600 cursor-pointer"
                      title="Copy Invite Code"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Share Channel Buttons */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-gray-700 block">
                Share via Messaging Apps
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* WhatsApp */}
                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent(getShareMessage())}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-white flex flex-col items-center justify-center gap-1.5 text-xs font-bold transition-transform hover:-translate-y-0.5 shadow-xs cursor-pointer text-center"
                >
                  <MessageCircle className="w-5 h-5" />
                  <span>WhatsApp</span>
                </a>

                {/* SMS / Text */}
                <a
                  href={`sms:?&body=${encodeURIComponent(getShareMessage())}`}
                  className="p-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white flex flex-col items-center justify-center gap-1.5 text-xs font-bold transition-transform hover:-translate-y-0.5 shadow-xs cursor-pointer text-center"
                >
                  <Send className="w-5 h-5" />
                  <span>SMS / Text</span>
                </a>

                {/* Telegram */}
                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(getPodDeepLink())}&text=${encodeURIComponent(`Join our mutual savings pool "${pod.name}" on MutualPool ($${pod.depositTier}/wk)!`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-xl bg-[#229ED9] hover:bg-[#1f8fc4] text-white flex flex-col items-center justify-center gap-1.5 text-xs font-bold transition-transform hover:-translate-y-0.5 shadow-xs cursor-pointer text-center"
                >
                  <ExternalLink className="w-5 h-5" />
                  <span>Telegram</span>
                </a>
              </div>
            </div>

            {/* Copy Deep Link Bar */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700 block">
                Direct Pod Deep Link
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={getPodDeepLink()}
                  onClick={(e) => (e.target as HTMLInputElement).select()}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono text-gray-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className={`px-3.5 py-2 rounded-lg font-bold text-xs flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer shadow-xs ${
                    copiedLink
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 border border-slate-300 hover:bg-slate-200 text-slate-900'
                  }`}
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Copied!' : 'Copy Link'}</span>
                </button>
              </div>
              <p className="text-[11px] text-gray-500">
                Anyone with this link will land directly on this pod details page to review and join.
              </p>
            </div>

            {/* Native Device Share Sheet (Mobile / Tablet) */}
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
              <div className="pt-1 border-t border-gray-100">
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="w-full py-2.5 px-4 rounded-xl border border-gray-300 hover:bg-gray-50 text-gray-700 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Share2 className="w-4 h-4 text-[#005FB8]" />
                  <span>Open System Share Sheet (More Apps)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
