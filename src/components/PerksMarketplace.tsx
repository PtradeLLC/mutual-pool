import React, { useState, useEffect } from 'react';
import { User, Perk, PerkCategory, PerkStatus, PerkRedemptionType } from '../types';
import { useTranslation } from '../i18n';
import { useToast } from '../context/ToastContext';
import { savePerkToFirestore, deletePerkFromFirestore, subscribeToPerks } from '../lib/firestoreService';
import { INITIAL_PERKS } from '../data/initialData';
import { PerkImageUploadControl } from './PerkImageUploadControl';
import { Gift, Search, Filter, ExternalLink, Copy, Check, PlusCircle, ShieldCheck, HeartPulse, ShieldAlert, Car, Calculator, Smile, Zap, Sparkles, X, Pencil, Trash2, CheckCircle2, XCircle, Building2, UserCheck, AlertCircle, FileText, PauseCircle, PlayCircle, EyeOff, Image as ImageIcon, Lock } from 'lucide-react';

interface PerksMarketplaceProps {
  currentUser: User;
  initialOpenSubmitModal?: boolean;
  onClearInitialSubmitModal?: () => void;
  onSelectUser?: (user: User) => void;
  onOpenAuth?: (mode?: 'LOGIN' | 'REGISTER' | 'PHONE' | 'GOOGLE') => void;
  /** Opens the direct deposit setup, where the member gets the numbers for an earnings deposit. */
}

const CATEGORIES: (PerkCategory | 'All')[] = [
  'All',
  'Quick Meals & Food Trucks',
  'Coffee & Rest Stops',
  'Tires & Roadside Repair',
  'Car Wash & Detailing',
  'Fuel Delivery & EV Charging',
  'Phone & Data Deals',
  'Massage & Body Care',
  'Fitness & Recovery',
  'Laundry & Dry Cleaning',
  'Parking & Tolls',
  'Bike & Scooter Service',
  'Gear & Safety Equipment',
  'Grooming & Haircuts',
  'Childcare & Pet Care',
];

export const PerksMarketplace: React.FC<PerksMarketplaceProps> = ({ currentUser, initialOpenSubmitModal, onClearInitialSubmitModal, onSelectUser, onOpenAuth }) => {
  const { t } = useTranslation();
  const [perks, setPerks] = useState<Perk[]>([]);
  const [allAdminPerks, setAllAdminPerks] = useState<Perk[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<PerkCategory | 'All'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPerkForRedeem, setSelectedPerkForRedeem] = useState<Perk | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Partner Submitted Offers Dashboard State
  const [mySubmittedOffers, setMySubmittedOffers] = useState<Perk[]>([]);
  const [showPartnerDashboard, setShowPartnerDashboard] = useState(false);
  const [pendingSubmitModalAfterAuth, setPendingSubmitModalAfterAuth] = useState(false);

  // Admin CMS State
  const [showAdminTab, setShowAdminTab] = useState(false);
  const [adminStatusFilter, setAdminStatusFilter] = useState<'ALL' | 'APPROVED' | 'PENDING' | 'REJECTED' | 'SUSPENDED'>('ALL');
  const [adminSearch, setAdminSearch] = useState('');
  const [editingPerk, setEditingPerk] = useState<Perk | null>(null);
  const [showAddPartnerModal, setShowAddPartnerModal] = useState(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);
  const [actionErrorMsg, setActionErrorMsg] = useState<string | null>(null);
  const toast = useToast();

  // Form State for User Submit / Admin Add / Admin Edit
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitTitle, setSubmitTitle] = useState('');
  const [submitCategory, setSubmitCategory] = useState<PerkCategory>('Quick Meals & Food Trucks');
  const [submitProvider, setSubmitProvider] = useState('');
  const [submitDesc, setSubmitDesc] = useState('');
  const [submitBadge, setSubmitBadge] = useState('15% OFF');
  const [submitRedeemType, setSubmitRedeemType] = useState<PerkRedemptionType>('CODE');
  const [submitRedeemData, setSubmitRedeemData] = useState('');
  const [submitEligibility, setSubmitEligibility] = useState('All verified members');
  const [submitPartnerEmail, setSubmitPartnerEmail] = useState('');
  const [submitPartnerNotes, setSubmitPartnerNotes] = useState('');
  const [submitImageUrl, setSubmitImageUrl] = useState('');
  const [submitLogoUrl, setSubmitLogoUrl] = useState('');
  const [createAccount, setCreateAccount] = useState(true);
  const [submitStatus, setSubmitStatus] = useState<PerkStatus>('APPROVED');
  const [submitLoading, setSubmitLoading] = useState(false);

  // Normalize perk data to ensure true count and fallback images for default initial items
  const normalizePerk = (p: Perk): Perk => {
    const initial = INITIAL_PERKS.find(ip => ip.id === p.id);
    const imageUrl = p.imageUrl || initial?.imageUrl;
    const logoUrl = p.logoUrl || initial?.logoUrl;
    
    // Reset legacy hardcoded counts (42, 89, 18, 124) so it reflects true redemption data
    let count = typeof p.redeemedCount === 'number' ? p.redeemedCount : 0;
    if (initial && (count === 42 || count === 89 || count === 18 || count === 124)) {
      count = 0;
    }

    return {
      ...p,
      imageUrl,
      logoUrl,
      redeemedCount: count,
    };
  };

  const isSignedIn = Boolean(currentUser && currentUser.id !== 'usr_guest');
  const premiumActive = Boolean(currentUser?.premium?.active);
  // Premium perks unlock with on-time weekly deposits in a pod (src/server/premium.ts).
  const premiumRequired = currentUser?.premium?.required || 4;
  const premiumProgress = Math.min(currentUser?.premium?.onTimeDeposits || 0, premiumRequired);
  const premiumPodName = currentUser?.premium?.podName || '';
  const premiumReason = currentUser?.premium?.reason || 'NO_ACTIVE_POD';
  const isAdmin = currentUser.role === 'Admin' ||
    currentUser.role === 'SUPER_ADMIN' ||
    currentUser.role === 'POD_ADMIN' ||
    (typeof currentUser.role === 'string' && currentUser.role.toUpperCase().includes('ADMIN'));

  const fetchPerks = async () => {
    if (allAdminPerks.length > 0) return;
    try {
      const url = new URL('/api/perks', window.location.origin);
      if (selectedCategory !== 'All') url.searchParams.append('category', selectedCategory);
      if (searchQuery) url.searchParams.append('search', searchQuery);

      const res = await fetch(url.toString()).catch(() => null);
      if (res && res.ok) {
        const data = await res.json().catch(() => null);
        if (data && Array.isArray(data) && data.length > 0 && allAdminPerks.length === 0) {
          setPerks(data.map(normalizePerk));
        }
      }
    } catch (err) {
      console.warn('REST perks fallback skipped:', err);
    }
  };

  const fetchAdminPerks = async () => {
    if (!isAdmin || allAdminPerks.length > 0) return;
    try {
      const res = await fetch('/api/admin/perks/all', {
        headers: {
          'x-user-id': currentUser.id,
        },
      }).catch(() => null);
      if (res && res.ok) {
        const data = await res.json().catch(() => null);
        if (data && Array.isArray(data) && data.length > 0 && allAdminPerks.length === 0) {
          setAllAdminPerks(data.map(normalizePerk));
        }
      }
    } catch (err) {
      console.warn('REST admin perks fallback skipped:', err);
    }
  };

  const syncMyOffers = (sourcePerks: Perk[]) => {
    const map = new Map<string, Perk>();
    if (sourcePerks && sourcePerks.length > 0) {
      sourcePerks.forEach(p => map.set(p.id, p));
    }

    const userId = currentUser?.id;

    const filtered = Array.from(map.values()).filter(p => {
      if (isAdmin) return true; // Platform Admins oversee all partner submitted offer performances & approvals
      return Boolean(userId && p.submittedByUserId === userId);
    });

    setMySubmittedOffers(filtered);
    if (filtered.length > 0) {
      setShowPartnerDashboard(true);
    }
  };

  const fetchMyOffers = async (userIdOverride?: string) => {
    // Only fetch if no Firestore perks are loaded yet
    if (allAdminPerks.length > 0) return;
    const targetUserId = userIdOverride || currentUser.id;
    try {
      const emailParam = currentUser.email ? `&email=${encodeURIComponent(currentUser.email)}` : '';
      const res = await fetch(`/api/perks/my-offers?userId=${encodeURIComponent(targetUserId)}${emailParam}`, {
        headers: {
          'x-user-id': targetUserId,
        },
      }).catch(() => null);
      if (res && res.ok) {
        const serverOffers = await res.json().catch(() => null);
        if (serverOffers && Array.isArray(serverOffers) && serverOffers.length > 0) {
          syncMyOffers(serverOffers);
        }
      }
    } catch (err) {
      console.warn('REST my-offers fallback skipped:', err);
    }
  };

  // Real-time Firestore synchronization for Perks & Submitted Offers
  useEffect(() => {
    const unsubscribe = subscribeToPerks((firestorePerks) => {
      const perksData = firestorePerks || [];

      const map = new Map<string, Perk>();
      if (perksData && perksData.length > 0) {
        perksData.forEach(p => map.set(p.id, p));
      }

      const allMergedPerks = Array.from(map.values()).map(normalizePerk);

      setAllAdminPerks(allMergedPerks);

      let approved = allMergedPerks.filter(p => p.status === 'APPROVED');
      if (selectedCategory !== 'All') {
        approved = approved.filter(p => p.category === selectedCategory);
      }
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        approved = approved.filter(p => 
          p.title.toLowerCase().includes(q) || 
          p.provider.toLowerCase().includes(q) || 
          p.description.toLowerCase().includes(q)
        );
      }
      setPerks(approved);

      syncMyOffers(allMergedPerks);
    });

    return () => unsubscribe();
  }, [currentUser?.id, currentUser?.email, currentUser?.displayName, currentUser?.premium?.active, isAdmin, selectedCategory, searchQuery]);


  useEffect(() => {
    if (initialOpenSubmitModal) {
      if (onClearInitialSubmitModal) onClearInitialSubmitModal();
      if (!currentUser || currentUser.id === 'usr_guest') {
        setPendingSubmitModalAfterAuth(true);
        if (onOpenAuth) onOpenAuth('LOGIN');
      } else {
        setPendingSubmitModalAfterAuth(false);
        resetForm();
        setShowSubmitModal(true);
      }
    } else if (pendingSubmitModalAfterAuth && currentUser && currentUser.id !== 'usr_guest') {
      setPendingSubmitModalAfterAuth(false);
      resetForm();
      setShowSubmitModal(true);
    }
  }, [initialOpenSubmitModal, pendingSubmitModalAfterAuth, currentUser, onOpenAuth, onClearInitialSubmitModal]);

  useEffect(() => {
    if (isAdmin) {
      fetchAdminPerks();
    }
  }, [isAdmin, currentUser.id]);

  const approvedCount = allAdminPerks.filter(p => p.status === 'APPROVED').length;
  const pendingCount = allAdminPerks.filter(p => p.status === 'PENDING').length;
  const rejectedCount = allAdminPerks.filter(p => p.status === 'REJECTED').length;
  const suspendedCount = allAdminPerks.filter(p => p.status === 'SUSPENDED').length;

  const filteredAdminPerks = allAdminPerks.filter(p => {
    if (adminStatusFilter !== 'ALL' && p.status !== adminStatusFilter) return false;
    if (adminSearch) {
      const q = adminSearch.toLowerCase();
      return p.title.toLowerCase().includes(q) || p.provider.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    }
    return true;
  });

  const handleRedeem = async (perk: Perk) => {
    // The server owns redemption: only reveal the code and bump the count once
    // it has confirmed the claim. No optimistic update, no silent failure.
    try {
      const res = await fetch('/api/perks/redeem', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser?.id || 'usr_guest',
        },
        body: JSON.stringify({ perkId: perk.id }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.message || data?.error || 'This perk could not be redeemed right now. Please try again.', { title: 'Redemption failed' });
        return;
      }

      const apiPerk: Perk = data?.perk
        ? normalizePerk(data.perk)
        : { ...perk, redeemedCount: (perk.redeemedCount || 0) + 1 };
      setSelectedPerkForRedeem(apiPerk);
      setPerks(prev => prev.map(p => p.id === perk.id ? apiPerk : p));
      setAllAdminPerks(prev => prev.map(p => p.id === perk.id ? apiPerk : p));
      setMySubmittedOffers(prev => prev.map(p => p.id === perk.id ? apiPerk : p));
    } catch (err) {
      console.error('Redemption error:', err);
      toast.error('Network error while redeeming this perk. Please check your connection and try again.', { title: 'Redemption failed' });
    }
  };

  // User / Partner Perk Submission - Direct to Firestore First
  const handleSubmitPerk = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitLoading(true);
    setActionErrorMsg(null);

    try {
      const finalProvider = submitProvider || currentUser.displayName || 'Community Partner';
      const perkStatus: PerkStatus = isAdmin ? (submitStatus || 'APPROVED') : 'PENDING';
      const isGuest = !currentUser || currentUser.id === 'usr_guest';

      const newPerk: Perk = {
        id: `perk_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        title: submitTitle,
        category: submitCategory,
        provider: finalProvider,
        description: submitDesc || '',
        valueBadge: submitBadge || 'Special Member Offer',
        redemptionType: submitRedeemType || 'CODE',
        redemptionData: submitRedeemData || 'PENDING_APPROVAL',
        eligibility: submitEligibility || 'All verified members',
        submittedBy: currentUser.displayName || finalProvider,
        submittedByUserId: currentUser.id || 'usr_guest',
        partnerEmail: submitPartnerEmail || currentUser.email,
        partnerNotes: submitPartnerNotes,
        status: perkStatus,
        iconName: 'Gift',
        imageUrl: submitImageUrl || undefined,
        logoUrl: submitLogoUrl || undefined,
        redeemedCount: 0,
      };

      const submitHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (currentUser?.id && currentUser.id !== 'usr_guest') {
        submitHeaders['x-user-id'] = currentUser.id;
      }

      // The server must accept the submission (and create the partner account
      // when requested) before we report success anywhere.
      const res = await fetch('/api/perks/submit', {
        method: 'POST',
        headers: submitHeaders,
        body: JSON.stringify({
          ...newPerk,
          guestEmail: submitPartnerEmail || currentUser.email,
          guestDisplayName: finalProvider,
          createAccount: isGuest ? createAccount : false,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'The offer could not be submitted. Please try again.');
      }

      // Mirror to the live Firestore feed (best effort; the server already holds the record).
      savePerkToFirestore(data?.perk ? normalizePerk(data.perk) : newPerk).catch(() => {});

      if (data?.user && onSelectUser) {
        onSelectUser(data.user);
      }

      setActionSuccessMsg(perkStatus === 'APPROVED' ? 'Partner perk published directly to Marketplace!' : 'Partner benefit offer submitted for Admin review!');
      setShowPartnerDashboard(true);
      setTimeout(() => {
        setShowSubmitModal(false);
        setActionSuccessMsg(null);
        resetForm();
      }, 1800);
    } catch (err) {
      console.error('Submit perk error:', err);
      setActionErrorMsg(err instanceof Error && err.message ? err.message : 'The offer could not be submitted. Please try again.');
    } finally {
      setSubmitLoading(false);
    }
  };

  // Admin Direct Add Partner Perk
  const handleAddOfficialPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitLoading(true);

    try {
      const newPerk: Perk = {
        id: `perk_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        title: submitTitle,
        category: submitCategory,
        provider: submitProvider,
        description: submitDesc || '',
        valueBadge: submitBadge || 'Official Partner Offer',
        redemptionType: submitRedeemType || 'CODE',
        redemptionData: submitRedeemData || 'PARTNER2026',
        eligibility: submitEligibility || 'All verified members',
        submittedBy: currentUser.displayName || submitProvider,
        submittedByUserId: currentUser.id,
        partnerEmail: submitPartnerEmail,
        partnerNotes: submitPartnerNotes,
        status: submitStatus || 'APPROVED',
        iconName: 'ShieldAlert',
        imageUrl: submitImageUrl || undefined,
        logoUrl: submitLogoUrl || undefined,
        redeemedCount: 0,
      };

      await savePerkToFirestore(newPerk);

      fetch('/api/admin/perks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify(newPerk),
      }).catch(() => null);

      setActionSuccessMsg('Official partner perk created and published successfully!');
      setTimeout(() => {
        setShowAddPartnerModal(false);
        setActionSuccessMsg(null);
        resetForm();
      }, 1200);
    } catch (err) {
      console.error('Add partner error:', err);
    } finally {
      setSubmitLoading(false);
    }
  };

  // Admin Edit Perk Save
  const handleSaveEditPerk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPerk) return;
    setSubmitLoading(true);

    try {
      const updatedPerk: Perk = {
        ...editingPerk,
        title: submitTitle,
        category: submitCategory,
        provider: submitProvider,
        description: submitDesc || '',
        valueBadge: submitBadge || editingPerk.valueBadge,
        redemptionType: submitRedeemType || editingPerk.redemptionType,
        redemptionData: submitRedeemData || editingPerk.redemptionData,
        eligibility: submitEligibility || editingPerk.eligibility,
        status: submitStatus || editingPerk.status,
        partnerEmail: submitPartnerEmail,
        partnerNotes: submitPartnerNotes,
        imageUrl: submitImageUrl || undefined,
        logoUrl: submitLogoUrl || undefined,
      };

      await savePerkToFirestore(updatedPerk);

      setAllAdminPerks(prev => prev.map(p => p.id === updatedPerk.id ? updatedPerk : p));
      setMySubmittedOffers(prev => prev.map(p => p.id === updatedPerk.id ? updatedPerk : p));
      if (updatedPerk.status === 'APPROVED') {
        setPerks(prev => prev.map(p => p.id === updatedPerk.id ? updatedPerk : p));
      } else {
        setPerks(prev => prev.filter(p => p.id !== updatedPerk.id));
      }

      fetch(`/api/admin/perks/${editingPerk.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify(updatedPerk),
      }).catch(() => null);

      setActionSuccessMsg('Partner perk updated successfully!');
      setTimeout(() => {
        setEditingPerk(null);
        setActionSuccessMsg(null);
        resetForm();
      }, 1200);
    } catch (err) {
      console.error('Save edit perk error:', err);
    } finally {
      setSubmitLoading(false);
    }
  };

  // Quick Change Perk Status
  const handleQuickStatusChange = async (perkId: string, status: PerkStatus) => {
    try {
      const targetPerk = allAdminPerks.find(p => p.id === perkId) || mySubmittedOffers.find(p => p.id === perkId) || perks.find(p => p.id === perkId);
      if (targetPerk) {
        const updatedPerk: Perk = { ...targetPerk, status };
        await savePerkToFirestore(updatedPerk);

        setAllAdminPerks(prev => prev.map(p => p.id === perkId ? { ...p, status } : p));
        setMySubmittedOffers(prev => prev.map(p => p.id === perkId ? { ...p, status } : p));
        if (status === 'APPROVED') {
          setPerks(prev => {
            if (!prev.some(p => p.id === perkId)) return [...prev, updatedPerk];
            return prev.map(p => p.id === perkId ? updatedPerk : p);
          });
          setActionSuccessMsg(`"${targetPerk.title}" is now reactivated and live for public members!`);
        } else if (status === 'SUSPENDED') {
          setPerks(prev => prev.filter(p => p.id !== perkId));
          setActionSuccessMsg(`"${targetPerk.title}" has been suspended and removed from public view.`);
        } else {
          setPerks(prev => prev.filter(p => p.id !== perkId));
          setActionSuccessMsg(`Status for "${targetPerk.title}" updated to ${status}.`);
        }

        setTimeout(() => {
          setActionSuccessMsg(null);
        }, 3000);
      }

      fetch(`/api/admin/perks/${perkId}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify({ status }),
      }).catch(() => null);
    } catch (err) {
      console.error('Change status error:', err);
    }
  };

  // Delete Perk
  const handleDeletePerk = async (perkId: string, title: string) => {
    if (!window.confirm(`Are you sure you want to remove "${title}" from the Benefits Marketplace?`)) return;

    try {
      await deletePerkFromFirestore(perkId);

      setAllAdminPerks(prev => prev.filter(p => p.id !== perkId));
      setMySubmittedOffers(prev => prev.filter(p => p.id !== perkId));
      setPerks(prev => prev.filter(p => p.id !== perkId));

      fetch(`/api/admin/perks/${perkId}`, {
        method: 'DELETE',
        headers: {
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify({ id: perkId }),
      }).catch(() => null);
    } catch (err) {
      console.error('Delete perk error:', err);
    }
  };

  const openEditModal = (perk: Perk) => {
    setEditingPerk(perk);
    setSubmitTitle(perk.title);
    setSubmitCategory(perk.category);
    setSubmitProvider(perk.provider);
    setSubmitDesc(perk.description);
    setSubmitBadge(perk.valueBadge);
    setSubmitRedeemType(perk.redemptionType);
    setSubmitRedeemData(perk.redemptionData);
    setSubmitEligibility(perk.eligibility || 'All verified members');
    setSubmitPartnerEmail(perk.partnerEmail || '');
    setSubmitPartnerNotes(perk.partnerNotes || '');
    setSubmitImageUrl(perk.imageUrl || '');
    setSubmitLogoUrl(perk.logoUrl || '');
    setSubmitStatus(perk.status);
  };

  const resetForm = () => {
    setSubmitTitle('');
    setSubmitCategory('Quick Meals & Food Trucks');
    setSubmitProvider('');
    setSubmitDesc('');
    setSubmitBadge('15% OFF');
    setSubmitRedeemType('CODE');
    setSubmitRedeemData('');
    setSubmitEligibility('All verified members');
    setSubmitPartnerEmail('');
    setSubmitPartnerNotes('');
    setSubmitImageUrl('');
    setSubmitLogoUrl('');
    setSubmitStatus('APPROVED');
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const getCategoryLabel = (category: PerkCategory | 'All'): string => {
    const key = `perks.category.${category}` as any;
    const translated = t(key);
    return translated !== key ? translated : category;
  };

  const getPerkTitle = (perk: Perk): string => {
    const key = `perks.initial.${perk.id}.title` as any;
    const translated = t(key);
    return translated !== key ? translated : perk.title;
  };

  const getPerkDesc = (perk: Perk): string => {
    const key = `perks.initial.${perk.id}.desc` as any;
    const translated = t(key);
    return translated !== key ? translated : perk.description;
  };

  const getPerkBadge = (perk: Perk): string => {
    const key = `perks.initial.${perk.id}.badge` as any;
    const translated = t(key);
    return translated !== key ? translated : perk.valueBadge;
  };

  return (
    <div className="space-y-6">
      
      {/* Title & Banner */}
      <div className="bg-white border border-[#DDE1E6] rounded-xl p-6 relative overflow-hidden shadow-xs">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Gift className="w-6 h-6 text-[#005FB8]" />
              <h2 className="text-2xl font-bold text-[#111827]">
                {t('perks.title')}
              </h2>
            </div>
            <p className="text-xs text-[#6B7280] max-w-2xl leading-relaxed">
              {t('perks.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                if (!currentUser || currentUser.id === 'usr_guest') {
                  setPendingSubmitModalAfterAuth(true);
                  if (onOpenAuth) onOpenAuth('LOGIN');
                  return;
                }
                resetForm();
                setShowSubmitModal(true);
              }}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{t('perks.submitOffer')}</span>
            </button>

            <button
              onClick={() => setShowPartnerDashboard(!showPartnerDashboard)}
              className={`px-3.5 py-2 rounded-lg font-bold text-xs transition-colors flex items-center gap-1.5 border shadow-xs cursor-pointer ${
                showPartnerDashboard 
                  ? 'bg-slate-200 ring-1 ring-inset ring-slate-300 text-slate-900 border-slate-300' 
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
              }`}
            >
              <Building2 className="w-4 h-4 text-emerald-600" />
              <span>{mySubmittedOffers.length > 0 ? t('perks.partnerOffersPortalWithCount', { count: mySubmittedOffers.length }) : t('perks.partnerOffersPortal')}</span>
            </button>

            {isAdmin && (
              <button
                onClick={() => setShowAdminTab(!showAdminTab)}
                className={`px-3.5 py-2 rounded-lg font-bold text-xs transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer ${
                  showAdminTab ? 'bg-slate-200 ring-1 ring-inset ring-slate-300 text-slate-900' : 'bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100'
                }`}
              >
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>{pendingCount > 0 ? t('perks.adminBenefitsCmsPending', { count: pendingCount }) : t('perks.adminBenefitsCms')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Partner Offers Portal & Performance Dashboard */}
      {showPartnerDashboard && (
        <div className="bg-white border-2 border-emerald-300/80 rounded-xl p-5 space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#111827] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-600" />
                <span>{t('perks.partnerDashboard.title')}</span>
              </h3>
              <p className="text-[11px] text-[#6B7280]">
                {t('perks.partnerDashboard.subtitle')}
              </p>
            </div>

            <button
              onClick={() => {
                if (!currentUser || currentUser.id === 'usr_guest') {
                  setPendingSubmitModalAfterAuth(true);
                  if (onOpenAuth) onOpenAuth('LOGIN');
                  return;
                }
                resetForm();
                setShowSubmitModal(true);
              }}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs transition-colors flex items-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{t('perks.partnerDashboard.submitNewOffer')}</span>
            </button>
          </div>

          {/* Metrics summary */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
            <div className="bg-blue-50 p-3 rounded-lg border border-blue-200">
              <span className="text-[10px] uppercase font-bold text-blue-800 block">{t('perks.partnerDashboard.totalSubmitted')}</span>
              <span className="text-lg font-bold text-[#005FB8] font-mono">{t('perks.partnerDashboard.offersCount', { count: mySubmittedOffers.length })}</span>
            </div>
            <div className="bg-amber-50 p-3 rounded-lg border border-amber-200">
              <span className="text-[10px] uppercase font-bold text-amber-800 block">{t('perks.partnerDashboard.pendingAdminReview')}</span>
              <span className="text-lg font-bold text-amber-900 font-mono">
                {t('perks.partnerDashboard.pendingCount', { count: mySubmittedOffers.filter(p => p.status === 'PENDING').length })}
              </span>
            </div>
            <div className="bg-emerald-50 p-3 rounded-lg border border-emerald-200">
              <span className="text-[10px] uppercase font-bold text-emerald-800 block">{t('perks.partnerDashboard.activeLiveOffers')}</span>
              <span className="text-lg font-bold text-emerald-900 font-mono">
                {t('perks.partnerDashboard.activeCount', { count: mySubmittedOffers.filter(p => p.status === 'APPROVED').length })}
              </span>
            </div>
            <div className="bg-rose-50 p-3 rounded-lg border border-rose-200">
              <span className="text-[10px] uppercase font-bold text-rose-800 block">{t('perks.partnerDashboard.suspendedHidden')}</span>
              <span className="text-lg font-bold text-rose-900 font-mono">
                {t('perks.partnerDashboard.suspendedCount', { count: mySubmittedOffers.filter(p => p.status === 'SUSPENDED').length })}
              </span>
            </div>
            <div className="bg-purple-50 p-3 rounded-lg border border-purple-200">
              <span className="text-[10px] uppercase font-bold text-purple-800 block">{t('perks.partnerDashboard.memberClaims')}</span>
              <span className="text-lg font-bold text-purple-900 font-mono">
                {t('perks.partnerDashboard.claimsCount', { count: mySubmittedOffers.reduce((acc, p) => acc + (p.redeemedCount || 0), 0) })}
              </span>
            </div>
          </div>

          {/* Table of submitted offers */}
          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-left text-xs text-[#111827]">
              <thead className="bg-gray-100 text-[#4B5563] text-[10.5px] uppercase font-bold border-b border-gray-200">
                <tr>
                  <th className="p-3">{t('perks.table.offerTitlePartner')}</th>
                  <th className="p-3">{t('perks.table.category')}</th>
                  <th className="p-3">{t('perks.table.discountBadge')}</th>
                  <th className="p-3">{t('perks.table.status')}</th>
                  <th className="p-3">{t('perks.table.redeemedClaims')}</th>
                  <th className="p-3 text-right">{t('perks.table.partnerControls')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 bg-white">
                {mySubmittedOffers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-4 text-center text-gray-500 text-xs">
                      {t('perks.partnerDashboard.empty')}
                    </td>
                  </tr>
                ) : (
                  mySubmittedOffers.map((p) => (
                    <tr key={p.id} className="hover:bg-gray-50 transition-colors">
                      <td className="p-3">
                        <div className="flex items-center gap-3">
                          {p.imageUrl ? (
                            <img
                              src={p.imageUrl}
                              alt={getPerkTitle(p)}
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : p.logoUrl ? (
                            <img
                              src={p.logoUrl}
                              alt={p.provider}
                              className="w-10 h-10 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0">
                              <Gift className="w-5 h-5" />
                            </div>
                          )}
                          <div>
                            <div className="font-bold text-[#111827]">{getPerkTitle(p)}</div>
                            <div className="text-[11px] text-gray-500 font-medium">
                              {p.provider} {p.partnerEmail && `(${p.partnerEmail})`}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-[#005FB8] text-[10px] font-bold border border-blue-200">
                          {getCategoryLabel(p.category)}
                        </span>
                      </td>
                      <td className="p-3 font-mono font-bold text-green-700">
                        {getPerkBadge(p)}
                      </td>
                      <td className="p-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase font-mono ${
                          p.status === 'APPROVED' ? 'bg-green-100 text-green-800 border border-green-300' :
                          p.status === 'PENDING' ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                          p.status === 'SUSPENDED' ? 'bg-rose-100 text-rose-800 border border-rose-300' :
                          'bg-gray-100 text-gray-800 border border-gray-300'
                        }`}>
                          {p.status === 'SUSPENDED' && <EyeOff className="w-3 h-3 text-rose-700 inline shrink-0" />}
                          {p.status === 'APPROVED' ? t('perks.status.approvedLive') : 
                           p.status === 'PENDING' ? t('perks.status.pendingReview') : 
                           p.status === 'SUSPENDED' ? t('perks.status.suspendedHidden') : t('perks.status.rejected')}
                        </span>
                      </td>
                      <td className="p-3 font-mono font-bold text-gray-700">
                        {p.redeemedCount || 0} {t('perks.action.claimsUnit')}
                      </td>
                      <td className="p-3 text-right space-x-2 shrink-0">
                        {p.status === 'APPROVED' && (
                          <button
                            onClick={() => handleQuickStatusChange(p.id, 'SUSPENDED')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300 font-bold text-[11px] transition-colors cursor-pointer shadow-2xs"
                            title={t('perks.action.suspendTooltip')}
                          >
                            <PauseCircle className="w-3.5 h-3.5 text-rose-700" />
                            <span>{t('perks.action.suspendListing')}</span>
                          </button>
                        )}

                        {p.status === 'SUSPENDED' && (
                          <button
                            onClick={() => handleQuickStatusChange(p.id, 'APPROVED')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold text-[11px] transition-colors cursor-pointer shadow-2xs"
                            title={t('perks.action.activateTooltip')}
                          >
                            <PlayCircle className="w-3.5 h-3.5 text-emerald-700" />
                            <span>{t('perks.action.activateListing')}</span>
                          </button>
                        )}

                        <button
                          onClick={() => openEditModal(p)}
                          className="p-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold text-[11px] transition-colors cursor-pointer inline-flex items-center gap-1 border border-gray-300"
                          title={t('perks.action.editTooltip')}
                        >
                          <Pencil className="w-3.5 h-3.5 text-gray-600" />
                          <span className="hidden sm:inline">{t('perks.action.edit')}</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Admin CMS Partner Management Panel */}
      {isAdmin && showAdminTab && (
        <div className="bg-white border-2 border-amber-300/80 rounded-xl p-5 space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#111827] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-amber-600" />
                <span>{t('perks.adminCms.title')}</span>
              </h3>
              <p className="text-[11px] text-[#6B7280]">
                {t('perks.adminCms.subtitle')}
              </p>
            </div>

            <button
              onClick={() => { resetForm(); setShowAddPartnerModal(true); }}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs transition-colors flex items-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{t('perks.adminCms.addPartnerBtn')}</span>
            </button>
          </div>

          {/* Admin Metrics Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-emerald-50 p-3 rounded-lg border border-emerald-200">
              <span className="text-[10px] uppercase font-bold text-emerald-800 block">{t('perks.adminCms.activeMarketplaceDeals')}</span>
              <span className="text-lg font-bold text-emerald-900 font-mono">{t('perks.adminCms.perksCount', { count: approvedCount })}</span>
            </div>

            <div className="bg-amber-50 p-3 rounded-lg border border-amber-200">
              <span className="text-[10px] uppercase font-bold text-amber-800 block">{t('perks.adminCms.pendingSubmissions')}</span>
              <span className="text-lg font-bold text-amber-900 font-mono">{t('perks.adminCms.awaitingCount', { count: pendingCount })}</span>
            </div>

            <div className="bg-rose-50 p-3 rounded-lg border border-rose-200">
              <span className="text-[10px] uppercase font-bold text-rose-800 block">{t('perks.adminCms.rejectedArchived')}</span>
              <span className="text-lg font-bold text-rose-900 font-mono">{t('perks.adminCms.inactiveCount', { count: rejectedCount })}</span>
            </div>

            <div className="bg-blue-50 p-3 rounded-lg border border-blue-200">
              <span className="text-[10px] uppercase font-bold text-blue-800 block">{t('perks.adminCms.totalRedemptions')}</span>
              <span className="text-lg font-bold text-[#005FB8] font-mono">
                {t('perks.adminCms.redemptionsCount', { count: allAdminPerks.reduce((acc, p) => acc + (p.redeemedCount || 0), 0) })}
              </span>
            </div>
          </div>

          {/* Filter & Search Controls */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-gray-50 p-3 rounded-lg border border-gray-200 text-xs">
            <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto">
              {(['ALL', 'APPROVED', 'PENDING', 'SUSPENDED', 'REJECTED'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setAdminStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-md font-bold text-[11px] shrink-0 transition-colors cursor-pointer ${
                    adminStatusFilter === st
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-100'
                  }`}
                >
                  {st === 'ALL' && t('perks.adminCms.filterAll', { count: allAdminPerks.length })}
                  {st === 'APPROVED' && t('perks.adminCms.filterActive', { count: approvedCount })}
                  {st === 'PENDING' && t('perks.adminCms.filterPending', { count: pendingCount })}
                  {st === 'SUSPENDED' && t('perks.adminCms.filterSuspended', { count: suspendedCount })}
                  {st === 'REJECTED' && t('perks.adminCms.filterRejected', { count: rejectedCount })}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={adminSearch}
              onChange={(e) => setAdminSearch(e.target.value)}
              placeholder={t('perks.adminCms.searchPlaceholder')}
              className="w-full sm:w-64 bg-white border border-gray-300 rounded-lg px-3 py-1.5 text-xs text-[#111827] focus:outline-none focus:border-[#005FB8]"
            />
          </div>

          {/* Partners Directory Management Table */}
          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-left text-xs text-[#111827]">
              <thead className="bg-gray-100 text-[#4B5563] text-[10.5px] uppercase font-bold border-b border-gray-200">
                <tr>
                  <th className="p-3">{t('perks.table.offerTitlePartner')}</th>
                  <th className="p-3">{t('perks.table.category')}</th>
                  <th className="p-3">{t('perks.table.discountBadge')}</th>
                  <th className="p-3">{t('perks.table.status')}</th>
                  <th className="p-3">{t('perks.table.redeemedClaims')}</th>
                  <th className="p-3 text-right">{t('perks.table.adminActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 bg-white">
                {filteredAdminPerks.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-4 text-center text-gray-500 text-xs">
                      {t('perks.adminCms.noPerksFound')}
                    </td>
                  </tr>
                ) : (
                  filteredAdminPerks.map((p) => (
                    <tr key={p.id} className="hover:bg-gray-50 transition-colors">
                      <td className="p-3">
                        <div className="flex items-center gap-3">
                          {p.imageUrl ? (
                            <img
                              src={p.imageUrl}
                              alt={getPerkTitle(p)}
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : p.logoUrl ? (
                            <img
                              src={p.logoUrl}
                              alt={p.provider}
                              className="w-10 h-10 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0">
                              <Building2 className="w-5 h-5" />
                            </div>
                          )}
                          <div>
                            <div className="font-bold text-[#111827]">{getPerkTitle(p)}</div>
                            <div className="text-[11px] text-gray-500 font-medium">
                              {t('perks.adminCms.providerLabel')}: <strong className="text-[#005FB8]">{p.provider}</strong>
                              {p.partnerEmail && ` • ${p.partnerEmail}`}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-[#005FB8] text-[10px] font-bold border border-blue-200">
                          {getCategoryLabel(p.category)}
                        </span>
                      </td>

                      <td className="p-3 font-mono font-bold text-green-700">
                        {getPerkBadge(p)}
                      </td>

                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase font-mono ${
                          p.status === 'APPROVED' ? 'bg-green-100 text-green-800 border border-green-300' :
                          p.status === 'PENDING' ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                          'bg-rose-100 text-rose-800 border border-rose-300'
                        }`}>
                          {p.status}
                        </span>
                      </td>

                      <td className="p-3 font-mono text-gray-600 font-semibold">
                        {p.redeemedCount || 0}
                      </td>

                      <td className="p-3 text-right space-x-1 shrink-0">
                        <button
                          onClick={() => openEditModal(p)}
                          className="p-1.5 rounded bg-gray-100 hover:bg-gray-200 text-slate-700 font-semibold text-[11px] transition-colors cursor-pointer"
                          title={t('perks.action.editTooltip')}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>

                        {p.status !== 'APPROVED' && (
                          <button
                            onClick={() => handleQuickStatusChange(p.id, 'APPROVED')}
                            className="p-1.5 rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-semibold text-[11px] transition-colors cursor-pointer"
                            title={t('perks.adminCms.approveTooltip')}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {p.status !== 'REJECTED' && (
                          <button
                            onClick={() => handleQuickStatusChange(p.id, 'REJECTED')}
                            className="p-1.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-800 font-semibold text-[11px] transition-colors cursor-pointer"
                            title={t('perks.adminCms.rejectTooltip')}
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          onClick={() => handleDeletePerk(p.id, p.title)}
                          className="p-1.5 rounded bg-rose-100 hover:bg-rose-200 text-rose-700 font-semibold text-[11px] transition-colors cursor-pointer"
                          title={t('perks.adminCms.deleteTooltip')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Search & Category Filter Bar */}
      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('perks.searchPlaceholder')}
            className="w-full bg-white border border-[#DDE1E6] rounded-lg pl-10 pr-4 py-2.5 text-xs text-[#111827] placeholder-gray-400 focus:outline-none focus:border-[#005FB8] shadow-xs"
          />
        </div>

        {/* Category Scroll Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-slate-200 ring-1 ring-inset ring-slate-300 text-slate-900 shadow-xs'
                  : 'bg-white text-[#4B5563] border border-[#DDE1E6] hover:bg-gray-50'
              }`}
            >
              {getCategoryLabel(cat)}
            </button>
          ))}
        </div>
      </div>

      {/* Premium status: on-time deposits in a pod unlock the premium tier */}
      {isSignedIn && (
        premiumActive ? (
          <div className="mb-5 flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
            <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{t('perks.premium.activeBanner', { pod: premiumPodName })}</span>
          </div>
        ) : (
          <div className="mb-5 flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 rounded-xl bg-slate-50 border border-[#DDE1E6] text-xs text-slate-700">
            <Lock className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="flex-1">
              {premiumReason === 'BEHIND'
                ? t('perks.premium.inactiveBehind', { pod: premiumPodName })
                : premiumReason === 'BUILDING'
                ? t('perks.premium.inactiveBuilding', { count: premiumProgress, required: premiumRequired, pod: premiumPodName })
                : t('perks.premium.inactiveNoPod', { required: premiumRequired })}
            </span>
            {premiumReason === 'BUILDING' && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-900 font-bold text-[11px] shrink-0">
                {t('perks.premium.progress', { count: premiumProgress, required: premiumRequired })}
              </span>
            )}
          </div>
        )
      )}

      {/* Perk Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {perks.map((perk) => (
          <div
            key={perk.id}
            className="bg-white border border-[#DDE1E6] rounded-xl overflow-hidden hover:border-[#005FB8] hover:shadow-md transition-all flex flex-col justify-between shadow-xs relative group"
          >
            {/* Top Cover / Hero Image Banner */}
            <div className="h-40 w-full relative bg-slate-100 overflow-hidden shrink-0">
              {perk.imageUrl ? (
                <img
                  src={perk.imageUrl}
                  alt={getPerkTitle(perk)}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-blue-50 via-slate-100 to-indigo-50 flex items-center justify-center">
                  <Gift className="w-10 h-10 text-slate-300" />
                </div>
              )}

              <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-black/20 pointer-events-none" />

              {/* Floating Badges */}
              <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 z-10">
                <span className="px-2.5 py-1 rounded-md bg-white/95 backdrop-blur-xs text-[#005FB8] text-[10px] font-bold shadow-xs border border-blue-100">
                  {getCategoryLabel(perk.category)}
                </span>

                <span className="flex items-center gap-1.5">
                  {perk.tier === 'PREMIUM' && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-400 text-amber-950 text-[10px] font-bold shadow-xs">
                      <Sparkles className="w-3 h-3" />
                      {t('perks.premium.badge')}
                    </span>
                  )}
                  <span className="px-2.5 py-1 rounded-md bg-emerald-600 text-white text-[10px] font-bold shadow-xs">
                    {getPerkBadge(perk)}
                  </span>
                </span>
              </div>

              {perk.locked && (
                <div className="absolute inset-0 z-10 bg-slate-900/55 backdrop-blur-[1px] flex flex-col items-center justify-center text-center text-white px-4">
                  <Lock className="w-6 h-6 mb-1.5" />
                  <span className="text-xs font-bold">{t('perks.premium.lockedTitle')}</span>
                  <span className="text-[10px] text-slate-200 leading-snug mt-0.5">{t('perks.premium.lockedBody', { required: premiumRequired })}</span>
                </div>
              )}
            </div>

            {/* Card Content */}
            <div className="p-4 flex-1 flex flex-col justify-between">
              <div>
                {/* Merchant / Provider Row */}
                <div className="flex items-center gap-2 mb-2">
                  {perk.logoUrl ? (
                    <img
                      src={perk.logoUrl}
                      alt={perk.provider}
                      className="w-6 h-6 rounded-md object-contain bg-white border border-slate-200 p-0.5 shadow-2xs shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-6 h-6 rounded-md bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 shrink-0">
                      <Building2 className="w-3.5 h-3.5" />
                    </div>
                  )}
                  <span className="text-[11px] font-semibold text-slate-600 truncate">
                    {t('perks.card.providedBy', { provider: perk.provider })}
                  </span>
                </div>

                <h3 className="text-sm font-bold text-[#111827] mb-1.5 leading-snug line-clamp-2">
                  {getPerkTitle(perk)}
                </h3>

                <p className="text-xs text-[#4B5563] leading-relaxed line-clamp-2 mb-3">
                  {getPerkDesc(perk)}
                </p>
              </div>

              <div className="pt-3 border-t border-[#DDE1E6] flex items-center justify-between gap-2 mt-auto">
                <span className="text-[10.5px] font-medium text-[#6B7280]">
                  {perk.redeemedCount || 0} {t('perks.redeemed')}
                </span>

                {perk.locked ? (
                  isSignedIn ? (
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 font-bold text-xs">
                      <Lock className="w-3.5 h-3.5" />
                      {t('perks.premium.progress', { count: premiumProgress, required: premiumRequired })}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenAuth?.('LOGIN')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-amber-950 font-bold text-xs transition-colors shadow-xs cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      {t('perks.premium.signInCta')}
                    </button>
                  )
                ) : (
                  <button
                    onClick={() => handleRedeem(perk)}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-100 border border-slate-300 hover:bg-slate-200 text-slate-900 font-bold text-xs transition-colors shadow-xs cursor-pointer"
                  >
                    {t('perks.redeem')}
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Redemption Modal */}
      {selectedPerkForRedeem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#DDE1E6] rounded-xl max-w-md w-full overflow-hidden shadow-2xl relative text-[#111827]">
            <button
              onClick={() => setSelectedPerkForRedeem(null)}
              className="absolute top-3 right-3 p-1.5 rounded-full bg-black/40 text-white hover:bg-black/60 transition-colors z-20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Header Image if available */}
            {selectedPerkForRedeem.imageUrl && (
              <div className="h-32 w-full relative bg-slate-100 overflow-hidden">
                <img
                  src={selectedPerkForRedeem.imageUrl}
                  alt={getPerkTitle(selectedPerkForRedeem)}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                <div className="absolute bottom-2.5 left-4 right-4 text-white">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/90 text-[10px] font-bold uppercase tracking-wider">
                    {getPerkBadge(selectedPerkForRedeem)}
                  </span>
                </div>
              </div>
            )}

            <div className="p-5">
              <div className="flex items-center gap-3 mb-4">
                {selectedPerkForRedeem.logoUrl ? (
                  <img
                    src={selectedPerkForRedeem.logoUrl}
                    alt={selectedPerkForRedeem.provider}
                    className="w-10 h-10 rounded-lg object-contain bg-white border border-slate-200 p-1 shadow-xs shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="p-2.5 rounded-xl bg-green-50 text-green-700 shrink-0">
                    <Gift className="w-5 h-5 text-green-600" />
                  </div>
                )}
                <div>
                  <h3 className="text-base font-bold text-[#111827] leading-snug">{t('perks.modal.redeemedTitle')}</h3>
                  <p className="text-xs text-[#6B7280]">{getPerkTitle(selectedPerkForRedeem)}</p>
                </div>
              </div>

              <div className="bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0] text-center space-y-3 mb-5">
                <span className="text-xs text-[#6B7280] block">{t('perks.modal.exclusiveCode')}</span>

                {selectedPerkForRedeem.redemptionType === 'CODE' && (
                  <div className="flex items-center justify-center gap-2">
                    <span className="font-mono text-xl font-bold text-[#005FB8] tracking-wider bg-white px-4 py-2 rounded-lg border border-gray-300 shadow-xs">
                      {selectedPerkForRedeem.redemptionData}
                    </span>
                    <button
                      onClick={() => copyToClipboard(selectedPerkForRedeem.redemptionData)}
                      className="p-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors cursor-pointer"
                    >
                      {copiedCode ? <Check className="w-5 h-5 text-green-600" /> : <Copy className="w-5 h-5" />}
                    </button>
                  </div>
                )}

                {selectedPerkForRedeem.redemptionType === 'LINK' && (
                  <a
                    href={selectedPerkForRedeem.redemptionData}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-100 border border-slate-300 hover:bg-slate-200 text-slate-900 font-bold text-xs transition-colors shadow-xs"
                  >
                    <span>{t('perks.modal.openPartnerLink')}</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}

                {selectedPerkForRedeem.redemptionType === 'VOUCHER' && (
                  <div className="p-3 bg-gray-100 text-slate-950 rounded-lg font-mono text-xs font-bold tracking-widest border border-gray-300">
                    {t('perks.modal.barcodeLabel', { data: selectedPerkForRedeem.redemptionData })}
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => setSelectedPerkForRedeem(null)}
                  className="px-4 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-[#111827] font-semibold text-xs border border-gray-300 cursor-pointer"
                >
                  {t('modal.close')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Partner Perk Submission Modal */}
      {showSubmitModal && (
        <div 
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowSubmitModal(false);
            }
          }}
        >
          <div className="bg-white border border-[#DDE1E6] rounded-xl max-w-lg w-full p-6 shadow-2xl relative text-[#111827] max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowSubmitModal(false);
              }}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-gray-100 transition-colors cursor-pointer z-20"
            >
              <X className="w-5 h-5 pointer-events-none" />
            </button>

            <h3 className="text-lg font-bold text-[#111827] mb-1 flex items-center gap-2">
              <Gift className="w-5 h-5 text-emerald-600" />
              <span>{t('perks.form.submitTitle')}</span>
            </h3>
            <p className="text-xs text-gray-500 mb-4">
              {t('perks.form.submitSubtitle')}
            </p>

            {actionSuccessMsg && (
              <div className="p-3 bg-green-50 border border-green-200 text-green-900 rounded-lg text-xs mb-4 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                <span>{actionSuccessMsg}</span>
              </div>
            )}
            {actionErrorMsg && (
              <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-900 rounded-lg text-xs mb-4 font-medium">
                {actionErrorMsg}
              </div>
            )}

            <form onSubmit={handleSubmitPerk} className="space-y-3 text-xs">
              <div>
                <label className="block text-[#111827] font-semibold mb-1">{t('perks.form.offerTitle')}</label>
                <input
                  type="text"
                  required
                  value={submitTitle}
                  onChange={(e) => setSubmitTitle(e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  placeholder={t('perks.form.offerTitlePlaceholder')}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.form.partnerName')}</label>
                  <input
                    type="text"
                    required
                    value={submitProvider}
                    onChange={(e) => setSubmitProvider(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                    placeholder={t('perks.form.partnerNamePlaceholder')}
                  />
                </div>

                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.form.contactEmail')}</label>
                  <input
                    type="email"
                    required
                    value={submitPartnerEmail}
                    onChange={(e) => setSubmitPartnerEmail(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                    placeholder={t('perks.form.contactEmailPlaceholder')}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.form.category')}</label>
                  <select
                    value={submitCategory}
                    onChange={(e) => setSubmitCategory(e.target.value as PerkCategory)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  >
                    {CATEGORIES.filter(c => c !== 'All').map(c => (
                      <option key={c} value={c}>{getCategoryLabel(c)}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.form.discountBadge')}</label>
                  <input
                    type="text"
                    required
                    value={submitBadge}
                    onChange={(e) => setSubmitBadge(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                    placeholder={t('perks.form.discountBadgePlaceholder')}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#111827] font-semibold mb-1">{t('perks.form.description')}</label>
                <textarea
                  rows={2}
                  required
                  value={submitDesc}
                  onChange={(e) => setSubmitDesc(e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  placeholder={t('perks.form.descriptionPlaceholder')}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.form.redemptionType')}</label>
                  <select
                    value={submitRedeemType}
                    onChange={(e) => setSubmitRedeemType(e.target.value as PerkRedemptionType)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  >
                    <option value="CODE">{t('perks.form.typeCode')}</option>
                    <option value="LINK">{t('perks.form.typeLink')}</option>
                    <option value="VOUCHER">{t('perks.form.typeVoucher')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.form.codeOrLink')}</label>
                  <input
                    type="text"
                    required
                    value={submitRedeemData}
                    onChange={(e) => setSubmitRedeemData(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                    placeholder={t('perks.form.codeOrLinkPlaceholder')}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#111827] font-semibold mb-1">{t('perks.form.partnerNotes')}</label>
                <textarea
                  rows={2}
                  value={submitPartnerNotes}
                  onChange={(e) => setSubmitPartnerNotes(e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  placeholder={t('perks.form.partnerNotesPlaceholder')}
                />
              </div>

              {/* Image & Logo Upload Controls */}
              <PerkImageUploadControl
                category={submitCategory}
                imageUrl={submitImageUrl}
                logoUrl={submitLogoUrl}
                onImageUrlChange={setSubmitImageUrl}
                onLogoUrlChange={setSubmitLogoUrl}
              />

              {(!currentUser || currentUser.id === 'usr_guest') && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-950 flex items-start gap-2.5 text-xs">
                  <input
                    type="checkbox"
                    id="marketplaceCreateAccount"
                    checked={createAccount}
                    onChange={(e) => setCreateAccount(e.target.checked)}
                    className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500 shrink-0 cursor-pointer"
                  />
                  <label htmlFor="marketplaceCreateAccount" className="cursor-pointer">
                    <strong className="block font-bold text-emerald-900">{t('perks.form.createAccountLabel')}</strong>
                    <span className="text-emerald-800">
                      {t('perks.form.createAccountDesc')}
                    </span>
                  </label>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="px-4 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-[#111827] font-semibold border border-gray-300 cursor-pointer"
                >
                  {t('modal.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitLoading}
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 transition-colors shadow-xs cursor-pointer"
                >
                  {submitLoading ? t('perks.form.submitting') : t('perks.form.submitButton')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Add Official Verified Partner Modal */}
      {isAdmin && showAddPartnerModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#DDE1E6] rounded-xl max-w-xl w-full p-6 shadow-2xl relative text-[#111827] max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setShowAddPartnerModal(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-gray-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 mb-1">
              <Building2 className="w-5 h-5 text-emerald-600" />
              <h3 className="text-lg font-bold text-[#111827]">{t('perks.adminAdd.title')}</h3>
            </div>
            <p className="text-xs text-gray-500 mb-4">{t('perks.adminAdd.subtitle')}</p>

            {actionSuccessMsg && (
              <div className="p-3 bg-green-50 border border-green-200 text-green-900 rounded-lg text-xs mb-4 font-medium">
                {actionSuccessMsg}
              </div>
            )}

            <form onSubmit={handleAddOfficialPartner} className="space-y-3 text-xs">
              <div>
                <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.partnerName')}</label>
                <input
                  type="text"
                  required
                  value={submitProvider}
                  onChange={(e) => setSubmitProvider(e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  placeholder={t('perks.adminAdd.partnerNamePlaceholder')}
                />
              </div>

              <div>
                <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.offerTitle')}</label>
                <input
                  type="text"
                  required
                  value={submitTitle}
                  onChange={(e) => setSubmitTitle(e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  placeholder={t('perks.adminAdd.offerTitlePlaceholder')}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.form.category')}</label>
                  <select
                    value={submitCategory}
                    onChange={(e) => setSubmitCategory(e.target.value as PerkCategory)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  >
                    {CATEGORIES.filter(c => c !== 'All').map(c => (
                      <option key={c} value={c}>{getCategoryLabel(c)}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.valueBadge')}</label>
                  <input
                    type="text"
                    required
                    value={submitBadge}
                    onChange={(e) => setSubmitBadge(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                    placeholder={t('perks.adminAdd.valueBadgePlaceholder')}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#111827] font-semibold mb-1">{t('perks.form.description')}</label>
                <textarea
                  rows={3}
                  required
                  value={submitDesc}
                  onChange={(e) => setSubmitDesc(e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  placeholder={t('perks.adminAdd.descriptionPlaceholder')}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.redemptionMethod')}</label>
                  <select
                    value={submitRedeemType}
                    onChange={(e) => setSubmitRedeemType(e.target.value as PerkRedemptionType)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  >
                    <option value="CODE">{t('perks.form.typeCode')}</option>
                    <option value="LINK">{t('perks.adminAdd.typeUrl')}</option>
                    <option value="VOUCHER">{t('perks.form.typeVoucher')}</option>
                    <option value="PARTNER_API">{t('perks.adminAdd.typeApi')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.codeUrlData')}</label>
                  <input
                    type="text"
                    required
                    value={submitRedeemData}
                    onChange={(e) => setSubmitRedeemData(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                    placeholder={t('perks.adminAdd.codeUrlDataPlaceholder')}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.partnerEmail')}</label>
                  <input
                    type="email"
                    value={submitPartnerEmail}
                    onChange={(e) => setSubmitPartnerEmail(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                    placeholder={t('perks.adminAdd.partnerEmailPlaceholder')}
                  />
                </div>

                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.publishStatus')}</label>
                  <select
                    value={submitStatus}
                    onChange={(e) => setSubmitStatus(e.target.value as PerkStatus)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  >
                    <option value="APPROVED">{t('perks.adminAdd.statusApproved')}</option>
                    <option value="PENDING">{t('perks.adminAdd.statusPending')}</option>
                    <option value="SUSPENDED">{t('perks.adminAdd.statusSuspended')}</option>
                    <option value="REJECTED">{t('perks.adminAdd.statusRejected')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.adminNotes')}</label>
                <input
                  type="text"
                  value={submitPartnerNotes}
                  onChange={(e) => setSubmitPartnerNotes(e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  placeholder={t('perks.adminAdd.adminNotesPlaceholder')}
                />
              </div>

              {/* Image & Logo Upload Controls */}
              <PerkImageUploadControl
                category={submitCategory}
                imageUrl={submitImageUrl}
                logoUrl={submitLogoUrl}
                onImageUrlChange={setSubmitImageUrl}
                onLogoUrlChange={setSubmitLogoUrl}
              />

              <div className="pt-2 flex justify-end gap-2 border-t border-gray-200">
                <button
                  type="button"
                  onClick={() => setShowAddPartnerModal(false)}
                  className="px-4 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-[#111827] font-semibold border border-gray-300 cursor-pointer"
                >
                  {t('modal.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitLoading}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition-colors shadow-xs cursor-pointer"
                >
                  {t('perks.adminAdd.publishButton')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Edit Partner Perk Modal */}
      {isAdmin && editingPerk && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#DDE1E6] rounded-xl max-w-xl w-full p-6 shadow-2xl relative text-[#111827] max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setEditingPerk(null)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-gray-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 mb-1">
              <Pencil className="w-5 h-5 text-[#005FB8]" />
              <h3 className="text-lg font-bold text-[#111827]">{t('perks.adminEdit.title')}</h3>
            </div>
            <p className="text-xs text-gray-500 mb-4">{t('perks.adminEdit.subtitle')}</p>

            {actionSuccessMsg && (
              <div className="p-3 bg-green-50 border border-green-200 text-green-900 rounded-lg text-xs mb-4 font-medium">
                {actionSuccessMsg}
              </div>
            )}

            <form onSubmit={handleSaveEditPerk} className="space-y-3 text-xs">
              <div>
                <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.partnerName')}</label>
                <input
                  type="text"
                  required
                  value={submitProvider}
                  onChange={(e) => setSubmitProvider(e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                />
              </div>

              <div>
                <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.offerTitle')}</label>
                <input
                  type="text"
                  required
                  value={submitTitle}
                  onChange={(e) => setSubmitTitle(e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.form.category')}</label>
                  <select
                    value={submitCategory}
                    onChange={(e) => setSubmitCategory(e.target.value as PerkCategory)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  >
                    {CATEGORIES.filter(c => c !== 'All').map(c => (
                      <option key={c} value={c}>{getCategoryLabel(c)}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.valueBadge')}</label>
                  <input
                    type="text"
                    required
                    value={submitBadge}
                    onChange={(e) => setSubmitBadge(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#111827] font-semibold mb-1">{t('perks.form.description')}</label>
                <textarea
                  rows={3}
                  required
                  value={submitDesc}
                  onChange={(e) => setSubmitDesc(e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.redemptionMethod')}</label>
                  <select
                    value={submitRedeemType}
                    onChange={(e) => setSubmitRedeemType(e.target.value as PerkRedemptionType)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  >
                    <option value="CODE">{t('perks.form.typeCode')}</option>
                    <option value="LINK">{t('perks.adminAdd.typeUrl')}</option>
                    <option value="VOUCHER">{t('perks.form.typeVoucher')}</option>
                    <option value="PARTNER_API">{t('perks.adminAdd.typeApi')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.codeUrlData')}</label>
                  <input
                    type="text"
                    required
                    value={submitRedeemData}
                    onChange={(e) => setSubmitRedeemData(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.partnerEmail')}</label>
                  <input
                    type="email"
                    value={submitPartnerEmail}
                    onChange={(e) => setSubmitPartnerEmail(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  />
                </div>

                <div>
                  <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.publishStatus')}</label>
                  <select
                    value={submitStatus}
                    onChange={(e) => setSubmitStatus(e.target.value as PerkStatus)}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                  >
                    <option value="APPROVED">{t('perks.adminAdd.statusApproved')}</option>
                    <option value="PENDING">{t('perks.adminAdd.statusPending')}</option>
                    <option value="SUSPENDED">{t('perks.adminAdd.statusSuspended')}</option>
                    <option value="REJECTED">{t('perks.adminAdd.statusRejected')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[#111827] font-semibold mb-1">{t('perks.adminAdd.adminNotes')}</label>
                <input
                  type="text"
                  value={submitPartnerNotes}
                  onChange={(e) => setSubmitPartnerNotes(e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-[#111827] focus:outline-none focus:border-[#005FB8]"
                />
              </div>

              {/* Image & Logo Upload Controls */}
              <PerkImageUploadControl
                category={submitCategory}
                imageUrl={submitImageUrl}
                logoUrl={submitLogoUrl}
                onImageUrlChange={setSubmitImageUrl}
                onLogoUrlChange={setSubmitLogoUrl}
              />

              <div className="pt-2 flex justify-end gap-2 border-t border-gray-200">
                <button
                  type="button"
                  onClick={() => setEditingPerk(null)}
                  className="px-4 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-[#111827] font-semibold border border-gray-300 cursor-pointer"
                >
                  {t('modal.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitLoading}
                  className="px-4 py-2 rounded-lg bg-slate-100 border border-slate-300 hover:bg-slate-200 text-slate-900 font-bold transition-colors shadow-xs cursor-pointer"
                >
                  {t('modal.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
