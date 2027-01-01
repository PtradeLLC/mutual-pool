import React, { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { campaignActionMessage, type CampaignAction } from './lib/campaignLifecycle';
import { lazyWithReload } from './lib/lazyWithReload';
import { User, Pod, mergePodObjects, isDemoPod, AdCampaign, CourierCampaignParticipation, CampaignShiftLog, ActiveShiftSession, calculateAccountAgeDays, UserRole, isAdminUser, isAdvertiserUser, isCourierUser, isAdvertiserOrAdmin, PodDetailTab } from './types';
import { Header } from './components/Header';
import { AuthModal } from './components/AuthModal';
import { FDICNoticeBanner } from './components/FDICNoticeBanner';
import { PlatformScheduleBanner } from './components/PlatformScheduleBanner';
import { PodCard } from './components/PodCard';
import { SwipeablePodContainer } from './components/SwipeablePodContainer';
import { WeeklySavingsChart } from './components/WeeklySavingsChart';
import { UpcomingPayments } from './components/UpcomingPayments';
import { DirectPayOverview } from './components/DirectPayOverview';
import { PWAInstallPrompt } from './components/PWAInstallPrompt';
import { HardshipRequestModal } from './components/HardshipRequestModal';
import { VoiceAgent } from './components/VoiceAgent';
import { useToast } from './context/ToastContext';
import { ChatProvider } from './context/ChatContext';
import { ChatDrawer } from './components/Chat/ChatDrawer';
import { ChatButton } from './components/Chat/ChatButton';

const LandingPage = lazyWithReload(() => import('./components/LandingPage').then((module) => ({ default: module.LandingPage })));
const PodDetailModal = lazyWithReload(() => import('./components/PodDetailModal').then((module) => ({ default: module.PodDetailModal })));
const FinancialAwarenessModal = lazyWithReload(() => import('./components/FinancialAwarenessModal').then((module) => ({ default: module.FinancialAwarenessModal })));
const JoinPodModal = lazyWithReload(() => import('./components/JoinPodModal').then((module) => ({ default: module.JoinPodModal })));
const CreatePodModal = lazyWithReload(() => import('./components/CreatePodModal').then((module) => ({ default: module.CreatePodModal })));
const StripeBankModal = lazyWithReload(() => import('./components/StripeBankModal').then((module) => ({ default: module.StripeBankModal })));
const AddFundsModal = lazyWithReload(() => import('./components/AddFundsModal').then((module) => ({ default: module.AddFundsModal })));
const KycVerificationModal = lazyWithReload(() => import('./components/KycVerificationModal').then((module) => ({ default: module.KycVerificationModal })));
const PodAgreementModal = lazyWithReload(() => import('./components/PodAgreementModal').then((module) => ({ default: module.PodAgreementModal })));
const CreatorPoolAgreementModal = lazyWithReload(() => import('./components/CreatorPoolAgreementModal').then((module) => ({ default: module.CreatorPoolAgreementModal })));
import { PerksMarketplace } from './components/PerksMarketplace';
import { AuditLogViewer } from './components/AuditLogViewer';
import { AdminOpsView } from './components/AdminOpsView';
import { SavingsJourneyCard } from './components/SavingsJourneyCard';
import { LegalEntityName } from './components/LegalEntityName';
import { reportHeroConversion } from './lib/heroCampaignClient';
import type { FinancialProfileView } from './lib/financialAwareness';
import { DEFAULT_POD_SIZE } from './types';
import { CampaignsPage } from './components/CampaignsPage';
const EditProfileModal = lazyWithReload(() => import('./components/EditProfileModal').then((module) => ({ default: module.EditProfileModal })));
const PayoutMethodsModal = lazyWithReload(() => import('./components/PayoutMethodsModal').then((module) => ({ default: module.PayoutMethodsModal })));
const AboutUsModal = lazyWithReload(() => import('./components/InfoModals').then((module) => ({ default: module.AboutUsModal })));
const HowItWorksModal = lazyWithReload(() => import('./components/InfoModals').then((module) => ({ default: module.HowItWorksModal })));
const ContactUsModal = lazyWithReload(() => import('./components/InfoModals').then((module) => ({ default: module.ContactUsModal })));
const FaqModal = lazyWithReload(() => import('./components/FaqModal').then((module) => ({ default: module.FaqModal })));
const PrivacyPolicyModal = lazyWithReload(() => import('./components/PrivacyPolicyModal').then((module) => ({ default: module.PrivacyPolicyModal })));
const TermsOfServiceModal = lazyWithReload(() => import('./components/TermsOfServiceModal').then((module) => ({ default: module.TermsOfServiceModal })));
const TermsAcceptanceGate = lazyWithReload(() => import('./components/TermsAcceptanceGate').then((module) => ({ default: module.TermsAcceptanceGate })));
const AdvertiserPage = lazyWithReload(() => import('./components/AdvertiserPage').then((module) => ({ default: module.AdvertiserPage })));
const PartnersPage = lazyWithReload(() => import('./components/PartnersPage').then((module) => ({ default: module.PartnersPage })));
const CreatorsPage = lazyWithReload(() => import('./components/CreatorsPage').then((module) => ({ default: module.CreatorsPage })));
import { FeedbackPrompt, ReportProblemModal } from './components/FeedbackWidgets';
import { setScreen, step as trackStep, askFeedback, openReportProblem, crumb } from './lib/telemetry';
const CreatorJoinPage = lazyWithReload(() => import('./components/CreatorJoinPage').then((module) => ({ default: module.CreatorJoinPage })));
const PartnerJoinPage = lazyWithReload(() => import('./components/PartnerJoinPage').then((module) => ({ default: module.PartnerJoinPage })));
const CreatorDashboard = lazyWithReload(() => import('./components/CreatorDashboard').then((module) => ({ default: module.CreatorDashboard })));

// Creator Pools: /c/<handle> is a creator's permanent link, /creator their dashboard.
const creatorHandleFromPath = (): string | null => {
  if (typeof window === 'undefined') return null;
  const m = window.location.pathname.match(/^\/c\/([A-Za-z0-9_]{3,30})\/?$/);
  return m ? m[1].toLowerCase() : null;
};
// Partner Pools: /p/<handle>?code=... is an organization's private link.
const partnerLinkFromPath = (): { handle: string; code: string } | null => {
  if (typeof window === 'undefined') return null;
  const m = window.location.pathname.match(/^\/p\/([A-Za-z0-9_]{3,30})\/?$/);
  return m ? { handle: m[1].toLowerCase(), code: new URLSearchParams(window.location.search).get('code') || '' } : null;
};
const CreateCampaignModal = lazyWithReload(() => import('./components/CreateCampaignModal').then((module) => ({ default: module.CreateCampaignModal })));
import { onAuthStateChanged, signOut, sendEmailVerification } from 'firebase/auth';
import { SetupGuidePanel } from './components/SetupGuidePanel';
import { rememberReturnPath, takeReturnPath } from './lib/returnPath';
import { buildSetupGuide, type SetupStepId } from './lib/setupGuide';
import { openExternal, isNativeApp, openOnWebsite } from './lib/native';
import { NativeWelcome } from './components/NativeWelcome';
import { registerForPush, unregisterPush } from './lib/nativePush';
import { nativeSignOut } from './lib/nativeAuth';
import { SESSION_LOST_EVENT, resetSessionLostFlag } from './lib/apiClient';
import { auth } from './lib/firebase';
import { 
  seedInitialFirestoreData, 
  subscribeToPods, 
  getPodsFromFirestore,
  savePodToFirestore,
  getUserFromFirestore, 
  saveUserToFirestore,
  subscribeToUser
} from './lib/firestoreService';

import { 
  PlusCircle, ShieldCheck, Building2, Wallet, ArrowRight, 
  Layers, Users, CheckCircle2, AlertCircle, Clock, Sparkles, Lock, Pencil,
  HeartHandshake, DollarSign, AlertTriangle, ExternalLink, HelpCircle,
  Megaphone, BarChart3, Shirt, Shield, QrCode, Scan, X, Landmark, ListChecks
} from 'lucide-react';
import type { CreatePodPrefill } from './components/CreatePodModal';
import { readPendingPodDraft, clearPendingPodDraft } from './lib/pendingPodDraft';
import { hasFleet } from './lib/gigPlatform';

// GET /api/payments/status (src/server/bankRail.ts).
interface BankPaymentsStatus {
  enabled: boolean;
  provider: string | null;
  ready: boolean;
  connected?: boolean;
  astraStatus?: string | null;
  bankName?: string | null;
  bankMask?: string | null;
  needsReconnect?: boolean;
  // Direct Pay (src/server/directPay.ts): members pay each other; nothing to link.
  mode?: 'DIRECT';
  payoutMethods?: Array<{ type: string; label: string; handle: string }>;
  // Direct Pay fees (src/server/directPayFees.ts): billed to a card or bank.
  feesEnabled?: boolean;
  feeBilling?: { kind: 'CARD' | 'BANK'; brand: string | null; bankName: string | null; last4: string | null } | null;
  feesOverdue?: { amountUsd: number; restricted?: boolean } | null;
}
import { useTranslation } from './i18n';
import { fetchWithExponentialBackoff } from './utils/apiRetry';
import { scrollToTabSection } from './utils/navigation';
import { CLIENT_DEMO_MODE } from './lib/demoMode';
import { hasAcceptedCurrentTerms } from './lib/legal';
import { avatarUrlFor } from './utils/avatar';

export default function App() {
  const { t, formatCurrency } = useTranslation();
  const toast = useToast();
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem('mutualpool_active_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [viewMode, setViewMode] = useState<'LANDING' | 'DASHBOARD' | 'ADVERTISER' | 'PARTNERS' | 'CREATORS' | 'CREATOR_JOIN' | 'CREATOR_HUB' | 'PARTNER_JOIN'>(() => {
    try {
      // Deep link for the public Partners page (pods as a worker benefit).
      if (typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/partners') return 'PARTNERS';
      // Deep link for the public Creators page (Creator Pools early access).
      if (typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/creators') return 'CREATORS';
      if (typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/creator') return 'CREATOR_HUB';
      // Deep link for the advertiser page (e.g. from the "campaign ended" email).
      if (typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/advertise') return 'ADVERTISER';
      if (creatorHandleFromPath()) return 'CREATOR_JOIN';
      if (partnerLinkFromPath()) return 'PARTNER_JOIN';
      return localStorage.getItem('mutualpool_active_user') ? 'DASHBOARD' : 'LANDING';
    } catch {
      return 'LANDING';
    }
  });
  const [authLoading, setAuthLoading] = useState(true);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  // Pods come from the server / Firestore only; nothing is cached in localStorage.
  const [allPods, setAllPods] = useState<Pod[]>([]);
  // Whose pods have arrived from the server (the Setup guide waits for them).
  const [podsLoadedFor, setPodsLoadedFor] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'my-pods' | 'explore-pods' | 'perks' | 'campaigns' | 'audit-log' | 'admin-ops'>('my-pods');

  // Scrolling to a section only happens when the member clicks a navigation
  // button (each handler calls scrollToTabSection itself). Signing in, the logo,
  // and programmatic tab changes leave the page at the top of the dashboard.
  const [scannedSleeveNotice, setScannedSleeveNotice] = useState<boolean>(false);
  // Campaigns are owned by the server (GET /api/campaigns); never cached locally.
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [participations, setParticipations] = useState<CourierCampaignParticipation[]>(() => {
    try {
      const saved = localStorage.getItem('mutualpool_participations');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  // Completed shifts seen in this session (the server is the source of truth).
  const [campaignShifts, setCampaignShifts] = useState<CampaignShiftLog[]>([]);
  // Shifts are owned by the server (randomized spot-check schedule); this is a view of the active one.
  const [activeShiftSession, setActiveShiftSession] = useState<ActiveShiftSession | null>(null);

  const [showCreateCampaignModal, setShowCreateCampaignModal] = useState(false);

  const handleAddNewShift = (newShift: CampaignShiftLog) => {
    setCampaignShifts(prev => [newShift, ...prev.filter(s => s.id !== newShift.id)]);
  };

  const handleStartShift = (session: ActiveShiftSession) => {
    setActiveShiftSession(session);
  };

  const handleUpdateShiftSession = (session: ActiveShiftSession) => {
    setActiveShiftSession(session);
  };

  // Pick up a shift that is already running (e.g. after a reload or on another device).
  useEffect(() => {
    if (!currentUser || currentUser.id === 'usr_guest') {
      setActiveShiftSession(null);
      return;
    }
    fetch('/api/campaigns/shifts/active')
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (data) setActiveShiftSession(data.shift || null); })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  const handleCompleteShift = (completedShift: CampaignShiftLog) => {
    // 1. Add shift to campaignShifts
    handleAddNewShift(completedShift);

    // 2. The server decided payout eligibility (and, in demo mode, credited the
    // balance). Refresh the member record so the dashboard reflects it.
    if (currentUser) fetchAppData(currentUser.id);

    // 3. Update courier participations total earnings
    setParticipations(prev => {
      const next = prev.map(p => {
        if (p.campaignId === completedShift.campaignId && (p.userId === completedShift.courierId || p.userId === currentUser?.id)) {
          return {
            ...p,
            totalEarningsAccumulated: (p.totalEarningsAccumulated || 0) + (completedShift.courierPayoutEarned || 65),
          };
        }
        return p;
      });
      try {
        localStorage.setItem('mutualpool_participations', JSON.stringify(next));
      } catch {
        // silent
      }
      return next;
    });

    // 4. Refresh campaigns from the server (impressions are tallied server-side)
    fetchCampaigns();

    // 5. Clear active shift session
    setActiveShiftSession(null);
  };

  // Sync active user and cached pods to localStorage for session persistence across refreshes
  useEffect(() => {
    if (currentUser) {
      try {
        localStorage.setItem('mutualpool_active_user', JSON.stringify(currentUser));
        localStorage.setItem('mutualpool_active_user_id', currentUser.id);
      } catch {
        // quiet storage fail
      }
    } else {
      try {
        localStorage.removeItem('mutualpool_active_user');
        localStorage.removeItem('mutualpool_active_user_id');
      } catch {
        // quiet storage fail
      }
    }
  }, [currentUser]);

  // Modals state
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'LOGIN' | 'REGISTER' | 'PHONE' | 'GOOGLE'>('LOGIN');
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [showHowItWorksModal, setShowHowItWorksModal] = useState(false);
  const [showFaqModal, setShowFaqModal] = useState(false);
  // Reachable from every footer and directly at /privacy (the URL in the country config).
  const [showPrivacyModal, setShowPrivacyModal] = useState(() => typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/privacy');
  const [showTermsModal, setShowTermsModal] = useState(() => typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/terms');
  const [showContactModal, setShowContactModal] = useState(false);
  const [showCreatePodModal, setShowCreatePodModal] = useState(false);
  const [createPodPrefill, setCreatePodPrefill] = useState<CreatePodPrefill | null>(null);
  // Financial Awareness and Savings Range matching (Join a Pod).
  const [showFinancialAwarenessModal, setShowFinancialAwarenessModal] = useState(false);
  const [showJoinPodModal, setShowJoinPodModal] = useState(false);
  const [financialView, setFinancialView] = useState<FinancialProfileView | null>(null);
  const [showKycModal, setShowKycModal] = useState(false);
  const [showBankModal, setShowBankModal] = useState(false);
  const [showAddFundsModal, setShowAddFundsModal] = useState(false);
  // Set when Create Pod opens Add Funds: the exact top-up needed for the pod.
  const [addFundsForPod, setAddFundsForPod] = useState<number | null>(null);
  // Bank payments. When enabled on the server, pods are free to create/join and
  // money moves bank -> recipient; Add Funds/Treasury hide. Off until a
  // provider is connected (src/server/bankRail.ts).
  const [bankPayments, setBankPayments] = useState<BankPaymentsStatus | null>(null);
  const [showPayoutMethodsModal, setShowPayoutMethodsModal] = useState(false);
  const [showHardshipModal, setShowHardshipModal] = useState(false);
  const [hardshipModalTab, setHardshipModalTab] = useState<'hardship' | 'trade'>('hardship');
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [selectedPodDetail, setSelectedPodDetail] = useState<Pod | null>(null);
  const [selectedPodDetailTab, setSelectedPodDetailTab] = useState<PodDetailTab>('rotation');
  const [agreementPod, setAgreementPod] = useState<Pod | null>(null);
  // Taking an open seat in a running Direct Pay pod: the agreement is signed as part of joining.
  const [seatJoin, setSeatJoin] = useState<{ podId: string; inviteCode?: string } | null>(null);
  const [repayingHardship, setRepayingHardship] = useState(false);
  const [openSubmitPerkDirectly, setOpenSubmitPerkDirectly] = useState(false);
  const [advertiserInitialTab, setAdvertiserInitialTab] = useState<'metrics' | 'media-kit'>('media-kit');

  // In the iOS/Android apps, pages for businesses (partners, advertisers,
  // creators) open on the website instead.
  const handleOpenPartners = () => {
    if (isNativeApp()) { openOnWebsite('/partners'); return; }
    setViewMode('PARTNERS');
    try { window.history.pushState({}, '', '/partners'); } catch { /* ignore */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const handleClosePartners = () => {
    setViewMode(currentUser ? 'DASHBOARD' : 'LANDING');
    try { if (window.location.pathname.replace(/\/+$/, '') === '/partners') window.history.replaceState({}, '', '/'); } catch { /* ignore */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenCreators = () => {
    if (isNativeApp()) { openOnWebsite('/creators'); return; }
    setViewMode('CREATORS');
    try { window.history.pushState({}, '', '/creators'); } catch { /* ignore */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const handleCloseCreators = () => {
    setViewMode(currentUser ? 'DASHBOARD' : 'LANDING');
    try { if (window.location.pathname.replace(/\/+$/, '') === '/creators') window.history.replaceState({}, '', '/'); } catch { /* ignore */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const [creatorHandle, setCreatorHandle] = useState<string | null>(() => creatorHandleFromPath());
  const [partnerLink, setPartnerLink] = useState(() => partnerLinkFromPath());
  // Bumped when payment details change, so the creator pages reload what's ready.
  const [creatorViewRefresh, setCreatorViewRefresh] = useState(0);
  const handleOpenCreatorHub = () => {
    setViewMode('CREATOR_HUB');
    try { window.history.pushState({}, '', '/creator'); } catch { /* ignore */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (!currentUser) setShowAuthModal(true);
  };
  const handleLeaveCreatorView = (tab: 'my-pods' | null = null) => {
    takeReturnPath(); // they chose to leave: don't bring them back here later
    if (tab) setActiveTab(tab);
    setViewMode(currentUser ? 'DASHBOARD' : 'LANDING');
    setCreatorHandle(null);
    setPartnerLink(null);
    try { window.history.replaceState({}, '', '/'); } catch { /* ignore */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAdvertiser = (tab: 'metrics' | 'media-kit' = 'media-kit') => {
    if (isNativeApp()) { openOnWebsite('/advertise'); return; }
    setAdvertiserInitialTab(tab);
    setViewMode('ADVERTISER');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleApplyParticipation = (newPart: CourierCampaignParticipation) => {
    setParticipations(prev => {
      const next = [newPart, ...prev.filter(p => p.id !== newPart.id)];
      try {
        localStorage.setItem('mutualpool_participations', JSON.stringify(next));
      } catch {
        // storage silent
      }
      return next;
    });
    setCampaigns(prev => prev.map(c => c.id === newPart.campaignId ? { ...c, activeCouriersCount: (c.activeCouriersCount || 0) + 1 } : c));
  };

  // Parse a JSON body without throwing on empty / non-JSON responses.
  const readJson = async (res: Response | null): Promise<any> => {
    if (!res) return {};
    const text = await res.text().catch(() => '');
    if (!text) return {};
    try { return JSON.parse(text); } catch { return { message: text.slice(0, 200) }; }
  };

  // Campaigns are read from the server. Couriers get recruiting/active ones,
  // advertisers also see their own (including pending/rejected), admins see all.
  const fetchCampaigns = async () => {
    try {
      const res = await fetch('/api/campaigns', { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const data = await readJson(res);
      if (Array.isArray(data?.campaigns)) setCampaigns(data.campaigns);
    } catch {
      // keep whatever we had; the UI never invents campaigns
    }
  };

  // Other components (e.g. AdvertiserDashboard) announce server-side changes.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onChanged = () => { fetchCampaigns(); };
    window.addEventListener('mutualpool_campaigns_changed', onChanged);
    return () => window.removeEventListener('mutualpool_campaigns_changed', onChanged);
  }, []);

  // Gear shipping status comes from the server (GET /api/campaigns/enrollments/mine).
  // Tracking numbers are only ever the real ones MutualPool recorded.
  const fetchMyEnrollments = async () => {
    if (!currentUser) return;
    try {
      const res = await fetch('/api/campaigns/enrollments/mine', { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const data = await readJson(res);
      if (!Array.isArray(data?.enrollments)) return;
      const toLocal: Record<string, CourierCampaignParticipation['apparelDeliveryStatus']> = { TO_SHIP: 'processing', SHIPPED: 'shipped', DELIVERED: 'delivered' };
      setParticipations(prev => {
        const byCampaign = new Map<string, any>(data.enrollments.map((e: any) => [e.campaignId, e]));
        const next: CourierCampaignParticipation[] = prev.map(p => {
          const e = byCampaign.get(p.campaignId);
          if (!e) {
            // Enrolled before enrollments were recorded: drop the old made-up tracking number.
            const { apparelShipmentTracking: _fake, apparelCarrier: _c, apparelTrackingUrl: _u, ...rest } = p;
            return rest as CourierCampaignParticipation;
          }
          byCampaign.delete(p.campaignId);
          return {
            ...p,
            apparelDeliveryStatus: toLocal[e.gearStatus] || 'processing',
            apparelShipmentTracking: e.trackingNumber || undefined,
            apparelCarrier: e.carrier || undefined,
            apparelTrackingUrl: e.trackingUrl || undefined,
            ...(e.campaignStatus === 'completed' ? { status: 'completed' as const } : {}),
          };
        });
        // Enrolled on another device.
        for (const e of byCampaign.values()) {
          next.push({
            id: e.id,
            userId: currentUser.id,
            userName: currentUser.displayName || '',
            campaignId: e.campaignId,
            campaignTitle: e.campaignTitle,
            brandName: e.brandName,
            dailyRate: e.dailyRate,
            totalEarningsAccumulated: 0,
            status: e.campaignStatus === 'completed' ? 'completed' : 'active',
            apparelDeliveryStatus: toLocal[e.gearStatus] || 'processing',
            apparelShipmentTracking: e.trackingNumber || undefined,
            apparelCarrier: e.carrier || undefined,
            apparelTrackingUrl: e.trackingUrl || undefined,
            enrolledAt: String(e.enrolledAt).slice(0, 10),
          } as CourierCampaignParticipation);
        }
        try { localStorage.setItem('mutualpool_participations', JSON.stringify(next)); } catch { /* storage silent */ }
        return next;
      });
    } catch {
      // keep what we have
    }
  };

  // Fetch (and re-fetch) campaigns whenever the signed-in user changes.
  useEffect(() => {
    fetchCampaigns();
    fetchMyEnrollments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  const handleCreateCampaign = async (draft: AdCampaign): Promise<AdCampaign> => {
    const payload = {
      title: draft.title,
      brandName: draft.brandName,
      brandColor: draft.brandColor,
      brandLogo: draft.brandLogo,
      description: draft.description,
      bannerUrl: draft.bannerUrl,
      targetMetro: draft.targetMetro,
      deliveryPlatforms: draft.deliveryPlatforms,
      dailyPayout: draft.dailyPayout,
      weeklyEstimatedEarnings: draft.weeklyEstimatedEarnings,
      maxCouriersTarget: draft.maxCouriersTarget,
      durationWeeks: draft.durationWeeks,
      gearRequired: draft.gearRequired,
      requirements: draft.requirements,
      payoutTerms: draft.payoutTerms,
      impressionsTarget: draft.impressionsTarget,
      startDate: draft.startDate,
    };
    
    const res = await fetch('/api/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await readJson(res);
    if (!res.ok || !data?.campaign) {
      const message = data?.message || data?.error || 'Could not submit the campaign.';
      toast.error(message, { title: 'Campaign not created' });
      throw new Error(message);
    }
    const created: AdCampaign = data.campaign;
    setCampaigns(prev => [created, ...prev.filter(c => c.id !== created.id)]);
    if (created.status === 'pending') {
      toast.success('Campaign submitted. MutualPool will review it before couriers can see it.', { title: 'Pending review' });
    } else {
      toast.success(`Campaign "${created.title}" is now ${created.status}.`, { title: 'Campaign created' });
    }
    return created;
  };

  // Owner / admin lifecycle: launch, pause, resume, end.
  const handleChangeCampaignStatus = async (campaignId: string, action: CampaignAction): Promise<AdCampaign | null> => {
    const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignId)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ action }),
    }).catch(() => null);
    const data = await readJson(res);
    if (!res || !res.ok || !data?.campaign) {
      toast.error(data?.message || data?.error || 'Could not update the campaign.', { title: 'Update failed' });
      return null;
    }
    const updated: AdCampaign = data.campaign;
    setCampaigns(prev => prev.map(c => (c.id === updated.id ? updated : c)));
    toast.success(campaignActionMessage(updated, action));
    return updated;
  };

  const handleRepayHardship = async () => {
    if (!currentUser) return;
    setRepayingHardship(true);
    try {
      const reqsRes = await fetch('/api/hardship/requests', {
        headers: { 'x-user-id': currentUser.id },
      });
      if (!reqsRes.ok) throw new Error('Could not fetch hardship requests');
      const reqs = await reqsRes.json();
      const activeReq = reqs.find((r: any) => r.userId === currentUser.id && r.status === 'APPROVED');
      
      if (!activeReq) {
        toast.info('No active approved hardship request found.');
        return;
      }

      const res = await fetch('/api/hardship/repay', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify({ requestId: activeReq.id }),
      });

      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || data.error || 'Repayment failed');

      toast.success(
        `Hardship Fund paid off ($${Number(data?.request?.totalPayoffAmount || 0).toFixed(2)} including 7% fee)! Account reactivated for pool participation.`,
        { title: 'Hardship Repaid' }
      );
      fetchAppData(currentUser.id);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Repayment failed', {
        title: 'Hardship Repayment Error',
      });
    } finally {
      setRepayingHardship(false);
    }
  };

  // Back from Stripe Checkout with an unfinished pod: reopen Create Pod with it.
  const reopenPendingPodDraft = () => {
    const draft = readPendingPodDraft();
    if (!draft) return;
    const { savedAt: _savedAt, ...prefill } = draft;
    setCreatePodPrefill(prefill);
    setShowCreatePodModal(true);
  };

  // Bank payments: load the member's status.
  const refreshBankPayments = async () => {
    try {
      const res = await fetch('/api/payments/status', { headers: { Accept: 'application/json' } });
      setBankPayments(res.ok ? ((await res.json()) as BankPaymentsStatus) : null);
    } catch {
      setBankPayments(null);
    }
  };
  // Setup happens on Astra's own pages (phone code, identity check, bank
  // connection); Astra sends the member back to /?payments=<outcome>.
  const openPaymentSetup = async () => {
    // Direct Pay: "setup" is just adding how you get paid.
    if (bankPayments?.mode === 'DIRECT') {
      setShowPayoutMethodsModal(true);
      return;
    }
    try {
      const res = await fetch('/api/payments/astra/connect', { method: 'POST', headers: { Accept: 'application/json' } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.message || 'Bank payment setup is not available right now.');
      await openExternal(data.url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bank payment setup is not available right now.', { title: 'Bank payments' });
    }
  };
  // Arrived from the "Advertise with us" QR code on a courier sleeve: count the
  // visit (once per browser session and design). See /api/track/sleeve-scan.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('ref') !== 'sleeve_qr' && params.get('utm_source') !== 'apparel_sleeve') return;
      const designId = params.get('utm_content') || '';
      const key = `mp_sleeve_scan_${designId || 'any'}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
      fetch('/api/track/sleeve-scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ designId }) }).catch(() => {});
    } catch {
      // storage or network unavailable: not counted
    }
  }, []);

  // iOS/Android apps: there's no homepage; signed-in members go to the dashboard.
  useEffect(() => {
    if (isNativeApp() && currentUser && currentUser.id !== 'usr_guest' && viewMode === 'LANDING') setViewMode('DASHBOARD');
  }, [currentUser, viewMode]);

  // From the "Start or manage a pod" button in a savings tip email: signed-in
  // members are already on their dashboard; others are asked to sign in.
  useEffect(() => {
    if (authLoading) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('ref') !== 'savings_tip') return;
    params.delete('ref');
    const rest = params.toString();
    window.history.replaceState({}, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash);
    if (!auth.currentUser) handleOpenAuth('LOGIN');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading]);

  // Back from Astra.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get('payments');
    if (!outcome) return;
    params.delete('payments');
    const rest = params.toString();
    window.history.replaceState({}, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash);
    if (outcome === 'connected') toast.success('Your bank is connected for weekly contributions.', { title: 'Bank payments' });
    else if (outcome === 'no_bank') toast.warning('You are verified, but no bank account was linked. Please connect your bank to take part in pods.', { title: 'Bank payments' });
    else if (outcome === 'cancelled') toast.info('Bank setup was cancelled. You can finish it any time.', { title: 'Bank payments' });
    else toast.error('We could not finish connecting your bank. Please try again.', { title: 'Bank payments' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!currentUser || currentUser.id === 'usr_guest') { setBankPayments(null); return; }
    void refreshBankPayments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);
  const bankPaymentsOn = Boolean(bankPayments?.enabled);
  const bankPaymentsReady = Boolean(bankPayments?.enabled && bankPayments.ready);
  // Direct Pay: members pay each other; invite-only at launch.
  const directPayOn = bankPayments?.mode === 'DIRECT';
  const payoutMethodsShort = (bankPayments?.payoutMethods || []).map(m => m.label).join(', ');
  // Direct Pay setup: how you get paid, plus a card or bank for MutualPool's fees.
  const feeMethodMissing = Boolean(directPayOn && bankPayments?.feesEnabled && !bankPayments?.feeBilling);
  const feesOverdue = Boolean(directPayOn && bankPayments?.feesOverdue);
  const directPayLabel = !payoutMethodsShort
    ? 'Add how you get paid'
    : feesOverdue
      ? 'Fees overdue: pay now'
      : feeMethodMissing
        ? 'Add a card for fees'
        : `Get paid by ${payoutMethodsShort}`;
  const directPayNeedsAction = !payoutMethodsShort || feeMethodMissing || feesOverdue;

  // Returning from Stripe-hosted pages: refresh Connect status / wait for the top-up webhook.
  useEffect(() => {
    if (!currentUser || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const stripeReturn = params.has('stripe_success') || params.has('stripe_refresh');
    const topupReturn = params.get('topup');
    const mandateReturn = params.get('mandate');
    const mandateSessionId = params.get('session_id');
    const feesReturn = params.get('fees');
    if (!stripeReturn && !topupReturn && !mandateReturn && !feesReturn) return;

    const cleanUrl = () => window.history.replaceState({}, '', window.location.pathname);
    // They left from a creator's link or the creator dashboard: take them back there.
    const backTo = takeReturnPath();
    (async () => {
      if (stripeReturn) {
        const res = await fetch('/api/users/connect/refresh', { method: 'POST' }).catch(() => null);
        if (res?.ok) {
          const data = await res.json().catch(() => null);
          if (data?.user) setCurrentUser(data.user);
          toast.success(data?.user?.kycStatus === 'VERIFIED' ? 'Identity verified. You can now create and join pods.' : 'Stripe verification is in progress.');
        }
      } else if (topupReturn === 'success') {
        toast.success('Payment received. Your balance will update in a moment.');
        // The balance is credited by Stripe's webhook: poll the server's copy
        // (authoritative) until it changes, then refresh everything else.
        const startBalance = Number(currentUser.treasury?.balanceUsd) || 0;
        for (let i = 0; i < 6; i++) {
          await new Promise((r) => setTimeout(r, 2500));
          const r = await fetch('/api/users/current').catch(() => null);
          const fresh = r?.ok ? await r.json().catch(() => null) : null;
          if (fresh?.treasury) {
            setCurrentUser((prev) => (prev && prev.id === fresh.id ? { ...prev, treasury: fresh.treasury } : prev));
            if ((Number(fresh.treasury.balanceUsd) || 0) > startBalance + 1e-9) break;
          }
        }
        reopenPendingPodDraft();
      } else if (topupReturn === 'cancelled') {
        toast.error('Payment cancelled. Your balance has not changed.');
        reopenPendingPodDraft();
      } else if (mandateReturn === 'success') {
        const res = await fetch('/api/users/debit-mandate/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: mandateSessionId }),
        }).catch(() => null);
        const data = res?.ok ? await res.json().catch(() => null) : null;
        if (data?.user) setCurrentUser(data.user);
        if (data?.user?.debitMandate?.status === 'ACTIVE') {
          toast.success('Bank debits authorized. You can now create and join pods.');
        } else {
          toast.info('Your bank authorization is being confirmed. It usually completes within a minute (or after micro-deposits are verified).');
        }
      } else if (mandateReturn === 'cancelled') {
        toast.error('Bank authorization cancelled. You need it before creating or joining a pod.');
      } else if (feesReturn === 'success') {
        // Direct Pay: a card or bank was added for MutualPool's fees.
        const res = await fetch('/api/direct-pay/fees/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: mandateSessionId }),
        }).catch(() => null);
        const data = res?.ok ? await res.json().catch(() => null) : null;
        if (data?.fees?.billing?.status === 'ACTIVE') toast.success('Payment method added for MutualPool fees.');
        else toast.info('Your payment method is being confirmed. Bank accounts can take a little longer.');
        void refreshBankPayments();
        if (!backTo) setShowPayoutMethodsModal(true);
      } else if (feesReturn === 'cancelled') {
        toast.error('No payment method added. You need one for MutualPool fees before your pod can start.');
        if (!backTo) setShowPayoutMethodsModal(true);
      }
      if (backTo) {
        window.history.replaceState({}, '', backTo);
        const group = partnerLinkFromPath();
        if (group) {
          setPartnerLink(group);
          setViewMode('PARTNER_JOIN');
          return;
        }
        const handle = creatorHandleFromPath();
        if (handle) setCreatorHandle(handle);
        setViewMode(handle ? 'CREATOR_JOIN' : 'CREATOR_HUB');
        return;
      }
      cleanUrl();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  // Only send fields the client actually changed: echoing the whole record back
  // can overwrite a newer server value (e.g. the fleet picked at sign-up).
  const syncUserWithBackend = async (user: Partial<User>) => {
    try {
      const syncRes = await fetch('/api/users/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(user),
      }).catch(() => null);

      if (syncRes && syncRes.ok) {
        const allUsersRes = await fetch('/api/users').catch(() => null);
        if (allUsersRes && allUsersRes.ok) {
          const allUData = await allUsersRes.json().catch(() => null);
          if (allUData) setAllUsers(allUData);
        }
      }
    } catch {
      // quiet fail-safe for client-only / static deployments
    }
  };

  const handleUserUpdated = async (updatedUser: User) => {
    setCurrentUser(updatedUser);
    saveUserToFirestore(updatedUser).catch(console.error);
    await syncUserWithBackend(updatedUser);
  };

  const fetchAppData = async (userIdOverride?: string) => {
    try {
      const savedUserId = typeof window !== 'undefined' ? (localStorage.getItem('mutualpool_active_user_id') || undefined) : undefined;
      const uId = userIdOverride || (currentUser ? currentUser.id : savedUserId);

      let activeUser: User | null = currentUser;

      if (uId) {
        // Try getting fresh user document from Firestore
        const firestoreUser = await getUserFromFirestore(uId).catch(() => null);
        if (firestoreUser) {
          activeUser = firestoreUser;
          if (firestoreUser.accountAgeDays && firestoreUser.accountAgeDays > 1) {
            const createdTime = firestoreUser.createdAt ? new Date(firestoreUser.createdAt).getTime() : NaN;
            const elapsed = isNaN(createdTime) ? 0 : Math.floor((Date.now() - createdTime) / (1000 * 60 * 60 * 24));
            if (elapsed < firestoreUser.accountAgeDays) {
              firestoreUser.createdAt = new Date(Date.now() - firestoreUser.accountAgeDays * 24 * 60 * 60 * 1000).toISOString();
            }
          } else if (!firestoreUser.createdAt) {
            firestoreUser.createdAt = new Date().toISOString();
          }
          firestoreUser.accountAgeDays = calculateAccountAgeDays(firestoreUser.createdAt, firestoreUser.accountAgeDays);
          setCurrentUser(firestoreUser);
          // Server copy: nothing to write back, just refresh the member directory.
          await syncUserWithBackend({});
        } else {
          // Fetch current user from backend
          const userRes = await fetch('/api/users/current').catch(() => null);
          if (userRes && userRes.ok) {
            const uData = await userRes.json().catch(() => null);
            if (uData) {
              if (uData.accountAgeDays && uData.accountAgeDays > 1) {
                const createdTime = uData.createdAt ? new Date(uData.createdAt).getTime() : NaN;
                const elapsed = isNaN(createdTime) ? 0 : Math.floor((Date.now() - createdTime) / (1000 * 60 * 60 * 24));
                if (elapsed < uData.accountAgeDays) {
                  uData.createdAt = new Date(Date.now() - uData.accountAgeDays * 24 * 60 * 60 * 1000).toISOString();
                }
              }
              uData.accountAgeDays = calculateAccountAgeDays(uData.createdAt, uData.accountAgeDays);
              setCurrentUser(uData);
            }
          }
        }
      } else {
        const userRes = await fetch('/api/users/current').catch(() => null);
        if (userRes && userRes.ok) {
          const uData = await userRes.json().catch(() => null);
          if (uData) {
            if (uData.accountAgeDays && uData.accountAgeDays > 1) {
              const createdTime = uData.createdAt ? new Date(uData.createdAt).getTime() : NaN;
              const elapsed = isNaN(createdTime) ? 0 : Math.floor((Date.now() - createdTime) / (1000 * 60 * 60 * 24));
              if (elapsed < uData.accountAgeDays) {
                uData.createdAt = new Date(Date.now() - uData.accountAgeDays * 24 * 60 * 60 * 1000).toISOString();
              }
            }
            uData.accountAgeDays = calculateAccountAgeDays(uData.createdAt, uData.accountAgeDays);
            setCurrentUser(uData);
          }
        }
      }

      // Fetch all users for switcher and landing demo. The server only answers
      // signed-in members, so visitors skip the request.
      const allUsersRes = auth.currentUser || CLIENT_DEMO_MODE ? await fetch('/api/users').catch(() => null) : null;
      if (allUsersRes && allUsersRes.ok) {
        const allUData = await allUsersRes.json().catch(() => null);
        if (allUData) setAllUsers(allUData);
      }

      // Fetch all pods from Firestore directly
      const firestorePods = await getPodsFromFirestore().catch(() => []);

      // Fetch all pods from backend API with exponential backoff retry to mitigate transient 500 errors
      const podsRes = await fetchWithExponentialBackoff(
        '/api/pods',
        { headers: { Accept: 'application/json' } },
        { maxRetries: 3, baseDelayMs: 300, maxDelayMs: 2500 }
      );
      let apiPods: Pod[] = [];
      if (podsRes && podsRes.ok) {
        const pData = await podsRes.json().catch(() => null);
        if (pData && Array.isArray(pData)) {
          apiPods = pData.filter(p => p && p.id && !isDemoPod(p));
          if (auth.currentUser) setPodsLoadedFor(auth.currentUser.uid);
        }
      }

      // Fetch user notifications with exponential backoff retry to mitigate transient 500 errors
      if (uId) {
        const notifParams = new URLSearchParams({
          userId: uId,
          userEmail: activeUser?.email || '',
          userName: activeUser?.displayName || '',
        });
        const notifsRes = await fetchWithExponentialBackoff(
          `/api/notifications?${notifParams.toString()}`,
          {
            headers: {
              Accept: 'application/json',
              'x-user-id': uId,
              'x-user-email': activeUser?.email || '',
              'x-user-name': activeUser?.displayName || '',
            },
          },
          { maxRetries: 3, baseDelayMs: 300, maxDelayMs: 2500 }
        );
        if (notifsRes && notifsRes.ok) {
          const notifsData = await notifsRes.json().catch(() => null);
          if (notifsData && Array.isArray(notifsData.notifications) && typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('mutualpool_notifications_synced', {
                detail: notifsData,
              })
            );
          }
        }
      }

      setAllPods(() => {
        const map = new Map<string, Pod>();
        // 1. Primary source of truth: Live Firestore pods
        for (const p of firestorePods) {
          if (!p || !p.id || isDemoPod(p)) continue;
          const existing = map.get(p.id);
          map.set(p.id, existing ? mergePodObjects(existing, p) : p);
        }
        // 2. Server API pods (if any not yet indexed in firestore snapshot)
        for (const p of apiPods) {
          if (!p || !p.id || isDemoPod(p)) continue;
          const existing = map.get(p.id);
          map.set(p.id, existing ? mergePodObjects(existing, p) : p);
        }
        const updated = Array.from(map.values());
        if (selectedPodDetail) {
          const fresh = updated.find((p) => p.id === selectedPodDetail.id);
          if (fresh) setSelectedPodDetail(fresh);
        }
        return updated;
      });

      await fetchCampaigns();
    } catch {
      // quiet fail-safe
    }
  };

  useEffect(() => {
    // Initial fetch from backend API & Firestore
    fetchAppData();

    // 1. Seed initial Firestore collections if empty
    seedInitialFirestoreData();

    // 2. Subscribe to real-time Pods in Firestore
    const unsubscribePods = subscribeToPods((firestorePods) => {
      if (firestorePods && Array.isArray(firestorePods)) {
        const cleanPods = firestorePods.filter(p => p && p.id && !isDemoPod(p));
        setAllPods(cleanPods);
        if (selectedPodDetail) {
          const fresh = cleanPods.find((p) => p.id === selectedPodDetail.id);
          if (fresh) setSelectedPodDetail(fresh);
        }
      }
    });

    // 3. Firebase Auth state listener
    const unsubscribeAuth = onAuthStateChanged(auth, (fbUser) => {
      setAuthLoading(false);
      if (fbUser) {
        // Immediately show dashboard and close auth modal (a public page the
        // visitor opened by link, like /creators or /partners, stays open).
        setShowAuthModal(false);
        setViewMode(v => (v === 'PARTNERS' || v === 'CREATORS' || v === 'CREATOR_JOIN' || v === 'CREATOR_HUB' || v === 'PARTNER_JOIN' ? v : 'DASHBOARD'));

        // Non-blocking async background profile sync
        (async () => {
          let dbUser = await getUserFromFirestore(fbUser.uid);
          if (dbUser) {
            let modified = false;
            // Balances, bank links and KYC status are owned by the server/Stripe;
            // the client never rewrites them at sign-in.

            // Ensure createdAt exists and tenure days is accurately calculated from elapsed time
            const fbCreationTime = fbUser.metadata?.creationTime;
            if (fbCreationTime) {
              const fbTime = new Date(fbCreationTime).getTime();
              const dbTime = dbUser.createdAt ? new Date(dbUser.createdAt).getTime() : NaN;
              if (isNaN(dbTime) || (fbTime > 0 && fbTime < dbTime)) {
                dbUser.createdAt = fbCreationTime;
                modified = true;
              }
            } else if (!dbUser.createdAt) {
              dbUser.createdAt = new Date().toISOString();
              modified = true;
            }

            // If user already has an existing tenure record (> 1 day), sync createdAt back if needed
            if (dbUser.accountAgeDays && dbUser.accountAgeDays > 1 && dbUser.createdAt) {
              const elapsed = Math.floor((Date.now() - new Date(dbUser.createdAt).getTime()) / (1000 * 60 * 60 * 24));
              if (elapsed <= 1) {
                dbUser.createdAt = new Date(Date.now() - dbUser.accountAgeDays * 24 * 60 * 60 * 1000).toISOString();
                modified = true;
              }
            }

            const dynamicAgeDays = calculateAccountAgeDays(dbUser.createdAt, dbUser.accountAgeDays);
            if (dbUser.accountAgeDays !== dynamicAgeDays) {
              dbUser.accountAgeDays = dynamicAgeDays;
              modified = true;
            }

            // Sync real avatar photoURL from Firebase Auth or generate dynamic avatar from display name
            if (fbUser.photoURL && dbUser.avatarUrl !== fbUser.photoURL) {
              dbUser.avatarUrl = fbUser.photoURL;
              modified = true;
            } else if (!dbUser.avatarUrl || dbUser.avatarUrl.includes('images.unsplash.com')) {
              dbUser.avatarUrl = avatarUrlFor(dbUser.displayName || fbUser.displayName, fbUser.photoURL);
              modified = true;
            }

            if (modified) {
              saveUserToFirestore(dbUser).catch(console.error);
            }
            setCurrentUser(dbUser);
            syncUserWithBackend(modified ? { avatarUrl: dbUser.avatarUrl } : {}).catch(console.error);
          } else {
            const resolvedName = fbUser.displayName || fbUser.phoneNumber || 'MutualPool Member';
            const userCreationTime = fbUser.metadata?.creationTime || new Date().toISOString();
            const newUser: User = {
              id: fbUser.uid,
              email: fbUser.email || `${fbUser.uid.substring(0, 8)}@mutualpool.org`,
              displayName: resolvedName,
              avatarUrl: avatarUrlFor(resolvedName, fbUser.photoURL),
              platform: 'DoorDash',
              role: 'RIDER',
              createdAt: userCreationTime,
              accountAgeDays: calculateAccountAgeDays(userCreationTime, 1),
              kycStatus: 'UNVERIFIED',
              treasury: {
                stripeAccountId: '',
                stripeFinAccountId: '',
                balanceUsd: 0.00,
                pendingInboundUsd: 0.00,
                totalPayoutsReceivedUsd: 0.00,
                fdicPassThroughEligible: false,
                status: 'UNINITIALIZED',
              },
              externalBank: {
                bankName: '',
                last4: '',
                routingNumber: '',
                accountType: 'CHECKING',
                status: 'NOT_LINKED',
              },
              completedPodsCount: 0,
            };
            saveUserToFirestore(newUser).catch(console.error);
            setCurrentUser(newUser);
            syncUserWithBackend({ displayName: newUser.displayName, avatarUrl: newUser.avatarUrl }).catch(console.error);
          }
        })().catch(console.error);
      }
    });

    return () => {
      unsubscribePods();
      unsubscribeAuth();
    };
  }, []);

  // Real-time Firestore listener for active user profile
  useEffect(() => {
    if (!currentUser?.id) return;
    const unsubscribeUser = subscribeToUser(currentUser.id, (freshUser) => {
      if (freshUser) {
        setCurrentUser(freshUser);
      }
    });
    return () => {
      unsubscribeUser();
    };
  }, [currentUser?.id]);

  // Handle Pod Deep Links (?podId=... & ?inviteCode=...)
  useEffect(() => {
    if (typeof window === 'undefined' || allPods.length === 0) return;
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const isSleeveScan = searchParams.get('ref') === 'sleeve_qr' || searchParams.get('utm_campaign') === 'advertise_with_us' || searchParams.get('utm_source') === 'apparel_sleeve';
      if (isSleeveScan) {
        setScannedSleeveNotice(true);
        toast.success('Welcome! You scanned a courier apparel sleeve QR code ("Advertise with us").', {
          title: 'Sleeve QR Code Scanned',
        });
      }

      const targetPodId = searchParams.get('podId');
      const targetInviteCode = searchParams.get('inviteCode');

      if (targetPodId) {
        const foundPod = allPods.find(p => p.id === targetPodId);
        if (foundPod) {
          setSelectedPodDetail(foundPod);
          if (foundPod.podType === 'TRUSTED_CIRCLE' && targetInviteCode) {
            setInviteCodeInput(targetInviteCode.toUpperCase());
            const isMember = currentUser && foundPod.members.some(m => m.userId === currentUser.id);
            if (!isMember) {
              setInviteCodeTargetPod(foundPod);
            }
          }
        }
      }
    } catch {
      // quiet fallback
    }
  }, [allPods, currentUser]);

  const handleOpenAuth = (mode: 'LOGIN' | 'REGISTER' | 'PHONE' | 'GOOGLE' = 'LOGIN') => {
    setAuthInitialMode(mode);
    setShowAuthModal(true);
  };

  const handleCloseAuth = () => {
    setShowAuthModal(false);
    setOpenSubmitPerkDirectly(false);
  };

  const handleAuthSuccess = (user: User) => {
    setCurrentUser(user);
    setViewMode(v => (v === 'CREATOR_JOIN' || v === 'CREATOR_HUB' || v === 'PARTNER_JOIN' ? v : 'DASHBOARD'));
    if (openSubmitPerkDirectly) {
      setActiveTab('perks');
    }
    setShowAuthModal(false);

    // Non-blocking background sync
    saveUserToFirestore(user).catch(console.error);
    syncUserWithBackend(user).catch(console.error);
    fetchAppData(user.id);
  };

  // The API client could not get a usable token for a cached Firebase user (see apiClient).
  // Clear the stale session so the member sees a sign-in prompt, not a dashboard full of 401s.
  useEffect(() => {
    const onSessionLost = async (event: Event) => {
      // Shown in App health's "Before it happened", so a sign-out can be traced
      // to the request that caused it.
      const reason = String((event as CustomEvent).detail?.reason || 'unknown').replace(/https?:\/\/[^/]+/g, '');
      crumb(`signed out: ${reason}`);
      try { await signOut(auth); } catch { /* already gone */ }
      setCurrentUser(null);
      setViewMode('LANDING');
      resetSessionLostFlag();
      toast.error('Your session has expired. Please sign in again.', { title: 'Signed out' });
      setAuthInitialMode('LOGIN');
      setShowAuthModal(true);
    };
    window.addEventListener(SESSION_LOST_EVENT, onSessionLost);
    return () => window.removeEventListener(SESSION_LOST_EVENT, onSessionLost);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // iOS and Android apps: push notifications for the signed-in member, and a
  // refresh when they come back from the in-app browser (e.g. Stripe).
  useEffect(() => {
    if (!currentUser || currentUser.id === 'usr_guest') return;
    void registerForPush();
  }, [currentUser?.id]);
  useEffect(() => {
    const onRefresh = () => { void fetchAppData(); };
    window.addEventListener('mutualpool_refresh_user', onRefresh);
    return () => window.removeEventListener('mutualpool_refresh_user', onRefresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = async () => {
    await unregisterPush();
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Error signing out from Firebase:', err);
    }
    void nativeSignOut();
    setCurrentUser(null);
    setViewMode('LANDING');
  };

  const [inviteCodeTargetPod, setInviteCodeTargetPod] = useState<Pod | null>(null);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [inviteCodeError, setInviteCodeError] = useState<string | null>(null);

  const activeUser: User = currentUser || {
    id: 'usr_guest',
    email: '',
    displayName: 'Guest Member',
    avatarUrl: avatarUrlFor('Guest Member'),
    platform: 'DoorDash',
    role: 'RIDER',
    accountAgeDays: 0,
    kycStatus: 'UNVERIFIED',
    treasury: {
      stripeAccountId: '',
      stripeFinAccountId: '',
      balanceUsd: 0,
      pendingInboundUsd: 0,
      totalPayoutsReceivedUsd: 0,
      fdicPassThroughEligible: false,
      status: 'UNINITIALIZED',
    },
    externalBank: {
      bankName: '',
      last4: '',
      routingNumber: '',
      accountType: 'CHECKING',
      status: 'NOT_LINKED',
    },
    completedPodsCount: 0,
  };

  const isAdmin = isAdminUser(activeUser);
  const isAdvertiser = isAdvertiserUser(activeUser);
  const isCourier = isCourierUser(activeUser);
  // Brand Campaigns are for fleet couriers; members with no fleet ("Other") don't see them.
  const showCampaigns = isAdvertiser || isAdmin || hasFleet(activeUser.platform);

  // Strictly synchronize and enforce activeTab permissions based on role
  useEffect(() => {
    if (isAdvertiser && activeTab !== 'campaigns') {
      setActiveTab('campaigns');
    } else if (!isAdmin && activeTab === 'admin-ops') {
      setActiveTab(isAdvertiser ? 'campaigns' : 'my-pods');
    } else if (!showCampaigns && activeTab === 'campaigns') {
      setActiveTab('my-pods');
    }
  }, [isAdvertiser, isAdmin, showCampaigns, activeTab]);

  const handleSwitchRole = async (newRole: UserRole) => {
    const isNewAdmin = newRole === 'Admin' || newRole === 'SUPER_ADMIN' || newRole === 'ADMIN';
    const updatedUser: User = {
      ...activeUser,
      role: newRole,
      isAdmin: isNewAdmin,
    };
    setCurrentUser(updatedUser);
    try {
      localStorage.setItem('mutualpool_active_user', JSON.stringify(updatedUser));
    } catch (err) {
      console.warn('Failed to save switched role locally:', err);
    }

    if (newRole === 'ADVERTISER' || newRole === 'Advertiser') {
      setActiveTab('campaigns');
      toast.success('Switched to Advertiser role — Access restricted to advertising & gear studio only.');
    } else if (isNewAdmin) {
      toast.success('Switched to Admin role — Full access unlocked across all platform features.');
    } else {
      if (activeTab === 'admin-ops') {
        setActiveTab('my-pods');
      }
      toast.success(`Switched to Courier role (${newRole}) — Mutual savings pods and perks unlocked.`);
    }

    setAllUsers(prev => {
      const idx = prev.findIndex(u => u.id === updatedUser.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = updatedUser;
        return next;
      }
      return [updatedUser, ...prev];
    });

    if (updatedUser.id && updatedUser.id !== 'usr_guest') {
      await syncUserWithBackend(updatedUser);
      saveUserToFirestore(updatedUser).catch(console.error);
    }
  };

  // "My Pods": membership is decided by userId only (server-owned member list / creator id).
  const myPods = useMemo(() => {
    const uid = currentUser?.id;
    if (!uid || uid === 'usr_guest') return [];
    return allPods.filter(p => {
      if (!p) return false;
      const pod: Pod = (p as any).pod && (p as any).pod.id ? (p as any).pod : p;
      if (isDemoPod(pod)) return false;
      if (pod.createdBy === uid) return true;
      return Array.isArray(pod.members) && pod.members.some(m => m && m.userId === uid);
    });
  }, [allPods, currentUser?.id]);

  // User-created forming pods
  const userCreatedFormingPods = useMemo(() => {
    return allPods.filter(p => !isDemoPod(p) && p.status === 'FORMING');
  }, [allPods]);

  // Explore pods: forming pods that the current user is not yet a member of
  const explorePods = useMemo(() => {
    return allPods.filter(p => {
      if (!p || isDemoPod(p)) return false;
      const openSeat = p.status === 'ACTIVE' && p.paymentRail === 'DIRECT' && (p.directPayVacancies || []).some(v => v.status === 'PUBLIC');
      if (p.status !== 'FORMING' && !openSeat) return false;
      const isMyPod = myPods.some(mp => mp.id === p.id);
      return !isMyPod;
    });
  }, [allPods, myPods]);

  // Active / forming pods created by current user (3 Pod Limit)
  const userCreatedActivePods = useMemo(() => {
    return allPods.filter(p => {
      if (!p || !p.id) return false;
      const isCreator = Boolean(activeUser?.id && activeUser.id !== 'usr_guest' && p.createdBy === activeUser.id);
      return isCreator && p.status !== 'COMPLETED';
    });
  }, [allPods, activeUser?.id]);
  const createdPodsCount = userCreatedActivePods.length;
  const isPodCreationLimitReached = createdPodsCount >= 3;

  // Setup guide: what a member still has to do before their pod can go live
  // (src/lib/setupGuide.ts). Shown on the dashboard until it's all done and
  // they're in a pod. Waits for their pods and payment setup to load, so
  // members who are already set up never see it flash.
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [resumeSetupGuide, setResumeSetupGuide] = useState(false);
  const signedInId = currentUser && currentUser.id !== 'usr_guest' ? currentUser.id : null;
  const setupGuide = useMemo(() => {
    if (!signedInId || podsLoadedFor !== signedInId || !bankPayments) return null;
    const fbUser = auth.currentUser;
    return buildSetupGuide({
      mode: directPayOn ? 'DIRECT' : bankPaymentsOn ? 'BANK' : 'LEDGER',
      hasEmail: Boolean(fbUser?.email),
      emailVerified: Boolean(activeUser.emailVerified || fbUser?.emailVerified),
      kycStatus: activeUser.kycStatus,
      payoutMethodCount: bankPayments.payoutMethods?.length || 0,
      feesEnabled: Boolean(directPayOn && bankPayments.feesEnabled),
      hasFeeBilling: Boolean(bankPayments.feeBilling),
      bankReady: bankPaymentsOn ? bankPaymentsReady : activeUser.externalBank?.status === 'LINKED',
      createdAPod: myPods.some(p => p.createdBy === signedInId),
    });
  }, [signedInId, podsLoadedFor, bankPayments, directPayOn, bankPaymentsOn, bankPaymentsReady, activeUser.emailVerified, activeUser.kycStatus, activeUser.externalBank?.status, myPods]);
  // Finished once (every step done and the first pod created): recorded on the
  // server so the button never comes back, even if a step needs attention later
  // (that's handled where it happens, e.g. "Fees overdue: pay now").
  const setupGuideDone = Boolean(activeUser.setupGuideDoneAt);
  const setupGuidePending = Boolean(setupGuide && !setupGuide.complete && !setupGuideDone);
  const setupGuideDoneSentFor = useRef<string | null>(null);
  useEffect(() => {
    if (!setupGuide?.complete || setupGuideDone || !signedInId || setupGuideDoneSentFor.current === signedInId) return;
    setupGuideDoneSentFor.current = signedInId;
    fetch('/api/users/setup-guide/done', { method: 'POST' })
      .then(r => (r.ok ? r.json() : null))
      .then((d: { setupGuideDoneAt?: string } | null) => {
        if (!d?.setupGuideDoneAt) return;
        setCurrentUser(prev => (prev && prev.id === signedInId ? { ...prev, setupGuideDoneAt: d.setupGuideDoneAt } : prev));
      })
      .catch(() => { /* tried again on the next visit */ });
  }, [setupGuide?.complete, setupGuideDone, signedInId]);

  // Opens by itself once per member on this device, the first time there's something to do.
  useEffect(() => {
    if (!setupGuidePending || !signedInId || viewMode !== 'DASHBOARD') return;
    const key = `mp_setup_guide_seen_${signedInId}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, new Date().toISOString());
    } catch { /* storage unavailable: just open it */ }
    setShowSetupGuide(true);
  }, [setupGuidePending, signedInId, viewMode]);

  // A step's button opens its own window; the guide steps aside and comes
  // back when that window closes.
  const anySetupModalOpen = showKycModal || showPayoutMethodsModal || showCreatePodModal || showBankModal || Boolean(selectedPodDetail);
  useEffect(() => {
    if (resumeSetupGuide && !anySetupModalOpen) {
      setResumeSetupGuide(false);
      setShowSetupGuide(true);
    }
  }, [resumeSetupGuide, anySetupModalOpen]);

  const handleSetupGuideAction = (step: SetupStepId) => {
    setShowSetupGuide(false);
    setResumeSetupGuide(true);
    if (step === 'identity') setShowKycModal(true);
    else if (step === 'payout' || step === 'fees') setShowPayoutMethodsModal(true);
    else if (step === 'bank') {
      if (bankPaymentsOn) { setResumeSetupGuide(false); void openPaymentSetup(); } else setShowBankModal(true);
    } else if (step === 'pod') setShowCreatePodModal(true);
  };
  const resendVerificationEmail = async () => {
    if (!auth.currentUser) throw new Error('Please sign in again.');
    await sendEmailVerification(auth.currentUser);
  };
  const recheckEmailVerified = async (): Promise<boolean> => {
    const fbUser = auth.currentUser;
    if (!fbUser) return false;
    await fbUser.reload();
    if (!fbUser.emailVerified) return false;
    // A fresh sign-in token carries the confirmed email to the server.
    await fbUser.getIdToken(true);
    await fetchAppData();
    return true;
  };

  // The welcome match is granted by the server at pod creation (once per verified person).
  const hasWelcomeMatch = Boolean(activeUser.welcomeMatchReceived);

  // In-flight guard: a double-click must never send two join requests.
  const joiningPodIdsRef = useRef<Set<string>>(new Set());
  const [joiningPodIds, setJoiningPodIds] = useState<Set<string>>(new Set());

  // The member's own financial profile and progress (private to them).
  const loadFinancialView = async () => {
    try {
      const res = await fetch('/api/financial-profile', { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.progress) setFinancialView(data);
    } catch {
      // The dashboard card simply stays in its "start" state.
    }
  };
  useEffect(() => {
    // Signed in after clicking a hero campaign: let the server credit the sign-up.
    if (currentUser?.id && currentUser.id !== 'usr_guest') reportHeroConversion();
    if (currentUser?.id) loadFinancialView();
    else setFinancialView(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  // Create a Pod, with the weekly deposit suggested from the member's confirmed
  // commitment. A suggestion only: the form and the server apply the usual rules.
  const openCreatePodFromProfile = (view: FinancialProfileView | null) => {
    const weekly = view?.profile?.completionStatus === 'COMPLETE' ? view.profile.confirmedWeeklyCommitmentCents : 0;
    const isSeasoned = (currentUser?.accountAgeDays || 0) >= 90 || (currentUser?.completedPodsCount || 0) >= 1;
    const tier = ([100, 50, 20, 10, 5] as const).find(d => d * 100 <= weekly && (isSeasoned || d <= 20));
    setCreatePodPrefill(tier ? { name: '', podType: 'TRUSTED_CIRCLE', sizeTier: DEFAULT_POD_SIZE, depositTier: tier, renewedFromPodId: '' } : null);
    setShowFinancialAwarenessModal(false);
    setShowCreatePodModal(true);
  };

  const handleJoinPod = async (pod: Pod, inviteCode?: string) => {
    if (!currentUser) {
      handleOpenAuth('LOGIN');
      return;
    }
    if (joiningPodIdsRef.current.has(pod.id)) return;
    trackStep('join_pod_started');

    // A running Direct Pay pod with an open seat (a member was removed before
    // their payout): the newcomer is paid just before the creator and pays a
    // catch-up to anyone who was short a payment. Show that, then the agreement.
    if (pod.status === 'ACTIVE' && pod.paymentRail === 'DIRECT') {
      const seat = (pod.directPayVacancies || []).find(v => v.status === 'INVITE' || v.status === 'PUBLIC');
      if (!seat) {
        toast.info('This pod is no longer taking new members.', { title: 'No open seat' });
        return;
      }
      const emailLower = (currentUser.email || '').toLowerCase();
      const invited = pod.invitedContacts?.some(ic => ic && ((ic.emailOrPhone || '').toLowerCase() === emailLower || ic.memberUserId === currentUser.id));
      if (seat.status === 'INVITE' && !inviteCode && !invited) {
        setInviteCodeTargetPod(pod);
        setInviteCodeInput('');
        setInviteCodeError(null);
        return;
      }
      try {
        const res = await fetch(`/api/pods/${pod.id}/direct-pay/seat`, { headers: { Accept: 'application/json' } });
        const terms: any = await readJson(res);
        if (!res.ok) {
          toast.warning(terms.message || 'This seat is no longer open.', { title: 'Seat not available' });
          return;
        }
        const usd = (n: number) => `$${Number(n || 0).toFixed(2)}`;
        const catchUps: Array<{ cycleWeek: number; recipientName: string }> = terms.catchUps || [];
        const first = catchUps.length
          ? `First, send ${catchUps.length} catch-up payment${catchUps.length === 1 ? '' : 's'} of ${usd(terms.weeklyUsd)} (${catchUps.map(c => `week ${c.cycleWeek} to ${c.recipientName}`).join(', ')}) by ${terms.catchUpDueLabel}: the payment${catchUps.length === 1 ? '' : 's'} they were short.\n`
          : '';
        const ok = window.confirm(`Take the open seat in "${pod.name}"?\n\nYour payout week: week ${terms.payoutWeek}${terms.beforeCreator ? `, just before ${terms.creatorName}, the creator, who goes last` : ', the last one'}. Every member sends you ${usd(terms.weeklyUsd)}: ${usd(terms.receiveUsd)} in all, less MutualPool's 10% platform fee.\n\n${first}Then you send ${usd(terms.weeklyUsd)} to each week's recipient (${terms.laterPayments} more week${terms.laterPayments === 1 ? '' : 's'}), plus the 5% safety-net fee (${usd(terms.weeklyFeeUsd)} a payment), billed weekly.\n\nNext: sign the Pod Agreement.`);
        if (!ok) return;
        setInviteCodeTargetPod(null);
        setSeatJoin({ podId: pod.id, inviteCode });
        setAgreementPod(pod);
      } catch {
        toast.error('Network error. Please try again.', { title: 'Could not load the seat' });
      }
      return;
    }

    // Check if Trusted Circle and user is not already invited and no inviteCode was passed
    if (pod.podType === 'TRUSTED_CIRCLE' && pod.createdBy !== currentUser.id && !inviteCode) {
      const userEmailLower = (currentUser.email || '').toLowerCase();
      const isInvited = pod.invitedContacts?.some(
        ic => ic && ((ic.emailOrPhone || '').toLowerCase() === userEmailLower || ic.memberUserId === currentUser.id)
      );
      if (!isInvited) {
        setInviteCodeTargetPod(pod);
        setInviteCodeInput('');
        setInviteCodeError(null);
        return;
      }
    }

    // Pods on bank payments need the member's payments set up first.
    if (pod.paymentRail === 'BANK' && !bankPaymentsReady) {
      setInviteCodeTargetPod(null);
      toast.info('Set up bank payments to join this pod. Joining is free; weekly debits start once it is full.', { title: 'Bank payments needed' });
      void openPaymentSetup();
      return;
    }

    joiningPodIdsRef.current.add(pod.id);
    setJoiningPodIds(new Set(joiningPodIdsRef.current));
    try {
      const res = await fetch(`/api/pods/${pod.id}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ inviteCode }),
      });
      const data: any = await readJson(res);

      if (!res.ok) {
        if (data.error === 'INVITE_REQUIRED') {
          setInviteCodeTargetPod(pod);
          setInviteCodeError(data.message || 'Invite code required for this Trusted Circle pod.');
          return;
        }
        if (data.error === 'KYC_REQUIRED' || (data.message && data.message.includes('KYC'))) {
          setShowKycModal(true);
          return;
        }
        // Direct Pay: no card or bank for fees yet.
        if (data.error === 'FEE_METHOD_REQUIRED') {
          setInviteCodeTargetPod(null);
          toast.warning(data.message, { title: 'Add a card or bank first' });
          setShowPayoutMethodsModal(true);
          return;
        }
        if (data.error === 'INSUFFICIENT_FUNDS' || res.status === 402) {
          setInviteCodeTargetPod(null);
          toast.error(data.message || 'Add funds before joining this pod.', { title: 'Insufficient Balance' });
          setShowAddFundsModal(true);
          return;
        }
        if (data.error === 'PAYMENTS_SETUP_REQUIRED') {
          setInviteCodeTargetPod(null);
          toast.info(data.message || 'Set up bank payments before joining this pod.', { title: 'Bank payments needed' });
          void openPaymentSetup();
          return;
        }
        if (data.error === 'DEBIT_MANDATE_REQUIRED') {
          setInviteCodeTargetPod(null);
          toast.warning(data.message || 'Authorize bank debits before joining a pod.', { title: 'Bank authorization needed' });
          setShowBankModal(true);
          return;
        }
        if (data.error === 'FINANCIAL_PROFILE_REQUIRED' || data.error === 'SAVINGS_RANGE_MISMATCH') {
          // MutualPool-hosted pods are matched to the member's Savings Range.
          setInviteCodeTargetPod(null);
          toast.warning(data.message, { title: data.error === 'FINANCIAL_PROFILE_REQUIRED' ? t('hosted.profileNeededTitle') : t('hosted.rangeMismatchTitle') });
          if (data.error === 'FINANCIAL_PROFILE_REQUIRED') setShowFinancialAwarenessModal(true);
          else setShowJoinPodModal(true);
          return;
        }
        if (data.error === 'POT_CAP') {
          setInviteCodeTargetPod(null);
          toast.warning(data.message || 'This pod is larger than your current limit.', { title: 'Pod too large for now' });
          return;
        }
        const message = data.message || data.error || `Failed to join pod (HTTP ${res.status})`;
        if (inviteCode) {
          setInviteCodeTargetPod(pod);
          setInviteCodeError(message);
        } else {
          toast.error(message, { title: 'Could not join pod' });
        }
        return;
      }

      askFeedback('pod_joined');
      // Joined: the server returned the updated pod (and possibly the charged user).
      const updatedPod: Pod = data.pod || data;
      setInviteCodeTargetPod(null);
      setInviteCodeInput('');
      setInviteCodeError(null);
      if (data.user) {
        setAllUsers(prev => prev.map(u => u.id === data.user.id ? data.user : u));
        if (currentUser.id === data.user.id) setCurrentUser(data.user);
      }
      if (updatedPod && updatedPod.id) {
        setAllPods(prev => prev.map(p => (p.id === updatedPod.id ? mergePodObjects(p, updatedPod) : p)));
        if (selectedPodDetail && selectedPodDetail.id === updatedPod.id) {
          setSelectedPodDetail(prev => prev ? mergePodObjects(prev, updatedPod) : updatedPod);
        }
        savePodToFirestore(updatedPod).catch(() => {});
      }
      toast.success(`You joined "${pod.name}".`, { title: 'Pod joined' });
      fetchAppData();
      loadFinancialView();
    } catch {
      // Network failure: nothing was confirmed, so nothing is changed locally.
      toast.error('Network error joining the pod. Your balance was not charged. Please try again.', { title: 'Could not join pod' });
    } finally {
      joiningPodIdsRef.current.delete(pod.id);
      setJoiningPodIds(new Set(joiningPodIdsRef.current));
    }
  };

  // Leave Pod action handler
  const handleLeavePod = async (pod: Pod) => {
    try {
      const res = await fetch(`/api/pods/${pod.id}/leave`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      });
      const data: any = await readJson(res);

      if (!res.ok) {
        toast.warning(data.message || data.error || 'You cannot leave this pod yet.', {
          title: 'Unable to Leave Pod',
        });
        return;
      }

      toast.success(data.refunded ? `You have left "${pod.name}". Your deposit was returned to your balance.` : `You have left "${pod.name}".`, {
        title: 'Pod Membership Updated',
      });
      loadFinancialView();

      fetchAppData();
    } catch (err) {
      console.error('Failed to leave pod:', err);
      toast.error('Network error attempting to leave pod.', {
        title: 'Error',
      });
    }
  };

  // App health: which screen the member is on (errors are grouped by it) and
  // the journey steps only the app can see (src/lib/telemetry.ts).
  useEffect(() => {
    const modal = showKycModal ? 'identity check' : showBankModal ? 'bank authorization' : showAddFundsModal ? 'add funds'
      : showCreatePodModal ? 'create pod' : showAuthModal ? 'sign in' : agreementPod ? 'pod agreement'
        : showHardshipModal ? 'hardship' : selectedPodDetail ? 'pod detail' : '';
    const base = viewMode === 'DASHBOARD' ? `dashboard/${activeTab}` : viewMode === 'CREATOR_JOIN' ? 'creator link'
      : viewMode === 'CREATOR_HUB' ? 'creator dashboard' : viewMode === 'CREATORS' ? 'creators page' : viewMode.toLowerCase();
    setScreen(modal ? `${base} > ${modal}` : base);
    if (showKycModal) trackStep('identity_started');
    if (showBankModal) trackStep('bank_started');
    if (showAddFundsModal) trackStep('add_funds_started');
    if (showCreatePodModal) trackStep('create_pod_started');
    if (viewMode === 'CREATORS') trackStep('creator_page_viewed');
    if (viewMode === 'CREATOR_HUB') trackStep('creator_dashboard_opened');
    if (viewMode === 'CREATOR_JOIN') trackStep('creator_link_opened');
  }, [viewMode, activeTab, showKycModal, showBankModal, showAddFundsModal, showCreatePodModal, showAuthModal, agreementPod, showHardshipModal, selectedPodDetail]);

  const creatorPageModals = (
    <>
      {currentUser && showPayoutMethodsModal && (
        <Suspense fallback={null}>
          <PayoutMethodsModal
            isOpen={showPayoutMethodsModal}
            onClose={() => { setShowPayoutMethodsModal(false); setCreatorViewRefresh(n => n + 1); }}
            defaultName={currentUser.name || currentUser.displayName}
            onSaved={() => { setCreatorViewRefresh(n => n + 1); }}
            onFeesChanged={() => { setCreatorViewRefresh(n => n + 1); }}
          />
        </Suspense>
      )}
      <AuthModal
        isOpen={showAuthModal}
        onClose={handleCloseAuth}
        allUsers={allUsers}
        onSelectUser={handleAuthSuccess}
        onRegistered={handleAuthSuccess}
        initialMode={authInitialMode}
      />
      {showBankModal && currentUser && (
        <Suspense fallback={null}>
          <StripeBankModal
            user={currentUser}
            onClose={() => setShowBankModal(false)}
            onBankLinked={async (updatedUser) => {
              if (updatedUser) {
                setCurrentUser(updatedUser);
                await syncUserWithBackend(updatedUser);
              }
              setShowBankModal(false);
              fetchAppData(updatedUser?.id);
            }}
          />
        </Suspense>
      )}
      {showAddFundsModal && currentUser && (
        <Suspense fallback={null}>
          <AddFundsModal
            isOpen={showAddFundsModal}
            user={currentUser}
            onClose={() => setShowAddFundsModal(false)}
            onSuccess={async (updatedUser) => {
              askFeedback('funds_added');
              if (updatedUser) {
                setCurrentUser(updatedUser);
                await syncUserWithBackend(updatedUser);
              }
              fetchAppData(updatedUser?.id);
            }}
          />
        </Suspense>
      )}
      {showKycModal && currentUser && (
        <Suspense fallback={null}>
          <KycVerificationModal
            user={currentUser}
            onClose={() => setShowKycModal(false)}
            onSuccess={(updatedUser) => {
              handleUserUpdated(updatedUser);
              setShowKycModal(false);
              fetchAppData();
            }}
          />
        </Suspense>
      )}
    </>
  );
  const creatorPageFallback = (
    <div className="min-h-screen bg-white flex items-center justify-center p-4">
      <div className="w-5 h-5 border-2 border-[#005FB8] border-t-transparent rounded-full animate-spin" />
    </div>
  );

  return (
    <ChatProvider currentUser={currentUser} availablePods={myPods}>
      {viewMode === 'LANDING' ? (
        <>
          {isNativeApp() && !currentUser ? (
            // iOS/Android apps: a simple welcome screen instead of the website's homepage.
            <NativeWelcome
              onCreateAccount={() => handleOpenAuth('REGISTER')}
              onSignIn={() => handleOpenAuth('LOGIN')}
              onOpenHowItWorks={() => setShowHowItWorksModal(true)}
              onOpenTerms={() => setShowTermsModal(true)}
              onOpenPrivacy={() => setShowPrivacyModal(true)}
            />
          ) : (
            <LandingPage
              onOpenPartners={handleOpenPartners}
              onOpenCreators={handleOpenCreators}
              allPods={allPods}
              currentUser={currentUser}
              onOpenAuth={handleOpenAuth}
              onSelectUser={handleAuthSuccess}
              onGoToDashboard={(tab) => {
                if (tab) setActiveTab(tab);
                setViewMode('DASHBOARD');
                // Landing-page buttons that target a specific section scroll to it
                // (the helper waits for the dashboard to render); "My Pods" stays at the top.
                if (tab && tab !== 'my-pods') scrollToTabSection(tab);
              }}
              onLogout={handleLogout}
              onOpenAbout={() => setShowAboutModal(true)}
              onOpenHowItWorks={() => setShowHowItWorksModal(true)}
              onOpenFaq={() => setShowFaqModal(true)}
              onOpenContact={() => setShowContactModal(true)}
              onOpenAdvertiser={() => handleOpenAdvertiser('media-kit')}
              onOpenSubmitPerk={() => {
                if (!currentUser || currentUser.id === 'usr_guest') {
                  setOpenSubmitPerkDirectly(true);
                  handleOpenAuth('LOGIN');
                } else {
                  setViewMode('DASHBOARD');
                  setActiveTab('perks');
                  setOpenSubmitPerkDirectly(true);
                  scrollToTabSection('perks');
                }
              }}
            />
          )}

          <AuthModal
            isOpen={showAuthModal}
            onClose={handleCloseAuth}
            allUsers={allUsers}
            onSelectUser={handleAuthSuccess}
            onRegistered={handleAuthSuccess}
            initialMode={authInitialMode}
            onOpenTerms={() => setShowTermsModal(true)}
            onOpenPrivacy={() => setShowPrivacyModal(true)}
          />

          <AboutUsModal
            isOpen={showAboutModal}
            onClose={() => setShowAboutModal(false)}
          />

          <HowItWorksModal
            isOpen={showHowItWorksModal}
            onClose={() => setShowHowItWorksModal(false)}
          />

          <FaqModal
            isOpen={showFaqModal}
            onClose={() => setShowFaqModal(false)}
            onOpenContact={() => setShowContactModal(true)}
            onOpenHowItWorks={() => setShowHowItWorksModal(true)}
          />

          <ContactUsModal
            isOpen={showContactModal}
            onClose={() => setShowContactModal(false)}
          />

          <PrivacyPolicyModal
            isOpen={showPrivacyModal}
            onClose={() => setShowPrivacyModal(false)}
          />

          <TermsOfServiceModal
            isOpen={showTermsModal}
            onClose={() => setShowTermsModal(false)}
            onOpenPrivacy={() => setShowPrivacyModal(true)}
          />

          {/* Lainie's button would cover the app's welcome-screen buttons; she's there after sign-in. */}
          {!(isNativeApp() && !currentUser) && (
            <VoiceAgent
              directPay={directPayOn}
              onOpenCreators={handleOpenCreators}
              onOpenCreatorDashboard={handleOpenCreatorHub}
              currentUser={currentUser}
              activeTab={activeTab}
              onNavigateTab={(tab) => {
                setActiveTab(tab);
                setViewMode('DASHBOARD');
                scrollToTabSection(tab);
              }}
              onOpenCreatePod={() => {
                setViewMode('DASHBOARD');
                setShowCreatePodModal(true);
              }}
              onOpenKyc={() => {
                setViewMode('DASHBOARD');
                setShowKycModal(true);
              }}
              onOpenBank={() => {
                setViewMode('DASHBOARD');
                if (directPayOn) setShowPayoutMethodsModal(true); else setShowBankModal(true);
              }}
              onOpenHardship={() => {
                setViewMode('DASHBOARD');
                setShowHardshipModal(true);
              }}
              onOpenAbout={() => setShowAboutModal(true)}
              onOpenHowItWorks={() => setShowHowItWorksModal(true)}
              onOpenContact={() => setShowContactModal(true)}
              onOpenAdvertiser={() => handleOpenAdvertiser('media-kit')}
            />
          )}
        </>
      ) : viewMode === 'CREATOR_JOIN' && creatorHandle ? (
        <Suspense fallback={creatorPageFallback}>
          <CreatorJoinPage
            handle={creatorHandle}
            currentUser={currentUser}
            onBack={() => handleLeaveCreatorView()}
            onOpenAuth={(mode) => handleOpenAuth(mode || 'REGISTER')}
            refreshKey={creatorViewRefresh}
            onOpenKyc={() => { rememberReturnPath(`/c/${creatorHandle}`); setShowKycModal(true); }}
            onOpenPayoutMethods={() => { rememberReturnPath(`/c/${creatorHandle}`); setShowPayoutMethodsModal(true); }}
            onOpenBank={() => setShowBankModal(true)}
            onOpenAddFunds={() => setShowAddFundsModal(true)}
            onGoToMyPods={() => { handleLeaveCreatorView('my-pods'); fetchAppData(); }}
            onUserUpdated={(u) => setCurrentUser(u)}
          />
          {creatorPageModals}
        </Suspense>
      ) : viewMode === 'PARTNER_JOIN' && partnerLink ? (
        <Suspense fallback={creatorPageFallback}>
          <PartnerJoinPage
            handle={partnerLink.handle}
            initialCode={partnerLink.code}
            currentUser={currentUser}
            onBack={() => handleLeaveCreatorView()}
            onOpenAuth={(mode) => handleOpenAuth(mode || 'REGISTER')}
            refreshKey={creatorViewRefresh}
            onOpenKyc={(code) => { rememberReturnPath(`/p/${partnerLink.handle}${code ? `?code=${code}` : ''}`); setShowKycModal(true); }}
            onOpenPayoutMethods={(code) => { rememberReturnPath(`/p/${partnerLink.handle}${code ? `?code=${code}` : ''}`); setShowPayoutMethodsModal(true); }}
            onGoToMyPods={() => { handleLeaveCreatorView('my-pods'); fetchAppData(); }}
            onUserUpdated={(u) => setCurrentUser(u)}
          />
          {creatorPageModals}
        </Suspense>
      ) : viewMode === 'CREATOR_HUB' ? (
        <Suspense fallback={creatorPageFallback}>
          {currentUser ? (
            <CreatorDashboard
              currentUser={currentUser}
              onBack={() => handleLeaveCreatorView()}
              refreshKey={creatorViewRefresh}
              onOpenKyc={() => { rememberReturnPath('/creator'); setShowKycModal(true); }}
              onOpenPayoutMethods={() => { rememberReturnPath('/creator'); setShowPayoutMethodsModal(true); }}
              onOpenBank={() => setShowBankModal(true)}
              onOpenAddFunds={() => setShowAddFundsModal(true)}
            />
          ) : (
            <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
              <div className="max-w-sm w-full text-center rounded-2xl border border-[#DDE1E6] bg-white p-6">
                <p className="text-sm font-semibold text-[#111827]">{t('creatorHub.signInFirst' as any)}</p>
                <button type="button" onClick={() => handleOpenAuth('LOGIN')} className="mt-4 px-5 py-2.5 rounded-xl bg-slate-100 border border-slate-300 hover:bg-slate-200 text-slate-900 font-bold text-sm">{t('creatorJoin.signIn' as any)}</button>
              </div>
            </div>
          )}
          {creatorPageModals}
        </Suspense>
      ) : viewMode === 'CREATORS' ? (
        <Suspense fallback={
          <div className="min-h-screen bg-white text-slate-800 flex items-center justify-center p-4">
            <div className="flex items-center gap-3 text-[#005FB8] font-semibold text-sm">
              <div className="w-5 h-5 border-2 border-[#005FB8] border-t-transparent rounded-full animate-spin" />
              <span>Loading Creators…</span>
            </div>
          </div>
        }>
          <CreatorsPage onBack={handleCloseCreators} onStartCreator={handleOpenCreatorHub} />
        </Suspense>
      ) : viewMode === 'PARTNERS' ? (
        <Suspense fallback={
          <div className="min-h-screen bg-white text-slate-800 flex items-center justify-center p-4">
            <div className="flex items-center gap-3 text-[#005FB8] font-semibold text-sm">
              <div className="w-5 h-5 border-2 border-[#005FB8] border-t-transparent rounded-full animate-spin" />
              <span>Loading Partners…</span>
            </div>
          </div>
        }>
          <PartnersPage
            onBack={handleClosePartners}
            onOpenAuth={handleOpenAuth}
            onWatchVideo={() => { handleClosePartners(); setViewMode('LANDING'); }}
          />
        </Suspense>
      ) : viewMode === 'ADVERTISER' ? (
        <Suspense fallback={
          <div className="min-h-screen bg-white text-slate-800 flex items-center justify-center p-4">
            <div className="flex items-center gap-3 text-[#005FB8] font-semibold text-sm">
              <div className="w-5 h-5 border-2 border-[#005FB8] border-t-transparent rounded-full animate-spin" />
              <span>Loading Partner Promo Apparel & Advertiser Portal...</span>
            </div>
          </div>
        }>
          <AdvertiserPage
            currentUser={currentUser}
            allUsers={allUsers}
            campaigns={campaigns}
            shifts={campaignShifts}
            initialTab={advertiserInitialTab}
            onAddNewShift={handleAddNewShift}
            onOpenCreateCampaign={() => setShowCreateCampaignModal(true)}
            onBack={() => {
              setViewMode(currentUser ? 'DASHBOARD' : 'LANDING');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenAuth={handleOpenAuth}
          />

          <AuthModal
            isOpen={showAuthModal}
            onClose={handleCloseAuth}
            allUsers={allUsers}
            onSelectUser={handleAuthSuccess}
            onRegistered={handleAuthSuccess}
            initialMode={authInitialMode}
            onOpenTerms={() => setShowTermsModal(true)}
            onOpenPrivacy={() => setShowPrivacyModal(true)}
          />

          <VoiceAgent
            directPay={directPayOn}
            onOpenCreators={handleOpenCreators}
            onOpenCreatorDashboard={handleOpenCreatorHub}
            currentUser={currentUser}
            activeTab={activeTab}
            onNavigateTab={(tab) => {
              setActiveTab(tab);
              setViewMode('DASHBOARD');
              scrollToTabSection(tab);
            }}
            onOpenCreatePod={() => {
              setViewMode('DASHBOARD');
              setShowCreatePodModal(true);
            }}
            onOpenKyc={() => {
              setViewMode('DASHBOARD');
              setShowKycModal(true);
            }}
            onOpenBank={() => {
              setViewMode('DASHBOARD');
              if (directPayOn) setShowPayoutMethodsModal(true); else setShowBankModal(true);
            }}
            onOpenHardship={() => {
              setViewMode('DASHBOARD');
              setShowHardshipModal(true);
            }}
            onOpenAbout={() => setShowAboutModal(true)}
            onOpenHowItWorks={() => setShowHowItWorksModal(true)}
            onOpenContact={() => setShowContactModal(true)}
            onOpenAdvertiser={() => handleOpenAdvertiser('media-kit')}
          />

          {currentUser && currentUser.id !== 'usr_guest' && (
            <>
              <ChatDrawer currentUser={currentUser} />
              <ChatButton />
            </>
          )}
        </Suspense>
      ) : authLoading ? (
        <div className="min-h-screen bg-[#F8FAFC] text-[#111827] flex items-center justify-center p-4 font-sans">
          <div className="flex items-center gap-3 text-[#005FB8] font-semibold">
            <div className="w-5 h-5 border-2 border-[#005FB8] border-t-transparent rounded-full animate-spin" />
            <span>Loading Gig Worker Mutual Pool Engine...</span>
          </div>
        </div>
      ) : (
        <div className="min-h-screen max-w-full overflow-x-clip bg-[#F8FAFC] text-[#111827] flex flex-col font-sans selection:bg-[#005FB8] selection:text-white">
      
      {/* App Header */}
      <Header
        onOpenCreatorHub={handleOpenCreatorHub}
        currentUser={activeUser}
        allUsers={allUsers}
        myPods={myPods}
        activeTab={activeTab}
        setActiveTab={(tab) => {
          setViewMode('DASHBOARD');
          setActiveTab(tab);
          scrollToTabSection(tab);
        }}
        onLogoClick={() => {
          setViewMode('DASHBOARD');
          setActiveTab(isAdvertiser ? 'campaigns' : 'my-pods');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        // Demo-only role preview; real admin rights come from the server-verified claim.
        onSwitchRole={CLIENT_DEMO_MODE ? handleSwitchRole : undefined}
        onOpenBankModal={() => setShowBankModal(true)}
        onOpenAddFundsModal={() => setShowAddFundsModal(true)}
        onOpenEditProfile={() => setShowEditProfileModal(true)}
        onOpenSubmitPerk={() => {
          if (!currentUser || currentUser.id === 'usr_guest') {
            setOpenSubmitPerkDirectly(true);
            handleOpenAuth('LOGIN');
          } else {
            setViewMode('DASHBOARD');
            setActiveTab('perks');
            setOpenSubmitPerkDirectly(true);
            scrollToTabSection('perks');
          }
        }}
        onOpenAdvertiser={handleOpenAdvertiser}
        onExitToLanding={() => setViewMode('LANDING')}
        onOpenAbout={() => setShowAboutModal(true)}
        onOpenHowItWorks={() => setShowHowItWorksModal(true)}
        onOpenFaq={() => setShowFaqModal(true)}
        onOpenContact={() => setShowContactModal(true)}
        onLogout={handleLogout}
        onOpenKycModal={() => setShowKycModal(true)}
        hasWelcomeMatch={hasWelcomeMatch}
        onOpenHardshipModal={(tab = 'hardship') => {
          setHardshipModalTab(tab);
          setShowHardshipModal(true);
        }}
        onOpenPodDetail={(podId) => {
          const pod = myPods.find(p => p.id === podId) || allPods.find(p => p.id === podId);
          if (pod) {
            setSelectedPodDetail(pod);
          }
        }}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* Courier Sleeve QR Scan Attribution Banner */}
        {scannedSleeveNotice && (
          <div className="bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 rounded-2xl p-4 sm:p-5 text-slate-950 shadow-lg border border-amber-500/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fade-in">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-slate-950 rounded-xl text-amber-400 shrink-0 shadow-md">
                <QrCode className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-black text-slate-950 text-sm sm:text-base">
                    You Scanned a Courier Apparel Sleeve QR Code!
                  </span>
                  <span className="px-2 py-0.5 bg-slate-950 text-amber-300 font-black text-[10px] rounded-full uppercase font-mono">
                    Verified Sleeve Scan
                  </span>
                </div>
                <p className="text-slate-900 mt-1 max-w-2xl text-xs sm:text-sm font-medium leading-relaxed">
                  Welcome to MutualPool! Every delivery courier on our fleet wears high-visibility apparel printed with <strong>"Advertise with us"</strong> and this scannable QR code to connect street pedestrians directly with sponsor brands and courier mutual aid.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  setViewMode('ADVERTISER');
                  setScannedSleeveNotice(false);
                }}
                className="flex-1 sm:flex-initial px-4 py-2.5 bg-slate-950 hover:bg-slate-900 text-amber-300 font-black text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
              >
                <span>Explore Brand Apparel & Sponsoring</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setScannedSleeveNotice(false)}
                className="p-2 rounded-xl text-slate-900 hover:bg-black/10 transition-colors cursor-pointer"
                title="Dismiss Notice"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Account restricted over an unsettled missed deposit (default controls) */}
        {!isAdvertiser && activeUser.accountRestriction?.status === 'RESTRICTED' && (
          <div id="account-restriction-banner" className="bg-rose-50 border-2 border-rose-300 rounded-xl p-4 sm:p-5 shadow-xs flex items-start gap-3 text-xs">
            <div className="p-2.5 bg-rose-100 rounded-lg text-rose-800 shrink-0 mt-0.5">
              <Lock className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <div className="font-extrabold text-sm text-rose-950">{t('restriction.title')}</div>
              <p className="text-rose-900/90 leading-relaxed">{t('restriction.body')}</p>
              <div className="inline-block font-mono font-bold text-rose-900 bg-rose-100 border border-rose-200 rounded-full px-2.5 py-0.5">
                {t('restriction.owed', { amount: `$${(activeUser.accountRestriction.owedUsd || 0).toFixed(2)}` })}
              </div>
            </div>
          </div>
        )}

        {/* Financial Hardship Hold & Repayment Alert Banner (Couriers & Admin only) */}
        {!isAdvertiser && activeUser.isHardshipInactive && (
          <div className="bg-amber-50 border-2 border-amber-400 rounded-xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-amber-100 rounded-lg text-amber-800 shrink-0 mt-0.5">
                <HeartHandshake className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-amber-950 text-sm">
                    {t('dash.hardshipAlertTitle')}
                  </span>
                  <span className="px-2.5 py-0.5 bg-amber-200 text-amber-900 font-bold text-[10px] rounded-full uppercase font-mono border border-amber-300">
                    {t('dash.onHold')}
                  </span>
                </div>
                <p className="text-amber-800 mt-1 max-w-3xl leading-relaxed">
                  {t('dash.hardshipAlertDesc')}
                </p>
                <div className="mt-2 flex items-center gap-3 font-mono text-xs text-amber-950 font-bold">
                  <span>{t('dash.owedBalance', { amount: (activeUser.hardshipOwedUsd || 0).toFixed(2) })}</span>
                </div>
              </div>
            </div>

            <button
              onClick={handleRepayHardship}
              disabled={repayingHardship}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow-xs transition-all flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <DollarSign className="w-4 h-4" />
              <span>{repayingHardship ? t('dash.processing') : t('dash.payAndReactivate', { amount: (activeUser.hardshipOwedUsd || 0).toFixed(2) })}</span>
            </button>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* ROLE-BASED DASHBOARD HERO / COMMAND BANNER                   */}
        {/* ------------------------------------------------------------- */}
        {isAdvertiser ? (
          /* BRAND ADVERTISER COMMAND CENTER BANNER (Strictly Advertising Content) */
          <div className="bg-gradient-to-br from-white via-amber-50/40 to-amber-100/30 rounded-2xl border border-amber-200 p-5 sm:p-6 shadow-xs relative overflow-hidden">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-mono font-extrabold text-amber-900 bg-amber-100 px-2.5 py-0.5 rounded-full border border-amber-300 flex items-center gap-1.5 shadow-2xs">
                    <Megaphone className="w-3.5 h-3.5 text-amber-700" />
                    <span>Role: Brand Advertiser (Advertising & Sponsored Gear Only)</span>
                  </span>
                  <button
                    onClick={() => setShowEditProfileModal(true)}
                    className="text-xs text-gray-500 hover:text-amber-800 hover:underline flex items-center gap-1 cursor-pointer font-medium"
                    title="Edit Brand Profile"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Edit Profile</span>
                  </button>
                </div>
                <h2 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">
                  {activeUser.displayName || 'Brand Campaign Sponsor'}
                </h2>
                <p className="text-xs sm:text-sm text-gray-600 mt-1 max-w-2xl leading-relaxed">
                  Manage sponsored courier apparel campaigns, monitor live delivery impressions, allocate escrow budgets, and customize gear for brand ambassadors.
                </p>
              </div>

              {/* Quick Actions for Advertiser */}
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCreateCampaignModal(true)}
                  className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition-all shadow-xs flex items-center gap-2 cursor-pointer active:scale-95"
                >
                  <PlusCircle className="w-4 h-4 text-slate-950" />
                  <span>Launch New Campaign</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenAdvertiser('metrics')}
                  className="px-4 py-2.5 rounded-xl bg-white hover:bg-amber-50 text-gray-900 border border-amber-300 font-bold text-xs transition-all shadow-2xs flex items-center gap-2 cursor-pointer"
                >
                  <BarChart3 className="w-4 h-4 text-amber-600" />
                  <span>Advertiser Portal & Analytics</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenAdvertiser('media-kit')}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-300 hover:bg-slate-200 text-slate-900 font-bold text-xs transition-all shadow-xs flex items-center gap-2 cursor-pointer"
                >
                  <Megaphone className="w-4 h-4" />
                  <span>Media Kit & Proposals</span>
                </button>
              </div>
            </div>

            {/* Advertiser KPI Cards */}
            <div className="mt-6 pt-5 border-t border-amber-200/80 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-2xs">
                <span className="text-gray-500 text-[10px] block font-bold uppercase tracking-wider">Active Campaigns</span>
                <span className="font-extrabold text-gray-900 font-mono text-base sm:text-lg block mt-0.5">
                  {campaigns.filter(c => c.status === 'active' || c.status === 'recruiting').length} Active
                </span>
                <span className="text-[10px] text-gray-400 block mt-0.5">Recruiting or running now</span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-2xs">
                <span className="text-gray-500 text-[10px] block font-bold uppercase tracking-wider">Pending MutualPool Review</span>
                <span className="font-extrabold text-amber-700 font-mono text-base sm:text-lg block mt-0.5">
                  {campaigns.filter(c => c.status === 'pending').length} Pending
                </span>
                <span className="text-[10px] text-gray-400 block mt-0.5">Visible to couriers once approved</span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-2xs">
                <span className="text-gray-500 text-[10px] block font-bold uppercase tracking-wider">Enrolled Brand Ambassadors</span>
                <span className="font-extrabold text-[#005FB8] font-mono text-base sm:text-lg block mt-0.5">
                  {campaigns.reduce((sum, c) => sum + (c.activeCouriersCount || 0), 0)} Couriers
                </span>
                <span className="text-[10px] text-gray-400 block mt-0.5">Across your campaigns</span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-2xs">
                <span className="text-gray-500 text-[10px] block font-bold uppercase tracking-wider">Shifts Logged This Session</span>
                <span className="font-extrabold text-emerald-700 font-mono text-base sm:text-lg block mt-0.5">
                  {campaignShifts.length} Shifts
                </span>
                <span className="text-[10px] text-gray-400 block mt-0.5">Server-verified completions</span>
              </div>
            </div>
          </div>
        ) : (
          /* COURIER & ADMIN DASHBOARD HERO */
          <div className="bg-white border border-[#DDE1E6] rounded-xl p-5 shadow-xs relative overflow-hidden">
            {/* Admin Quick Console Header (Only visible to Admin) */}
            {isAdmin && (
              <div className="mb-5 p-3 rounded-xl bg-purple-50 border border-purple-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-purple-100 rounded-lg text-purple-700 shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-purple-950 text-sm">Role: Platform Administrator</span>
                      <span className="px-2 py-0.5 bg-purple-200 text-purple-900 rounded-md font-black text-[10px] uppercase font-mono tracking-wider">
                        All Features Unlocked
                      </span>
                    </div>
                    <p className="text-purple-700 text-xs mt-0.5">
                      Full access to Mutual Pods, Member Perks, Brand Campaigns & Studio, Immutable Audit Ledger, and Admin Operations.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('admin-ops');
                      scrollToTabSection('admin-ops');
                    }}
                    className="px-3.5 py-2 rounded-lg bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs shadow-2xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Admin Ops Console</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenAdvertiser('metrics')}
                    className="px-3.5 py-2 rounded-lg bg-white hover:bg-purple-100 text-purple-900 border border-purple-300 font-bold text-xs shadow-2xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-amber-600" />
                    <span>Advertiser Portal</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4">
              
              {/* User Greeting & Badges */}
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <button
                    onClick={() => setShowEditProfileModal(true)}
                    title="Click to change your primary gig platform (or Non-essential/Other) or role"
                    className="text-xs font-mono font-bold text-[#005FB8] bg-blue-50 hover:bg-blue-100 px-2.5 py-0.5 rounded-full border border-blue-200 transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <span>{hasFleet(activeUser.platform) ? t('dash.fleetMember', { platform: activeUser.platform }) : t('dash.memberBadge')}</span>
                    <Pencil className="w-3 h-3 text-[#005FB8]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEditProfileModal(true)}
                    title="Click to edit member join date and verified tenure"
                    className="text-xs font-mono text-[#6B7280] hover:text-[#005FB8] hover:bg-gray-100 px-2 py-0.5 rounded-md transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <span>
                      {activeUser.accountAgeDays === 1
                        ? t('dash.accountTenureSingular')
                        : t('dash.accountTenure', { count: activeUser.accountAgeDays })}
                    </span>
                  </button>
                </div>
                <h2 className="text-2xl font-bold text-[#111827]">
                  {t('dash.welcomeUser', { name: activeUser.displayName })}
                </h2>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <p className="text-xs text-[#6B7280]">
                    {directPayOn
                      ? <>Members of your pods pay each other directly. MutualPool keeps the record.</>
                      : bankPaymentsOn
                      ? <>Weekly contributions are paid from your linked bank.</>
                      : <>{t('dash.fdicBalance')} <strong className="text-emerald-700 font-mono">${activeUser.treasury.balanceUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong></>}
                  </p>
                  {hasWelcomeMatch && !bankPaymentsOn && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-300 px-2.5 py-0.5 rounded-full shadow-2xs">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600 fill-emerald-600 animate-pulse" />
                      {t('dash.welcomeMatchCredited', { amount: activeUser.welcomeMatchAmountUsd || 20 })}
                    </span>
                  )}
                </div>
              </div>

              {/* Quick Action Controls */}
              <div className="flex flex-wrap items-center gap-2.5">
                {setupGuidePending && setupGuide && (
                  // Setup guide: stays until everything is done and the member is in a pod.
                  <button
                    type="button"
                    onClick={() => setShowSetupGuide(v => !v)}
                    aria-expanded={showSetupGuide}
                    className="relative px-4 py-2 rounded-lg bg-[#005FB8] hover:bg-[#004a91] text-white font-bold text-xs transition-colors flex items-center gap-2 shadow-md cursor-pointer active:scale-95 ring-2 ring-[#005FB8]/25 ring-offset-1"
                    title="What's left before your pod can go live"
                  >
                    <ListChecks className="w-4 h-4 text-white" />
                    <span>Setup guide</span>
                    <span className="px-1.5 py-0.5 rounded bg-white/20 text-[10px] font-mono font-extrabold">
                      {setupGuide.doneCount}/{setupGuide.total}
                    </span>
                    {!showSetupGuide && <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />}
                  </button>
                )}
                {directPayOn ? (
                  // Direct Pay: no top-ups, Treasury or Hardship Fund; members add how they get paid.
                  <button
                    type="button"
                    onClick={() => setShowPayoutMethodsModal(true)}
                    className={!directPayNeedsAction
                      ? 'px-3.5 py-2 rounded-lg bg-white hover:bg-gray-50 text-[#111827] border border-[#DDE1E6] font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer'
                      : `px-3.5 py-2 rounded-lg ${feesOverdue ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'} text-white font-bold text-xs transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95`}
                    title="Where pod members pay you, and the card or bank for MutualPool's fees"
                  >
                    <Wallet className={`w-4 h-4 ${!directPayNeedsAction ? 'text-[#005FB8]' : 'text-white'}`} />
                    <span>{directPayLabel}</span>
                  </button>
                ) : bankPaymentsOn ? (
                  // Bank payments: no top-ups or Treasury; the Hardship Fund is paused.
                  bankPaymentsReady ? (
                    <button
                      type="button"
                      onClick={openPaymentSetup}
                      className="px-3.5 py-2 rounded-lg bg-white hover:bg-gray-50 text-[#111827] border border-[#DDE1E6] font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <Landmark className="w-4 h-4 text-[#005FB8]" />
                      <span>{bankPayments?.bankName ? `${bankPayments.bankName}${bankPayments.bankMask ? ` ••${bankPayments.bankMask}` : ''}` : 'Bank linked'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={openPaymentSetup}
                      className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95"
                      title="Verify your details and link your bank to create or join pods"
                    >
                      <Landmark className="w-4 h-4 text-white" />
                      <span>Set up bank payments</span>
                    </button>
                  )
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowAddFundsModal(true)}
                      className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95"
                      title="Add funds to your MutualPool account via bank or card"
                    >
                      <Wallet className="w-4 h-4 text-white" />
                      <span>+ Add Funds</span>
                    </button>

                    <button
                      onClick={() => setShowBankModal(true)}
                      className="px-3.5 py-2 rounded-lg bg-white hover:bg-gray-50 text-[#111827] border border-[#DDE1E6] font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <Building2 className="w-4 h-4 text-[#005FB8]" />
                      <span>{activeUser.externalBank.status === 'LINKED' ? t('dash.bankLinked', { bankName: activeUser.externalBank.bankName }) : t('dash.depositFundsInTreasury')}</span>
                    </button>

                    <button
                      onClick={() => setShowHardshipModal(true)}
                      className="px-3.5 py-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#005FB8] border border-blue-200 font-bold text-xs transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <HeartHandshake className="w-4 h-4 text-[#005FB8]" />
                      <span>{t('dash.requestHardshipFund')}</span>
                    </button>
                  </>
                )}

                {!directPayOn && <button
                  type="button"
                  onClick={() => setShowJoinPodModal(true)}
                  className="px-4 py-2 rounded-lg bg-white hover:bg-blue-50 text-[#005FB8] border border-[#005FB8] font-bold text-xs transition-colors flex items-center gap-2 shadow-xs cursor-pointer"
                  title={t('sr.intro')}
                >
                  <Users className="w-4 h-4" />
                  <span>{t('fa.joinPod')}</span>
                </button>}

                <button
                  onClick={() => setShowCreatePodModal(true)}
                  className={`px-4 py-2 rounded-lg font-bold text-xs transition-colors flex items-center gap-2 shadow-xs cursor-pointer ${
                    isPodCreationLimitReached
                      ? 'bg-slate-700 hover:bg-slate-800 text-white'
                      : 'bg-slate-100 border border-slate-300 hover:bg-slate-200 text-slate-900'
                  }`}
                  title={isPodCreationLimitReached ? 'Maximum created pod limit reached (3/3)' : 'Create a new mutual savings pod'}
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>{t('dash.createNewPodBtn')}</span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-extrabold ${
                    isPodCreationLimitReached ? 'bg-rose-500 text-white' : 'bg-white text-slate-700 border border-slate-300'
                  }`}>
                    {createdPodsCount}/3
                  </span>
                </button>
              </div>

            </div>

            {/* Metrics summary row */}
            <div className="mt-5 pt-4 border-t border-[#E2E8F0] grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
              <div>
                <span className="text-[#6B7280] text-[10px] block font-medium">{t('dash.activePodsMetric')}</span>
                <span className="font-extrabold text-[#111827] font-mono text-sm">{t('dash.podsCount', { count: myPods.length })}</span>
              </div>

              <div>
                <span className="text-[#6B7280] text-[10px] block font-medium">{t('dash.podsCreatedLimit')}</span>
                <span className={`font-extrabold font-mono text-sm inline-flex items-center gap-1 ${
                  isPodCreationLimitReached ? 'text-rose-600' : 'text-[#111827]'
                }`}>
                  {t('dash.podsCreatedMax', { count: createdPodsCount })}
                  {isPodCreationLimitReached && (
                    <span className="text-[10px] font-bold text-rose-600 uppercase tracking-tight bg-rose-50 px-1.5 py-0.2 rounded border border-rose-200">
                      {t('dash.max')}
                    </span>
                  )}
                </span>
              </div>

              <div>
                <span className="text-[#6B7280] text-[10px] block font-medium">{t('dash.memberStatus')}</span>
                {activeUser.kycStatus === 'VERIFIED' ? (
                  <button
                    type="button"
                    onClick={() => setShowKycModal(true)}
                    className="font-extrabold font-mono text-xs text-emerald-700 hover:underline inline-flex items-center gap-1"
                    title="Verified via Stripe Identity — view your verification details"
                  >
                    <span>{t('dash.verifiedMember')}</span>
                    <ExternalLink className="w-3 h-3 text-emerald-600 shrink-0" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowKycModal(true)}
                    className="font-extrabold font-mono text-xs text-amber-700 hover:text-amber-900 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    title="Verification Pending — Click to complete Stripe Identity KYC"
                  >
                    <span>{activeUser.kycStatus === 'PENDING' ? t('dash.kycPending') : t('dash.verifyIdentity')}</span>
                    <ExternalLink className="w-3 h-3 text-amber-600 shrink-0" />
                  </button>
                )}
              </div>

              <div>
                <span className="text-[#6B7280] text-[10px] block font-medium">{directPayOn ? 'Get paid by' : bankPaymentsOn ? 'Bank payments' : t('dash.stripeTreasuryAccount')}</span>
                {directPayOn ? (
                  <button
                    type="button"
                    onClick={() => setShowPayoutMethodsModal(true)}
                    className={`font-mono text-xs hover:underline inline-flex items-center gap-1 max-w-full ${payoutMethodsShort ? 'text-[#111827]' : 'text-amber-700 font-bold'}`}
                  >
                    <span className="truncate">{payoutMethodsShort || 'Add'}</span>
                  </button>
                ) : bankPaymentsOn ? (
                  <button
                    type="button"
                    onClick={openPaymentSetup}
                    className={`font-mono text-xs hover:underline inline-flex items-center gap-1 max-w-full ${bankPaymentsReady ? 'text-[#111827]' : 'text-amber-700 font-bold'}`}
                  >
                    <span className="truncate">{bankPaymentsReady ? (bankPayments?.bankName || 'Bank linked') : bankPayments?.needsReconnect ? 'Reconnect' : 'Set up'}</span>
                  </button>
                ) : (
                <button
                  type="button"
                  onClick={() => setShowBankModal(true)}
                  className="font-mono text-[#111827] text-xs hover:text-[#005FB8] hover:underline inline-flex items-center gap-1 max-w-full"
                  title="Treasury & payouts"
                >
                  <span className="truncate">{activeUser.treasury.stripeFinAccountId || t('dash.activeTreasury')}</span>
                  <ExternalLink className="w-3 h-3 text-gray-400 shrink-0" />
                </button>
                )}
              </div>

              <div>
                <span className="text-[#6B7280] text-[10px] block font-medium">{directPayOn ? 'Payments' : bankPaymentsOn ? 'Missed-week cover' : t('dash.contingencyMatch')}</span>
                {directPayOn ? (
                  <span className="font-semibold text-emerald-700 font-mono text-xs" title="A payment counts once the member receiving it confirms it arrived">Confirmed by recipient</span>
                ) : bankPaymentsOn ? (
                  <span className="font-semibold text-emerald-700 font-mono text-xs" title="If a member's debit fails, MutualPool's reserve pays the recipient">MutualPool reserve</span>
                ) : hasWelcomeMatch ? (
                  <span className="font-extrabold text-emerald-700 font-mono text-xs inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600 fill-emerald-600" />
                    {t('dash.contingencyCredited', { amount: activeUser.welcomeMatchAmountUsd || 20 })}
                  </span>
                ) : (
                  <span className="font-semibold text-emerald-600 font-mono text-xs inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-emerald-500" />
                    {t('dash.contingencyAvailable')}
                  </span>
                )}
              </div>

              <div>
                <span className="text-[#6B7280] text-[10px] block font-medium">{t('dash.completedPodCycles')}</span>
                <span className="font-extrabold text-[#005FB8] font-mono text-sm">{t('dash.completedCount', { count: activeUser.completedPodsCount })}</span>
              </div>
            </div>

            {/* Weekly Savings Contributions Line Chart (Last 3 Months) */}
            <div className="mt-5 pt-5 border-t border-[#E2E8F0]">
              <WeeklySavingsChart
                currentUser={activeUser}
                myPods={myPods}
                onExplorePods={() => {
                  setActiveTab('explore-pods');
                  scrollToTabSection('explore-pods');
                }}
              />
            </div>
          </div>
        )}

        {/* Financial Awareness, Savings Range and the five principles (Couriers & Admin only) */}
        {!isAdvertiser && currentUser && (
          <SavingsJourneyCard
            view={financialView}
            onOpenFinancialAwareness={() => setShowFinancialAwarenessModal(true)}
            onJoinPod={() => setShowJoinPodModal(true)}
            onCreatePod={() => openCreatePodFromProfile(financialView)}
          />
        )}

        {/* Direct Pay: members pay each other. No balances, debits or sweeps to show. */}
        {!isAdvertiser && directPayOn && (
          <DirectPayOverview
            refreshKey={myPods}
            onOpenPod={(podId) => {
              const pod = myPods.find(p => p.id === podId);
              if (pod) setSelectedPodDetail(pod);
            }}
          />
        )}

        {/* FDIC Disclosure Notice Banner (Couriers & Admin only) */}
        {!isAdvertiser && !directPayOn && <FDICNoticeBanner />}

        {/* Synchronized Platform Settlement Heartbeat (Couriers & Admin only) */}
        {!isAdvertiser && !directPayOn && <PlatformScheduleBanner onRefreshData={fetchAppData} currentUser={activeUser} />}

        {/* Member-Specific Upcoming Automated Payments (Couriers & Admin only) */}
        {!isAdvertiser && !directPayOn && (
          <UpcomingPayments
            currentUser={activeUser}
            myPods={myPods}
            onExplorePods={() => {
              setActiveTab('explore-pods');
              scrollToTabSection('explore-pods');
            }}
            onOpenPodDetail={(pod) => setSelectedPodDetail(pod)}
          />
        )}

        {/* ------------------------------------------------------------- */}
        {/* ROLE-GATED TAB CONTENTS                                      */}
        {/* ------------------------------------------------------------- */}
        <div id="main-tab-content" data-section="main-tab-content" className="scroll-mt-24 sm:scroll-mt-28 space-y-6">

          {/* 1 & 2. MY MUTUAL PODS & EXPLORE PODS TABS (Couriers & Admin only) */}
          {!isAdvertiser && (activeTab === 'my-pods' || activeTab === 'explore-pods') && (
            <div 
              id={activeTab === 'my-pods' ? 'section-my-pods' : 'section-explore-pods'} 
              data-section={activeTab}
              className="scroll-mt-24 sm:scroll-mt-28 min-h-[450px]"
            >
              <SwipeablePodContainer
                activeTab={activeTab}
                onTabChange={(tab) => {
                  setActiveTab(tab);
                  scrollToTabSection(tab);
                }}
                myPods={myPods}
                explorePods={explorePods}
                activeUser={activeUser}
                onSelectPod={(p, initialTab) => {
                  setSelectedPodDetail(p);
                  setSelectedPodDetailTab(initialTab || 'rotation');
                }}
                onJoinPod={handleJoinPod}
                joiningPodIds={joiningPodIds}
                onLeavePod={handleLeavePod}
                onSignAgreement={(p) => setAgreementPod(p)}
                onOpenCreatePod={() => setShowCreatePodModal(true)}
              />
            </div>
          )}

          {/* 3. PERKS MARKETPLACE TAB (Couriers & Admin only) */}
          {!isAdvertiser && activeTab === 'perks' && (
            <div id="section-perks" data-section="perks" className="scroll-mt-24 sm:scroll-mt-28 min-h-[500px]">
              <PerksMarketplace
                currentUser={currentUser || {
                  id: 'usr_guest',
                  email: '',
                  displayName: 'Guest Partner',
                  avatarUrl: avatarUrlFor('Guest Partner'),
                  platform: 'Partner Provider',
                  role: 'RIDER',
                  accountAgeDays: 0,
                  kycStatus: 'UNVERIFIED',
                  treasury: { stripeAccountId: '', stripeFinAccountId: '', balanceUsd: 0, pendingInboundUsd: 0, totalPayoutsReceivedUsd: 0, fdicPassThroughEligible: false, status: 'UNINITIALIZED' },
                  externalBank: { bankName: '', last4: '', routingNumber: '', accountType: 'CHECKING', status: 'NOT_LINKED' },
                  completedPodsCount: 0,
                }}
                initialOpenSubmitModal={openSubmitPerkDirectly}
                onClearInitialSubmitModal={() => setOpenSubmitPerkDirectly(false)}
                onSelectUser={handleAuthSuccess}
                onOpenAuth={handleOpenAuth}
              />
            </div>
          )}

          {/* 4. AD CAMPAIGNS TAB (All Roles: Advertisers, Couriers, and Admins) */}
          {showCampaigns && activeTab === 'campaigns' && (
            <div id="section-campaigns" data-section="campaigns" className="scroll-mt-24 sm:scroll-mt-28 min-h-[450px]">
              <CampaignsPage
                currentUser={currentUser}
                campaigns={campaigns}
                participations={participations}
                activeShiftSession={activeShiftSession}
                onApplyParticipation={handleApplyParticipation}
                onStartShift={handleStartShift}
                onUpdateShiftSession={handleUpdateShiftSession}
                onCompleteShift={handleCompleteShift}
                onOpenAuth={handleOpenAuth}
                onOpenAdvertiser={handleOpenAdvertiser}
                onOpenCreateCampaign={() => setShowCreateCampaignModal(true)}
                onChangeCampaignStatus={handleChangeCampaignStatus}
                onStartPod={() => {
                  setActiveTab('my-pods');
                  scrollToTabSection('my-pods');
                  setShowCreatePodModal(true);
                }}
              />
            </div>
          )}

          {/* 5. AUDIT LOG LEDGER TAB (Couriers & Admin only) */}
          {!isAdvertiser && activeTab === 'audit-log' && (
            <div id="section-audit-log" data-section="audit-log" className="scroll-mt-24 sm:scroll-mt-28 min-h-[450px]">
              <AuditLogViewer />
            </div>
          )}

          {/* 6. OPERATIONS & WEBHOOKS TAB (Admin Only) */}
          {isAdmin && activeTab === 'admin-ops' && currentUser && (
            <div id="section-admin-ops" data-section="admin-ops" className="scroll-mt-24 sm:scroll-mt-28 min-h-[450px]">
              <AdminOpsView
                currentUser={currentUser}
                allUsers={allUsers}
                allPods={allPods}
                onRefreshData={fetchAppData}
              />
            </div>
          )}
        </div>

        {/* Role Guard Fallback: If Advertiser hits a non-advertising tab */}
        {isAdvertiser && activeTab !== 'campaigns' && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-8 text-center max-w-xl mx-auto shadow-xs">
            <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center mx-auto mb-3">
              <Megaphone className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-black text-gray-950 mb-1">Advertiser Role Restriction</h3>
            <p className="text-xs text-gray-600 mb-4 leading-relaxed">
              As a user with the Advertiser role, your account can only see and access advertising related content: brand apparel campaigns, the custom gear studio, and campaign performance analytics.
            </p>
            <button
              onClick={() => setActiveTab('campaigns')}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition-colors shadow-xs cursor-pointer inline-flex items-center gap-2"
            >
              <Shirt className="w-4 h-4 text-slate-950" />
              <span>Return to Campaigns & Gear Studio</span>
            </button>
          </div>
        )}

        {/* Role Guard Fallback: If non-admin hits admin-ops */}
        {!isAdmin && activeTab === 'admin-ops' && (
          <div className="bg-rose-50 border border-rose-300 rounded-2xl p-8 text-center max-w-xl mx-auto shadow-xs">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center mx-auto mb-3">
              <Lock className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-black text-gray-950 mb-1">Administrator Access Required</h3>
            <p className="text-xs text-gray-600 mb-4 leading-relaxed">
              Platform administration, delinquency resolution, and test webhooks are restricted to users with the Admin role.
            </p>
            <button
              onClick={() => setActiveTab(isAdvertiser ? 'campaigns' : 'my-pods')}
              className="px-5 py-2.5 rounded-xl bg-slate-100 border border-slate-300 hover:bg-slate-200 text-slate-900 font-bold text-xs transition-colors shadow-xs cursor-pointer inline-flex items-center gap-2"
            >
              <span>Return to {isAdvertiser ? 'Campaigns & Gear' : 'My Pods'}</span>
            </button>
          </div>
        )}

      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-[#DDE1E6] py-6 text-center text-xs text-[#6B7280] mt-12">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>© {new Date().getFullYear()} <LegalEntityName />. {t('footer.allRightsReserved')}</span>
          <div className="flex items-center gap-4 text-xs font-medium">
            <button onClick={() => setShowAboutModal(true)} className="hover:text-[#005FB8] transition-colors cursor-pointer">
              {t('nav.about')}
            </button>
            <span>•</span>
            <button onClick={() => setShowHowItWorksModal(true)} className="hover:text-[#005FB8] transition-colors cursor-pointer">
              {t('nav.rules')}
            </button>
            <span>•</span>
            <button onClick={() => setShowFaqModal(true)} className="hover:text-[#005FB8] font-bold text-[#005FB8] transition-colors cursor-pointer flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5 text-[#005FB8]" />
              <span>{t('nav.faq')}</span>
            </button>
            <span>•</span>
            <button onClick={() => setShowContactModal(true)} className="hover:text-[#005FB8] transition-colors cursor-pointer">
              {t('nav.contact')}
            </button>
            <span>•</span>
            <button type="button" onClick={() => openReportProblem()} className="hover:text-[#005FB8] transition-colors cursor-pointer">
              {t('feedback.reportLink' as any)}
            </button>
            <span>•</span>
            <a href="/privacy" target="_blank" rel="noreferrer" className="hover:text-[#005FB8] transition-colors">
              {t('footer.privacy')}
            </a>
            <span>•</span>
            <a href="/terms" target="_blank" rel="noreferrer" className="hover:text-[#005FB8] transition-colors">
              {t('footer.terms')}
            </a>
          </div>
          <span>{t('dash.fdicInsuredFooter')}</span>
        </div>
      </footer>

      {/* MODALS */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={handleCloseAuth}
        allUsers={allUsers}
        onSelectUser={handleAuthSuccess}
        onRegistered={handleAuthSuccess}
        initialMode={authInitialMode}
      />

      {showBankModal && currentUser && (
        <Suspense fallback={null}>
          <StripeBankModal
            user={currentUser}
            onClose={() => setShowBankModal(false)}
            onBankLinked={async (updatedUser) => {
              if (updatedUser) {
                setCurrentUser(updatedUser);
                await saveUserToFirestore(updatedUser).catch(console.error);
                await syncUserWithBackend(updatedUser);
              }
              setShowBankModal(false);
              fetchAppData(updatedUser?.id);
            }}
          />
        </Suspense>
      )}

      {showAddFundsModal && currentUser && (
        <Suspense fallback={null}>
          <AddFundsModal
            isOpen={showAddFundsModal}
            user={currentUser}
            defaultAmount={addFundsForPod ?? undefined}
            purpose={addFundsForPod ? `Add at least $${addFundsForPod} to create your pod.` : undefined}
            onClose={() => { setShowAddFundsModal(false); setAddFundsForPod(null); }}
            onSuccess={async (updatedUser) => {
              askFeedback('funds_added');
              if (updatedUser) {
                setCurrentUser(updatedUser);
                await saveUserToFirestore(updatedUser).catch(console.error);
                await syncUserWithBackend(updatedUser);
              }
              fetchAppData(updatedUser?.id);
            }}
          />
        </Suspense>
      )}

      {showFinancialAwarenessModal && currentUser && (
        <Suspense fallback={null}>
          <FinancialAwarenessModal
            isOpen={showFinancialAwarenessModal}
            onClose={() => setShowFinancialAwarenessModal(false)}
            onSaved={(view) => setFinancialView(view)}
            onJoinPod={() => { setShowFinancialAwarenessModal(false); setShowJoinPodModal(true); }}
            onCreatePod={(view) => openCreatePodFromProfile(view)}
          />
        </Suspense>
      )}

      {showJoinPodModal && currentUser && (
        <Suspense fallback={null}>
          <JoinPodModal
            isOpen={showJoinPodModal}
            onClose={() => setShowJoinPodModal(false)}
            onJoinPod={(pod, inviteCode) => handleJoinPod(pod, inviteCode)}
            onCreatePod={() => { setShowJoinPodModal(false); setShowCreatePodModal(true); }}
            joiningPodIds={joiningPodIds}
            onOpenFinancialAwareness={() => { setShowJoinPodModal(false); setShowFinancialAwarenessModal(true); }}
            onExplorePods={() => {
              setShowJoinPodModal(false);
              setActiveTab('explore-pods');
              scrollToTabSection('explore-pods');
            }}
          />
        </Suspense>
      )}

      {showCreatePodModal && currentUser && (
        <Suspense fallback={null}>
          <CreatePodModal
            user={currentUser}
            existingPods={allPods}
            userCreatedPodsCount={createdPodsCount}
            prefill={createPodPrefill ?? undefined}
            onClose={() => { setShowCreatePodModal(false); setCreatePodPrefill(null); clearPendingPodDraft(); }}
            onUserUpdated={handleUserUpdated}
            onOpenAddFunds={(amountUsd) => { setAddFundsForPod(amountUsd); setShowAddFundsModal(true); }}
            bankPayments={bankPaymentsOn ? { enabled: true, ready: bankPaymentsReady, ...(directPayOn ? { mode: 'DIRECT' as const } : {}) } : undefined}
            onOpenPaymentSetup={openPaymentSetup}
            onDebitMandateRequired={(message) => {
              setShowCreatePodModal(false);
              toast.warning(message, { title: 'Bank authorization needed' });
              setShowBankModal(true);
            }}
            onPodCreated={(newPod) => {
              if (newPod) { askFeedback('pod_created'); reportHeroConversion(); }
              setShowCreatePodModal(false);
              setCreatePodPrefill(null);
              if (newPod) {
                setAllPods((prev) => {
                  const exists = prev.some(p => p.id === newPod.id);
                  if (exists) return prev.map(p => p.id === newPod.id ? newPod : p);
                  return [newPod, ...prev];
                });
                setSelectedPodDetail(newPod);
                setActiveTab('my-pods');
              }
              fetchAppData();
            }}
          />
        </Suspense>
      )}

      {showKycModal && currentUser && (
        <Suspense fallback={null}>
          <KycVerificationModal
            user={currentUser}
            onClose={() => setShowKycModal(false)}
            onSuccess={(updatedUser) => {
              handleUserUpdated(updatedUser);
              setShowKycModal(false);
              fetchAppData();
            }}
          />
        </Suspense>
      )}
      {selectedPodDetail && currentUser && (
        <Suspense fallback={null}>
          <PodDetailModal
            pod={selectedPodDetail}
            initialTab={selectedPodDetailTab}
            currentUser={currentUser}
            allUsers={allUsers}
            onClose={() => setSelectedPodDetail(null)}
            onRefreshPod={fetchAppData}
            onOpenBankModal={() => setShowBankModal(true)}
            onRenewPod={(p) => {
              setSelectedPodDetail(null);
              setCreatePodPrefill({
                name: `${p.name.replace(/ · Round \d+$/, '')} · Round ${((p.name.match(/ · Round (\d+)$/)?.[1] ? Number(p.name.match(/ · Round (\d+)$/)?.[1]) : 1) + 1)}`,
                description: p.description,
                category: p.category,
                podType: p.podType,
                activationPolicy: p.activationPolicy,
                inviteWindowDays: p.inviteWindowDays,
                autoOpenOnExpire: p.autoOpenOnExpire,
                // The form lowers this to the most the creator may choose.
                sizeTier: p.sizeTier,
                depositTier: p.depositTier,
                renewedFromPodId: p.id,
              });
              setShowCreatePodModal(true);
            }}
            onOpenAgreementModal={() => {
              setAgreementPod(selectedPodDetail);
            }}
          />
        </Suspense>
      )}

      {agreementPod && currentUser && agreementPod.creatorPoolId && (
        <Suspense fallback={null}>
          <CreatorPoolAgreementModal pod={agreementPod} onClose={() => setAgreementPod(null)} />
        </Suspense>
      )}
      {agreementPod && currentUser && !agreementPod.creatorPoolId && (
        <Suspense fallback={null}>
          <PodAgreementModal
            pod={agreementPod}
            user={currentUser}
            seat={seatJoin && seatJoin.podId === agreementPod.id ? { inviteCode: seatJoin.inviteCode } : undefined}
            onClose={() => { setAgreementPod(null); setSeatJoin(null); }}
            onSigned={(updatedPod) => {
              if (seatJoin) toast.success(`You took the open seat in "${agreementPod.name}". Your payments are on the pod page.`, { title: 'Welcome to the pod' });
              setAgreementPod(null);
              setSeatJoin(null);
              if (updatedPod && updatedPod.id) {
                setAllPods(prev => prev.map(p => p.id === updatedPod.id ? mergePodObjects(p, updatedPod) : p));
                if (selectedPodDetail && selectedPodDetail.id === updatedPod.id) {
                  setSelectedPodDetail(prev => prev ? mergePodObjects(prev, updatedPod) : updatedPod);
                }
                savePodToFirestore(updatedPod).catch((err) => console.warn('Firestore pod agreement save warning:', err));
              }
              fetchAppData();
            }}
          />
        </Suspense>
      )}

      <AboutUsModal
        isOpen={showAboutModal}
        onClose={() => setShowAboutModal(false)}
      />

      <HowItWorksModal
        isOpen={showHowItWorksModal}
        onClose={() => setShowHowItWorksModal(false)}
      />

      <FaqModal
        isOpen={showFaqModal}
        onClose={() => setShowFaqModal(false)}
        onOpenContact={() => setShowContactModal(true)}
        onOpenHowItWorks={() => setShowHowItWorksModal(true)}
        onOpenVoiceGuide={() => {
          window.dispatchEvent(new CustomEvent('open-voice-agent'));
        }}
      />

      <ContactUsModal
        isOpen={showContactModal}
        onClose={() => setShowContactModal(false)}
      />

      <PrivacyPolicyModal
        isOpen={showPrivacyModal}
        onClose={() => setShowPrivacyModal(false)}
      />

      <TermsOfServiceModal
        isOpen={showTermsModal}
        onClose={() => setShowTermsModal(false)}
        onOpenPrivacy={() => setShowPrivacyModal(true)}
      />

      {/* Signed-in members must accept the current Terms before moving money */}
      {currentUser && currentUser.id !== 'usr_guest' && !hasAcceptedCurrentTerms(currentUser) && (
        <TermsAcceptanceGate
          user={currentUser}
          onAccepted={(u) => setCurrentUser(u)}
          onOpenTerms={() => setShowTermsModal(true)}
          onOpenPrivacy={() => setShowPrivacyModal(true)}
        />
      )}

      {/* Setup guide panel (dashboard only; see setupGuide above). */}
      {showSetupGuide && setupGuide && viewMode === 'DASHBOARD' && (
        <SetupGuidePanel
          guide={setupGuide}
          onClose={() => { setShowSetupGuide(false); setResumeSetupGuide(false); }}
          onAction={handleSetupGuideAction}
          onResendEmail={resendVerificationEmail}
          onRecheckEmail={recheckEmailVerified}
        />
      )}

      {currentUser && showPayoutMethodsModal && (
        <Suspense fallback={null}>
          <PayoutMethodsModal
            isOpen={showPayoutMethodsModal}
            onClose={() => setShowPayoutMethodsModal(false)}
            defaultName={currentUser.name || currentUser.displayName}
            onSaved={() => { void refreshBankPayments(); }}
            onFeesChanged={() => { void refreshBankPayments(); }}
          />
        </Suspense>
      )}

      {currentUser && (
        <Suspense fallback={null}>
          <EditProfileModal
            isOpen={showEditProfileModal}
            onClose={() => setShowEditProfileModal(false)}
            currentUser={currentUser}
            onUpdateUser={async (updatedUser) => {
              setCurrentUser(updatedUser);
              if (isAdvertiserUser(updatedUser)) {
                setActiveTab('campaigns');
              } else if (activeTab === 'campaigns' && !isAdminUser(updatedUser)) {
                setActiveTab('my-pods');
              } else if (!isAdminUser(updatedUser) && activeTab === 'admin-ops') {
                setActiveTab('my-pods');
              }
              await syncUserWithBackend(updatedUser);
            }}
          />
        </Suspense>
      )}

      {currentUser && (
        <HardshipRequestModal
          isOpen={showHardshipModal}
          onClose={() => setShowHardshipModal(false)}
          currentUser={currentUser}
          allUsers={allUsers}
          myPods={myPods}
          initialTab={hardshipModalTab}
          onRequestSubmitted={() => fetchAppData(currentUser.id)}
        />
      )}

      {showCreateCampaignModal && (
        <Suspense fallback={null}>
          <CreateCampaignModal
            isOpen={showCreateCampaignModal}
            onClose={() => setShowCreateCampaignModal(false)}
            onCreateCampaign={handleCreateCampaign}
          />
        </Suspense>
      )}

      {inviteCodeTargetPod && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#DDE1E6] rounded-xl max-w-md w-full p-6 shadow-2xl relative space-y-4 text-[#111827]">
            <button
              type="button"
              onClick={() => setInviteCodeTargetPod(null)}
              aria-label="Close invite code dialog"
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600"
            >
              ✕
            </button>

            <div className="flex items-center gap-2.5 text-[#005FB8]">
              <Lock className="w-5 h-5" />
              <h3 className="font-bold text-base">Private Trusted Circle Pod</h3>
            </div>

            <p className="text-xs text-[#6B7280]">
              <strong>"{inviteCodeTargetPod.name}"</strong> is a restricted Trusted Circle pod. Enter the 6-character private invite code provided by the pod creator ({inviteCodeTargetPod.creatorName}) to join:
            </p>

            {inviteCodeError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{inviteCodeError}</span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (inviteCodeInput.trim()) {
                  handleJoinPod(inviteCodeTargetPod, inviteCodeInput.trim().toUpperCase());
                }
              }}
              className="space-y-3"
            >
              <label htmlFor="pod-invite-code" className="sr-only">Invite code</label>
              <input
                id="pod-invite-code"
                type="text"
                required
                maxLength={8}
                placeholder="Enter Invite Code"
                value={inviteCodeInput}
                onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                className="w-full bg-white border border-gray-300 rounded-lg px-3.5 py-2.5 text-center font-mono font-bold text-base tracking-widest text-[#005FB8] uppercase focus:outline-none focus:border-[#005FB8]"
              />

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInviteCodeTargetPod(null)}
                  className="px-4 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={joiningPodIds.has(inviteCodeTargetPod.id)}
                  className="px-5 py-2 rounded-lg bg-slate-100 border border-slate-300 hover:bg-slate-200 disabled:opacity-60 text-slate-900 font-bold text-xs transition-colors shadow-xs"
                >
                  {joiningPodIds.has(inviteCodeTargetPod.id) ? 'Joining…' : 'Verify Code & Join Pod'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PWA Floating Install Banner */}
      <PWAInstallPrompt />

      {/* Voice AI Real-Time Assistant Agent */}
      <VoiceAgent
        directPay={directPayOn}
        onOpenPartners={handleOpenPartners}
        onOpenCreators={handleOpenCreators}
        onOpenCreatorDashboard={handleOpenCreatorHub}
        currentUser={currentUser}
        activeTab={activeTab}
        onNavigateTab={(tab) => {
          setActiveTab(tab);
          scrollToTabSection(tab);
        }}
        onOpenCreatePod={() => setShowCreatePodModal(true)}
        onOpenKyc={() => setShowKycModal(true)}
        onOpenBank={() => (directPayOn ? setShowPayoutMethodsModal(true) : setShowBankModal(true))}
        onOpenHardship={() => setShowHardshipModal(true)}
        onOpenAbout={() => setShowAboutModal(true)}
        onOpenHowItWorks={() => setShowHowItWorksModal(true)}
        onOpenContact={() => setShowContactModal(true)}
        onOpenAdvertiser={() => handleOpenAdvertiser('media-kit')}
        onOpenFaq={() => setShowFaqModal(true)}
      />

      {/* Real-time in-app chat drawer & floating button - only for authenticated members in dashboard */}
      {currentUser && currentUser.id !== 'usr_guest' && (
        <>
          <ChatDrawer currentUser={currentUser} />
          <ChatButton />
        </>
      )}

        </div>
      )}
      <FeedbackPrompt />
      <ReportProblemModal />
    </ChatProvider>
  );
}
