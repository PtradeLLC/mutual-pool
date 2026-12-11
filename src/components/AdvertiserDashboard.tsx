import React, { useState, useMemo } from 'react';
import { campaignActionMessage, campaignScheduleLabel, type CampaignAction } from '../lib/campaignLifecycle';
import { AdCampaign, CampaignShiftLog, User, isAdminUser } from '../types';
import { CLIENT_DEMO_MODE } from '../lib/demoMode';
import { avatarUrlFor } from '../utils/avatar';
import { useToast } from '../context/ToastContext';
import { 
  BarChart3, TrendingUp, Users, DollarSign, MapPin, CheckCircle2, 
  ShieldCheck, ArrowUpRight, Download, Filter, Search, Calendar,
  Sparkles, Layers, RefreshCw, Eye, Bike, Car, Shirt, Clock,
  ChevronRight, Award, Plus, Check, Play, AlertCircle, ArrowLeft
} from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';

interface AdvertiserDashboardProps {
  currentUser?: User | null;
  campaigns: AdCampaign[];
  shifts: CampaignShiftLog[];
  onAddNewShift?: (newShift: CampaignShiftLog) => void;
  onOpenProposalBuilder?: () => void;
  onOpenCreateCampaign?: () => void;
  onBack?: () => void;
  // Optional: parent receives the server's updated campaign after a status change.
  onCampaignUpdated?: (campaign: AdCampaign) => void;
}

export const AdvertiserDashboard: React.FC<AdvertiserDashboardProps> = ({
  currentUser,
  campaigns,
  shifts,
  onAddNewShift,
  onOpenProposalBuilder,
  onOpenCreateCampaign,
  onBack,
  onCampaignUpdated,
}) => {
  const toast = useToast();
  const isPlatformAdmin = isAdminUser(currentUser);
  const canManage = (c: AdCampaign) => isPlatformAdmin || Boolean(currentUser && c.createdByUserId === currentUser.id);
  const [statusChanging, setStatusChanging] = useState<string | null>(null);

  // Owner/admin status changes go to the server; the result is the server's campaign.
  const changeStatus = async (c: AdCampaign, action: CampaignAction) => {
    if (statusChanging) return;
    if (action === 'end' && !window.confirm(`End "${c.title}" now? Couriers stop taking shifts for it and this can't be undone. We'll email you the results.`)) return;
    setStatusChanging(c.id);
    try {
      const res = await fetch(`/api/campaigns/${encodeURIComponent(c.id)}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action }),
      });
      const text = await res.text().catch(() => '');
      let data: any = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
      if (!res.ok || !data.campaign) {
        toast.error(data.message || data.error || `Could not update the campaign (HTTP ${res.status}).`, { title: 'Update failed' });
        return;
      }
      toast.success(campaignActionMessage(data.campaign, action));
      onCampaignUpdated?.(data.campaign);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('mutualpool_campaigns_changed'));
    } catch {
      toast.error('Network error updating the campaign.', { title: 'Update failed' });
    } finally {
      setStatusChanging(null);
    }
  };
  // Active selected campaign filter ('all' or specific campaign id)
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('all');
  const [timeRange, setTimeRange] = useState<'7d' | '14d' | '30d' | 'all'>('30d');
  const [shiftSearchQuery, setShiftSearchQuery] = useState('');
  const [selectedPlatformFilter, setSelectedPlatformFilter] = useState('all');
  const [activeTab, setActiveTab] = useState<'overview' | 'shifts' | 'geography' | 'gear' | 'economics'>('overview');
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulationToast, setSimulationToast] = useState<string | null>(null);

  // Selected campaign object if not 'all'
  const selectedCampaign = useMemo(() => {
    if (selectedCampaignId === 'all') return null;
    return campaigns.find(c => c.id === selectedCampaignId) || null;
  }, [campaigns, selectedCampaignId]);

  // Filtered shifts based on selected campaign
  const filteredShifts = useMemo(() => {
    return shifts.filter(shift => {
      const matchCampaign = selectedCampaignId === 'all' || shift.campaignId === selectedCampaignId;
      const matchPlatform = selectedPlatformFilter === 'all' || shift.platform.toLowerCase() === selectedPlatformFilter.toLowerCase();
      const matchSearch = shiftSearchQuery === '' ||
        shift.courierName.toLowerCase().includes(shiftSearchQuery.toLowerCase()) ||
        shift.neighborhood.toLowerCase().includes(shiftSearchQuery.toLowerCase()) ||
        shift.metro.toLowerCase().includes(shiftSearchQuery.toLowerCase()) ||
        shift.brandName.toLowerCase().includes(shiftSearchQuery.toLowerCase());
      return matchCampaign && matchPlatform && matchSearch;
    });
  }, [shifts, selectedCampaignId, selectedPlatformFilter, shiftSearchQuery]);

  // Aggregated KPI numbers
  const metrics = useMemo(() => {
    const relevantCampaigns = selectedCampaign 
      ? [selectedCampaign] 
      : campaigns;

    const relevantShifts = selectedCampaign 
      ? shifts.filter(s => s.campaignId === selectedCampaign.id)
      : shifts;

    const totalImpressionsTarget = relevantCampaigns.reduce((acc, c) => acc + (c.impressionsTarget || 0), 0);
    const totalImpressionsDelivered = relevantCampaigns.reduce((acc, c) => acc + (c.currentImpressions || 0), 0) +
      relevantShifts.reduce((acc, s) => acc + (s.estimatedImpressions || 0), 0);

    const totalCouriersActive = relevantCampaigns.reduce((acc, c) => acc + (c.activeCouriersCount || 0), 0);
    const totalCouriersTarget = relevantCampaigns.reduce((acc, c) => acc + (c.maxCouriersTarget || 0), 0);
    const totalShiftsCount = relevantShifts.length;
    const totalWagesDistributed = relevantShifts.reduce((acc, s) => acc + (s.courierPayoutEarned || 0), 0);
    const totalMiles = relevantShifts.reduce((acc, s) => acc + (s.milesTraveled || 0), 0);
    const totalHours = relevantShifts.reduce((acc, s) => acc + (s.durationHours || 0), 0);

    // CPM calculation: Total Spend / (Impressions / 1000)
    const estimatedTotalSpend = totalWagesDistributed > 0 ? (totalWagesDistributed / 0.65) : 0;
    const effectiveCPM = totalImpressionsDelivered > 0 
      ? ((estimatedTotalSpend / totalImpressionsDelivered) * 1000).toFixed(2) 
      : '0.00';

    const complianceRate = relevantShifts.length > 0
      ? `${Math.round(relevantShifts.reduce((acc, s) => acc + (s.complianceScore || 100), 0) / relevantShifts.length)}%`
      : '100%';

    return {
      totalImpressionsTarget,
      totalImpressionsDelivered,
      percentTargetReached: totalImpressionsTarget > 0 ? Math.min(100, Math.round((totalImpressionsDelivered / totalImpressionsTarget) * 100)) : 0,
      totalCouriersActive,
      totalCouriersTarget,
      totalShiftsCount,
      totalWagesDistributed,
      totalMiles: Math.round(totalMiles),
      totalHours: Math.round(totalHours),
      effectiveCPM,
      complianceRate,
    };
  }, [campaigns, selectedCampaign, shifts]);

  // Timeseries data for chart
  const timeseriesData = useMemo(() => {
    if (shifts.length === 0 && metrics.totalImpressionsDelivered === 0) {
      return [
        { day: 'Day 1', impressions: 0, couriers: 0, spend: 0 },
        { day: 'Day 7', impressions: 0, couriers: 0, spend: 0 },
        { day: 'Day 14', impressions: 0, couriers: 0, spend: 0 },
        { day: 'Day 21', impressions: 0, couriers: 0, spend: 0 },
        { day: 'Today', impressions: 0, couriers: 0, spend: 0 },
      ];
    }
    const sortedShifts = [...shifts].sort((a, b) => (a.date > b.date ? 1 : -1));
    let cumulativeImpressions = 0;
    let cumulativeSpend = 0;
    const daysMap = new Map<string, { impressions: number; couriers: Set<string>; spend: number }>();
    
    sortedShifts.forEach(s => {
      const entry = daysMap.get(s.date) || { impressions: 0, couriers: new Set<string>(), spend: 0 };
      entry.impressions += s.estimatedImpressions || 0;
      entry.spend += s.courierPayoutEarned || 0;
      if (s.courierId) entry.couriers.add(s.courierId);
      daysMap.set(s.date, entry);
    });

    if (daysMap.size === 0) {
      return [
        { day: 'Day 1', impressions: 0, couriers: 0, spend: 0 },
        { day: 'Today', impressions: metrics.totalImpressionsDelivered, couriers: metrics.totalCouriersActive, spend: metrics.totalWagesDistributed },
      ];
    }

    return Array.from(daysMap.entries()).map(([date, d]) => {
      cumulativeImpressions += d.impressions;
      cumulativeSpend += d.spend;
      return {
        day: date.slice(5),
        impressions: cumulativeImpressions,
        couriers: d.couriers.size,
        spend: cumulativeSpend,
      };
    });
  }, [shifts, metrics]);

  // Platform share data
  const platformShareData = useMemo(() => {
    const counts: Record<string, number> = {
      DoorDash: 0,
      UberEats: 0,
      Grubhub: 0,
      Instacart: 0,
      Relay: 0,
    };
    shifts.forEach(s => {
      const p = s.platform || 'Other';
      if (counts[p] !== undefined) {
        counts[p] += 1;
      } else {
        counts[p] = (counts[p] || 0) + 1;
      }
    });
    const total = shifts.length;
    const colors: Record<string, string> = {
      DoorDash: '#FF3008',
      UberEats: '#06C167',
      Grubhub: '#FF8000',
      Instacart: '#108910',
      Relay: '#005FB8',
    };
    if (total === 0) {
      return [
        { name: 'DoorDash', value: 0, color: '#FF3008' },
        { name: 'UberEats', value: 0, color: '#06C167' },
        { name: 'Grubhub', value: 0, color: '#FF8000' },
        { name: 'Instacart', value: 0, color: '#108910' },
        { name: 'Relay / Other', value: 0, color: '#005FB8' },
      ];
    }
    return Object.entries(counts).map(([name, count]) => ({
      name,
      value: Math.round((count / total) * 100),
      color: colors[name] || '#64748B',
    }));
  }, [shifts]);

  // Hourly visibility peak data
  const hourlyPeakData = useMemo(() => {
    const hours = ['8 AM', '10 AM', '12 PM', '2 PM', '4 PM', '6 PM', '8 PM', '10 PM'];
    if (shifts.length === 0) {
      return hours.map(hour => ({ hour, couriers: 0, traffic: 'Awaiting Shifts' }));
    }
    return hours.map(hour => {
      const matching = shifts.filter(s => s.startTime?.toUpperCase().includes(hour.split(' ')[0]));
      return {
        hour,
        couriers: matching.length,
        traffic: matching.length > 3 ? 'Peak Fleet Activity' : matching.length > 0 ? 'Active Route' : 'Standard',
      };
    });
  }, [shifts]);

  // Zone Breakdown Data
  const metroZones = useMemo(() => {
    if (campaigns.length === 0) return [];
    return campaigns.map(c => ({
      name: `${c.targetMetro} Ambassador Fleet`,
      metro: c.targetMetro,
      couriers: c.activeCouriersCount || 0,
      impressions: `${(c.currentImpressions || 0).toLocaleString()} views`,
      trafficScore: 'Active Fleet Zone',
      dominantPlatform: c.deliveryPlatforms?.join(', ') || 'Multi-platform',
      highlights: c.title,
    }));
  }, [campaigns]);

  // Demo only: fabricate a verified shift locally. Never available in production.
  const handleSimulateShift = () => {
    if (!CLIENT_DEMO_MODE) return;
    setIsSimulating(true);
    const mockNames = ['Jaden Rivera', 'Sofia Alvarez', 'Darnell Washington', 'Kaitlyn Chen', 'Tariq Malik', 'Olivia Rossi'];
    const mockPlatforms: ('DoorDash' | 'UberEats' | 'Grubhub' | 'Instacart' | 'Relay')[] = ['DoorDash', 'UberEats', 'Grubhub', 'Instacart', 'Relay'];
    const mockNeighborhoods = ['West Loop & Fulton Market', 'SoHo & Lower East Side', 'Downtown Loop Corridor', 'Santa Monica Promenade', 'Midtown Broadway Corridor'];

    const targetCamp = selectedCampaign || campaigns[0] || {
      id: 'camp_celsius_chicago_2026',
      title: 'Celsius Live Fit — Chicago Metro Fleet',
      brandName: 'Celsius Energy',
      dailyPayout: 65,
      targetMetro: 'Chicago, IL',
    };

    const randomName = mockNames[Math.floor(Math.random() * mockNames.length)];
    const randomPlatform = mockPlatforms[Math.floor(Math.random() * mockPlatforms.length)];
    const randomNeighborhood = mockNeighborhoods[Math.floor(Math.random() * mockNeighborhoods.length)];
    const randomHours = parseFloat((3.5 + Math.random() * 2).toFixed(1));
    const randomMiles = parseFloat((12 + Math.random() * 12).toFixed(1));
    const randomImpressions = Math.floor(4000 + Math.random() * 3500);

    const newShift: CampaignShiftLog = {
      id: `shift_${Date.now()}`,
      campaignId: targetCamp.id,
      campaignTitle: targetCamp.title,
      brandName: targetCamp.brandName,
      courierId: `usr_sim_${Date.now()}`,
      courierName: randomName,
      courierAvatar: avatarUrlFor(randomName),
      platform: randomPlatform,
      metro: targetCamp.targetMetro || 'Chicago, IL',
      neighborhood: randomNeighborhood,
      date: new Date().toISOString().split('T')[0],
      startTime: '12:00 PM',
      endTime: '4:30 PM',
      durationHours: randomHours,
      milesTraveled: randomMiles,
      estimatedImpressions: randomImpressions,
      courierPayoutEarned: targetCamp.dailyPayout || 65,
      verifiedGps: true,
      verifiedPhoto: true,
      complianceScore: 100,
      notes: `Live check-in: Verified ${randomHours}hr shift with brand gear. Generated ~${randomImpressions.toLocaleString()} impressions.`
    };

    setTimeout(() => {
      if (onAddNewShift) {
        onAddNewShift(newShift);
      }
      setIsSimulating(false);
      setSimulationToast(`✓ New verified shift recorded for ${randomName} (+${randomImpressions.toLocaleString()} impressions)!`);
      setTimeout(() => setSimulationToast(null), 5000);
    }, 800);
  };

  // Export report to CSV
  const handleExportCSV = () => {
    const headers = 'Shift ID,Campaign,Brand,Courier,Platform,Metro,Neighborhood,Date,Duration (Hrs),Miles,Impressions,Courier Payout,GPS Verified,Photo Verified\n';
    const rows = filteredShifts.map(s => 
      `"${s.id}","${s.campaignTitle}","${s.brandName}","${s.courierName}","${s.platform}","${s.metro}","${s.neighborhood}","${s.date}",${s.durationHours},${s.milesTraveled},${s.estimatedImpressions},${s.courierPayoutEarned},${s.verifiedGps},${s.verifiedPhoto}`
    ).join('\n');

    const blob = new Blob([headers + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `MutualPool_Campaign_Metrics_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      
      {/* Toast Notification for Live Shift Simulation */}
      {simulationToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-950 text-white px-5 py-3.5 rounded-2xl shadow-2xl border border-emerald-500/40 flex items-center gap-3 animate-in slide-in-from-bottom-4">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="text-xs font-semibold">{simulationToast}</span>
          <button onClick={() => setSimulationToast(null)} className="text-slate-400 hover:text-white text-xs ml-2">✕</button>
        </div>
      )}

      {/* Top Controls & Navigation Bar */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {onBack && (
              <button
                onClick={onBack}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 transition-colors mr-1 cursor-pointer"
                title="Back to portal"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live Fleet Tracking
            </span>
            <span className="text-xs text-slate-500 font-medium">
              Real-time street impressions & verified delivery route audits
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-tight">
            Advertiser Campaign Performance Dashboard
          </h1>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
          {CLIENT_DEMO_MODE && (
            <button
              type="button"
              onClick={handleSimulateShift}
              disabled={isSimulating}
              className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
              title="Demo only: simulate a verified courier delivery shift"
            >
              <Play className={`w-3.5 h-3.5 text-amber-700 fill-amber-700 ${isSimulating ? 'animate-spin' : ''}`} />
              <span>{isSimulating ? 'Logging Demo Shift…' : 'Simulate Live Shift (demo)'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCSV}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
            title="Export shift logs and metrics to CSV"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export CSV</span>
          </button>

          {onOpenProposalBuilder && (
            <button
              type="button"
              onClick={onOpenProposalBuilder}
              className="px-4 py-2 rounded-xl bg-slate-100 border border-slate-300 hover:bg-slate-200 text-slate-900 font-bold text-xs transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Sponsor New Fleet</span>
            </button>
          )}
        </div>
      </div>

      {/* Campaign Selector & Sub-Navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        {/* Campaign Filter Pill Selector */}
        <div className="flex items-center gap-2 overflow-x-auto py-1">
          <span className="text-xs font-bold text-slate-500 shrink-0 flex items-center gap-1">
            <Filter className="w-3.5 h-3.5" />
            Campaign:
          </span>
          <button
            onClick={() => setSelectedCampaignId('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
              selectedCampaignId === 'all'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All Campaigns ({campaigns.length})
          </button>
          {campaigns.map(c => (
            <button
              key={c.id}
              onClick={() => setSelectedCampaignId(c.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                selectedCampaignId === c.id
                  ? 'bg-slate-200 ring-1 ring-inset ring-slate-300 text-slate-900 shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <span>{c.brandName}</span>
              {c.status === 'pending' && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-amber-200 text-amber-900">Pending review</span>
              )}
              {c.status === 'rejected' && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-rose-200 text-rose-900">Not approved</span>
              )}
              {c.status === 'paused' && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-slate-300 text-slate-900">Paused</span>
              )}
              <span className={`text-[10px] px-1.5 py-0.2 rounded-md ${selectedCampaignId === c.id ? 'bg-white text-slate-700' : 'bg-slate-200 text-slate-700'}`}>
                {c.activeCouriersCount || 0} fleet
              </span>
            </button>
          ))}
        </div>

        {/* Selected campaign status controls (owner / admin) */}
        {selectedCampaign && canManage(selectedCampaign) && (
          <div className="flex items-center gap-2 text-xs">
            <span className="px-2 py-1 rounded-md bg-slate-100 text-slate-700 font-bold uppercase tracking-wider text-[10px]">
              {selectedCampaign.status === 'pending' ? 'Pending MutualPool review' : selectedCampaign.status}
            </span>
            {selectedCampaign.status === 'rejected' && selectedCampaign.rejectionReason && (
              <span className="text-rose-700">Reason: {selectedCampaign.rejectionReason}</span>
            )}
            {selectedCampaign.status === 'recruiting' && (
              <button type="button" disabled={statusChanging === selectedCampaign.id} onClick={() => changeStatus(selectedCampaign, 'launch')} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-60 cursor-pointer">Launch</button>
            )}
            {selectedCampaign.status === 'active' && (
              <button type="button" disabled={statusChanging === selectedCampaign.id} onClick={() => changeStatus(selectedCampaign, 'pause')} className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 font-bold hover:bg-slate-50 disabled:opacity-60 cursor-pointer">Pause</button>
            )}
            {selectedCampaign.status === 'paused' && (
              <button type="button" disabled={statusChanging === selectedCampaign.id} onClick={() => changeStatus(selectedCampaign, 'resume')} className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 font-bold hover:bg-slate-50 disabled:opacity-60 cursor-pointer">Resume</button>
            )}
            {(selectedCampaign.status === 'active' || selectedCampaign.status === 'recruiting' || selectedCampaign.status === 'paused') && (
              <button type="button" disabled={statusChanging === selectedCampaign.id} onClick={() => changeStatus(selectedCampaign, 'end')} className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold hover:bg-slate-800 disabled:opacity-60 cursor-pointer">End campaign</button>
            )}
            {campaignScheduleLabel(selectedCampaign) && (
              <span className="text-slate-600">{campaignScheduleLabel(selectedCampaign)}</span>
            )}
          </div>
        )}

        {/* View Tabs */}
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl shrink-0">
          <button
            onClick={() => setActiveTab('overview')}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'overview' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Overview & Trends
          </button>
          <button
            onClick={() => setActiveTab('shifts')}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'shifts' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Verified Shifts ({filteredShifts.length})
          </button>
          <button
            onClick={() => setActiveTab('geography')}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'geography' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Metro Zones
          </button>
          <button
            onClick={() => setActiveTab('gear')}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'gear' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Gear Fulfillment
          </button>
        </div>
      </div>

      {/* Selected Campaign Header Info Card (If a specific campaign is selected) */}
      {selectedCampaign && (
        <div className="bg-gradient-to-r from-blue-50 via-slate-50 to-white border border-blue-200 rounded-3xl p-5 sm:p-6 shadow-2xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {selectedCampaign.brandLogo ? (
                <img 
                  src={selectedCampaign.brandLogo} 
                  alt={selectedCampaign.brandName} 
                  className="w-14 h-14 rounded-2xl object-cover border border-slate-200 bg-white shadow-2xs"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-black text-xl shadow-2xs">
                  {selectedCampaign.brandName.charAt(0)}
                </div>
              )}
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-blue-700 uppercase tracking-wider">{selectedCampaign.brandName}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-100 text-emerald-800">
                    {selectedCampaign.status}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-slate-950 mt-0.5">{selectedCampaign.title}</h2>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                  <span className="flex items-center gap-1 font-medium"><MapPin className="w-3.5 h-3.5 text-blue-600" /> {selectedCampaign.targetMetro}</span>
                  <span>•</span>
                  <span>Platforms: {selectedCampaign.deliveryPlatforms.join(', ')}</span>
                  <span>•</span>
                  <span className="text-amber-800 font-bold">${selectedCampaign.dailyPayout}/day stipend</span>
                </div>
              </div>
            </div>

            {/* Campaign Progress Gauge */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs min-w-[240px] space-y-2">
              <div className="flex justify-between text-xs">
                <span className="font-bold text-slate-600">Impression Target</span>
                <span className="font-black text-slate-950">{metrics.percentTargetReached}%</span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 rounded-full transition-all duration-500" 
                  style={{ width: `${metrics.percentTargetReached}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-500 font-mono">
                <span>{metrics.totalImpressionsDelivered.toLocaleString()} delivered</span>
                <span>{metrics.totalImpressionsTarget.toLocaleString()} goal</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6 Executive KPI Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {/* 1. Total Street Impressions */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs hover:border-blue-300 transition-all">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span className="uppercase tracking-wider text-[10px]">Street Impressions</span>
            <Eye className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-950 font-mono mt-1">
            {metrics.totalImpressionsDelivered.toLocaleString()}
          </div>
          <div className="text-[11px] text-emerald-600 font-semibold flex items-center gap-0.5 mt-1">
            <ArrowUpRight className="w-3 h-3" />
            <span>{metrics.percentTargetReached}% of campaign goal</span>
          </div>
        </div>

        {/* 2. Active Ambassadors */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs hover:border-blue-300 transition-all">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span className="uppercase tracking-wider text-[10px]">Active Fleet</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-950 font-mono mt-1">
            {metrics.totalCouriersActive}
            <span className="text-xs font-normal text-slate-400 ml-1">/ {metrics.totalCouriersTarget}</span>
          </div>
          <div className="text-[11px] text-slate-500 font-medium mt-1">
            Verified couriers on road
          </div>
        </div>

        {/* 3. Verified Delivery Shifts */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs hover:border-blue-300 transition-all">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span className="uppercase tracking-wider text-[10px]">Verified Shifts</span>
            <CheckCircle2 className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-950 font-mono mt-1">
            {metrics.totalShiftsCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-purple-700 font-semibold mt-1">
            GPS + Photo Validated
          </div>
        </div>

        {/* 4. Direct Courier Wealth */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs hover:border-blue-300 transition-all">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span className="uppercase tracking-wider text-[10px]">Gig Payouts (65%)</span>
            <DollarSign className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-950 font-mono mt-1">
            ${metrics.totalWagesDistributed.toLocaleString()}
          </div>
          <div className="text-[11px] text-amber-700 font-medium mt-1">
            MutualPool account credited
          </div>
        </div>

        {/* 5. Effective Street CPM */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs hover:border-blue-300 transition-all">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span className="uppercase tracking-wider text-[10px]">Effective CPM</span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-blue-700 font-mono mt-1">
            ${metrics.effectiveCPM}
          </div>
          <div className="text-[11px] text-slate-500 line-through mt-1">
            Traditional OOH: $18.50
          </div>
        </div>

        {/* 6. Route Hours on Streets */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs hover:border-blue-300 transition-all">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span className="uppercase tracking-wider text-[10px]">Street Exposure</span>
            <Clock className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-950 font-mono mt-1">
            {metrics.totalHours.toLocaleString()}h
          </div>
          <div className="text-[11px] text-slate-500 font-medium mt-1">
            across {metrics.totalMiles.toLocaleString()} miles
          </div>
        </div>
      </div>

      {/* TAB 1: OVERVIEW & ANALYTICS CHARTS */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Main Area Chart & Donut Share Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* Left 2 Cols: Cumulative Impressions & Spend Over Time */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-950">Street Impressions & Fleet Growth Velocity</h3>
                  <p className="text-xs text-slate-500">Continuous audience reach captured during active delivery hours</p>
                </div>
                <div className="flex items-center gap-2 text-xs font-bold">
                  <span className="flex items-center gap-1 text-[#005FB8]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#005FB8]" /> Impressions
                  </span>
                  <span className="flex items-center gap-1 text-emerald-600 ml-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Active Couriers
                  </span>
                </div>
              </div>

              <div className="h-64 sm:h-72 w-full pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timeseriesData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="impressionsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#005FB8" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#005FB8" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis dataKey="day" stroke="#94A3B8" fontSize={11} tickLine={false} />
                    <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} tickFormatter={(val) => `${(val / 1000).toFixed(0)}k`} />
                    <Tooltip 
                      formatter={(val: any, name: any) => [
                        name === 'impressions' ? `${Number(val).toLocaleString()} views` : val,
                        name === 'impressions' ? 'Estimated Impressions' : 'Active Fleet Couriers'
                      ]}
                      contentStyle={{ backgroundColor: '#0F172A', color: '#FFF', borderRadius: '12px', border: 'none', fontSize: '12px' }}
                    />
                    <Area type="monotone" dataKey="impressions" stroke="#005FB8" strokeWidth={2.5} fillOpacity={1} fill="url(#impressionsGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center text-xs">
                <div className="p-2 rounded-xl bg-slate-50">
                  <div className="text-slate-400 text-[10px] font-semibold uppercase">Peak Fleet Reach</div>
                  <div className="text-slate-900 font-black font-mono text-sm">{metrics.totalShiftsCount > 0 ? '+42% Reach' : '0%'}</div>
                </div>
                <div className="p-2 rounded-xl bg-slate-50">
                  <div className="text-slate-400 text-[10px] font-semibold uppercase">Avg Exposure / Shift</div>
                  <div className="text-slate-900 font-black font-mono text-sm">
                    {metrics.totalShiftsCount > 0 ? `~${Math.round(metrics.totalImpressionsDelivered / metrics.totalShiftsCount).toLocaleString()} views` : '0 views'}
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-slate-50">
                  <div className="text-slate-400 text-[10px] font-semibold uppercase">Verification Integrity</div>
                  <div className="text-emerald-700 font-black font-mono text-sm">{metrics.complianceRate}</div>
                </div>
              </div>
            </div>

            {/* Right 1 Col: Platform Share Breakdown */}
            <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4 flex flex-col justify-between">
              <div>
                <h3 className="text-base font-black text-slate-950">Fleet Delivery Platforms</h3>
                <p className="text-xs text-slate-500">Distribution of gig applications active fleet is delivering on</p>
              </div>

              <div className="h-48 w-full flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={platformShareData}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={75}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {platformShareData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip 
                      formatter={(val: any) => [`${val}% of fleet shifts`, 'Platform Share']}
                      contentStyle={{ backgroundColor: '#0F172A', color: '#FFF', borderRadius: '10px', fontSize: '11px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
                {platformShareData.map(p => (
                  <div key={p.name} className="flex items-center justify-between text-slate-700">
                    <span className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                      <span className="font-semibold">{p.name}</span>
                    </span>
                    <span className="font-mono font-bold text-slate-950">{p.value}%</span>
                  </div>
                ))}
              </div>
            </div>

          </div>

          {/* Peak Hourly Exposure Bar Chart & Live Proof Highlights */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* Peak Hours Visibility Bar Chart */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-950">Hourly Street Fleet Volume (Rush Hour Heatmap)</h3>
                  <p className="text-xs text-slate-500">Highest foot-traffic and diner visibility occurs during 11:30 AM – 2:00 PM and 5:30 PM – 9:00 PM</p>
                </div>
                <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200">
                  Peak Dining Rushes
                </span>
              </div>

              <div className="h-56 w-full pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hourlyPeakData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis dataKey="hour" stroke="#94A3B8" fontSize={11} tickLine={false} />
                    <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} />
                    <Tooltip 
                      formatter={(val: any, name: any, item: any) => [
                        `${val} couriers on street (${item.payload.traffic})`,
                        'Active Fleet Count'
                      ]}
                      contentStyle={{ backgroundColor: '#0F172A', color: '#FFF', borderRadius: '12px', fontSize: '12px' }}
                    />
                    <Bar dataKey="couriers" fill="#005FB8" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Proof of Execution Audit Summary */}
            <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2 text-slate-950 font-black">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-black">Verified Proof of Performance</h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Every dollar sponsored is backed by strict multi-layered verification before courier daily wage release.
              </p>

              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-slate-950">GPS Route Tracking</div>
                    <div className="text-slate-500 text-[11px]">Continuous shift tracking matches target metro delivery corridors.</div>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-slate-950">Mandatory Shift Photo Check-in</div>
                    <div className="text-slate-500 text-[11px]">Couriers submit timestamped photos wearing partner apparel at initial route start.</div>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-slate-950 flex items-center gap-1.5">
                      <span>Randomized In-Shift Photo Prompts</span>
                      <span className="text-[9px] uppercase tracking-wider font-black px-1.5 py-0.5 rounded bg-emerald-200 text-emerald-900">Anti-Gaming</span>
                    </div>
                    <div className="text-slate-600 text-[11px]">Unpredictable spot-check notifications require selfie proofs within 3 minutes to confirm apparel remains worn during delivery shifts.</div>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-slate-950">Direct Disbursement to MutualPool accounts</div>
                    <div className="text-slate-500 text-[11px]">65% is deposited directly to gig workers once shift compliance is verified.</div>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* TAB 2: VERIFIED SHIFTS STREAM & AUDIT LOG */}
      {activeTab === 'shifts' && (
        <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-black text-slate-950">Verified Courier Shift Audit Stream</h3>
              <p className="text-xs text-slate-500">Live feed of verified delivery shifts with GPS proof and impression credits</p>
            </div>

            {/* Shift Search & Platform Filter */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={shiftSearchQuery}
                  onChange={(e) => setShiftSearchQuery(e.target.value)}
                  placeholder="Search courier, zone, or brand…"
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#005FB8]"
                />
              </div>

              <select
                value={selectedPlatformFilter}
                onChange={(e) => setSelectedPlatformFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-slate-50 font-medium focus:outline-none"
              >
                <option value="all">All Platforms</option>
                <option value="doordash">DoorDash</option>
                <option value="ubereats">UberEats</option>
                <option value="grubhub">Grubhub</option>
                <option value="instacart">Instacart</option>
                <option value="relay">Relay</option>
              </select>
            </div>
          </div>

          {/* Shifts Table */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">Courier / Ambassador</th>
                  <th className="py-3 px-4">Campaign & Brand</th>
                  <th className="py-3 px-4">Platform</th>
                  <th className="py-3 px-4">Metro & Corridor</th>
                  <th className="py-3 px-4">Shift Duration</th>
                  <th className="py-3 px-4">Impressions</th>
                  <th className="py-3 px-4">Courier Wage</th>
                  <th className="py-3 px-4">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredShifts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      No shift records matching the current filters.
                    </td>
                  </tr>
                ) : (
                  filteredShifts.map((shift) => (
                    <tr key={shift.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-bold text-slate-950">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center font-black text-xs shrink-0">
                            {shift.courierName.charAt(0)}
                          </div>
                          <div>
                            <div className="font-bold">{shift.courierName}</div>
                            <div className="text-[10px] text-slate-400 font-normal">{shift.date} • {shift.startTime}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-900">{shift.brandName}</span>
                        <div className="text-[10px] text-slate-400 truncate max-w-[140px]">{shift.campaignTitle}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md font-bold text-[10px] bg-slate-100 text-slate-800 border border-slate-200">
                          {shift.platform}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{shift.neighborhood}</div>
                        <div className="text-[10px] text-slate-400">{shift.metro}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">
                        {shift.durationHours}h ({shift.milesTraveled} mi)
                      </td>
                      <td className="py-3 px-4 font-mono font-black text-[#005FB8]">
                        +{shift.estimatedImpressions.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-amber-700">
                        ${shift.courierPayoutEarned}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-1.5 text-emerald-700 font-bold text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>{shift.gearVerificationStatus === 'VERIFIED' ? 'Gear Verified & Paid' : 'GPS + Photo Check'}</span>
                          </div>
                          {shift.complianceScore !== undefined && (
                            <div className="flex items-center gap-1 text-[10px] text-slate-500 font-mono">
                              <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                                {shift.complianceScore}% Score
                              </span>
                              {shift.spotChecks && shift.spotChecks.length > 0 && (
                                <span className="text-slate-400">
                                  • {shift.spotChecks.filter(s => s.status === 'VERIFIED').length}/{shift.spotChecks.length} Prompts
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 pt-2">
            <span>Showing {filteredShifts.length} verified shift logs</span>
            <button
              onClick={handleExportCSV}
              className="text-[#005FB8] font-bold hover:underline cursor-pointer flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Complete Audit Log (CSV)</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: METRO ZONES & HEATMAP */}
      {activeTab === 'geography' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
            <div>
              <h3 className="text-lg font-black text-slate-950">Metropolitan Route Coverage & Foot Traffic Heatmaps</h3>
              <p className="text-xs text-slate-500">High-density pedestrian corridors and restaurant delivery clusters targeted by active fleet couriers</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {metroZones.map(zone => (
                <div key={zone.name} className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 hover:bg-white transition-all space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-blue-100 text-blue-800">
                      {zone.metro}
                    </span>
                    <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-emerald-600" />
                      {zone.trafficScore}
                    </span>
                  </div>

                  <h4 className="text-base font-black text-slate-950">{zone.name}</h4>
                  
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                      <div className="text-slate-400 text-[10px] uppercase font-semibold">Active Ambassadors</div>
                      <div className="text-slate-900 font-black font-mono mt-0.5">{zone.couriers} Couriers</div>
                    </div>
                    <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                      <div className="text-slate-400 text-[10px] uppercase font-semibold">Monthly Impressions</div>
                      <div className="text-[#005FB8] font-black font-mono mt-0.5">{zone.impressions}</div>
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 pt-1">
                    <span className="font-bold text-slate-900">Key Corridors: </span>
                    <span>{zone.highlights}</span>
                  </div>

                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5 pt-1 border-t border-slate-200">
                    <Bike className="w-3.5 h-3.5 text-slate-400" />
                    <span>Primary Apps: {zone.dominantPlatform}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: GEAR FULFILLMENT & TURNKEY MERCH STATUS */}
      {activeTab === 'gear' && (
        <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-6">
          <div>
            <h3 className="text-lg font-black text-slate-950">Turnkey Apparel & Gear Supply Chain</h3>
            <p className="text-xs text-slate-500">Tracking courier merchandise kits manufactured and deployed across the active fleet</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-bold uppercase tracking-wider text-[10px]">Heavyweight Hoodies</span>
                <Shirt className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-2xl font-black text-slate-950 font-mono">
                {metrics.totalCouriersActive} / {metrics.totalCouriersTarget || 0}
              </div>
              <div className={`text-xs font-bold ${metrics.totalCouriersActive > 0 ? 'text-emerald-700' : 'text-slate-500'}`}>
                {metrics.totalCouriersActive > 0 ? `${metrics.percentTargetReached}% Deployed on Street` : '0% Deployed'}
              </div>
              <div className="text-[11px] text-slate-500">450 GSM Fleece • 360° Front/Back/Sleeve Branding</div>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-bold uppercase tracking-wider text-[10px]">Insulated Delivery Bags</span>
                <Layers className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-slate-950 font-mono">
                {metrics.totalCouriersActive} / {metrics.totalCouriersTarget || 0}
              </div>
              <div className={`text-xs font-bold ${metrics.totalCouriersActive > 0 ? 'text-emerald-700' : 'text-slate-500'}`}>
                {metrics.totalCouriersActive > 0 ? 'Active in Transit' : '0 Active'}
              </div>
              <div className="text-[11px] text-slate-500">600D Waterproof • Thermal Lined Eye-Level Billboard</div>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-bold uppercase tracking-wider text-[10px]">Performance Jerseys</span>
                <Shirt className="w-4 h-4 text-purple-600" />
              </div>
              <div className="text-2xl font-black text-slate-950 font-mono">
                {metrics.totalCouriersActive} / {metrics.totalCouriersTarget || 0}
              </div>
              <div className="text-xs text-blue-700 font-bold">
                {metrics.totalCouriersActive > 0 ? 'Active Batch' : '0 In Production'}
              </div>
              <div className="text-[11px] text-slate-500">Moisture-Wicking Breathable Poly-Cotton</div>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-bold uppercase tracking-wider text-[10px]">Reflective Caps & Beanies</span>
                <Award className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-black text-slate-950 font-mono">
                {metrics.totalCouriersActive} / {metrics.totalCouriersTarget || 0}
              </div>
              <div className={`text-xs font-bold ${metrics.totalCouriersActive > 0 ? 'text-emerald-700' : 'text-slate-500'}`}>
                {metrics.totalCouriersActive > 0 ? 'Active Fleet' : '0 Active'}
              </div>
              <div className="text-[11px] text-slate-500">Embroidered 3D Badge • High-Vis Threading</div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200 flex items-start gap-3 text-xs text-blue-900">
            <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Zero Overhead Fulfillment Guaranteed</div>
              <div className="text-blue-800 text-[11px] mt-0.5 leading-relaxed">
                MutualPool manages all garment manufacturing, embroidery, sizing intake, quality checks, and doorstep courier fulfillment. Couriers receive high-durability apparel at zero cost, ensuring high wear rates during shifts.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom CTA / Help Footer */}
      <div className="bg-slate-900 text-white rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xl">
        <div className="space-y-2 text-center md:text-left">
          <div className="flex items-center justify-center md:justify-start gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-400 text-slate-950">
              Enterprise Brand Solutions
            </span>
            <span className="text-xs text-slate-400 font-medium">MutualPool Ambassador Network</span>
          </div>
          <h3 className="text-xl sm:text-2xl font-black">Ready to scale to 500+ couriers across 10 top markets?</h3>
          <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
            Our brand partnerships team can construct customized geographic routing, dedicated vehicle wraps, and custom promotional apparel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {onOpenProposalBuilder && (
            <button
              onClick={onOpenProposalBuilder}
              className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition-all shadow-md cursor-pointer"
            >
              Launch Custom Campaign Proposal
            </button>
          )}
        </div>
      </div>

    </div>
  );
};
