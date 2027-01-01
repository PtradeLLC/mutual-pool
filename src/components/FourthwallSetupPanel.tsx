import React, { useEffect, useState } from 'react';
import { Settings2, RefreshCw, Search, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { FourthwallGearSetup, GearColor, GearPrintZone, GearProductType } from '../types';

interface GearRow {
  type: GearProductType;
  name: string;
  zones: { zone: GearPrintZone; label: string }[];
  colors: GearColor[];
  setup: FourthwallGearSetup | null;
  /** Why advertisers don't see this item; null when they do. */
  notOffered?: string | null;
  pricing?: { unitCostUsd: number; costIsEstimate: boolean; sponsorPriceUsd: number; priceIsDefault: boolean; markupPct: number };
}

const money = (n: number) => `$${n.toFixed(2)}`;

/** Our cost and the sponsor's price per unit for one gear item. */
const PricingRow: React.FC<{ row: GearRow; saving: boolean; onSave: (body: Record<string, unknown>) => void }> = ({ row, saving, onSave }) => {
  const p = row.pricing;
  const [cost, setCost] = useState('');
  const [price, setPrice] = useState('');
  useEffect(() => {
    setCost(p && !p.costIsEstimate ? p.unitCostUsd.toFixed(2) : '');
    setPrice(p && !p.priceIsDefault ? p.sponsorPriceUsd.toFixed(2) : '');
  }, [p?.unitCostUsd, p?.sponsorPriceUsd, p?.costIsEstimate, p?.priceIsDefault]);
  if (!p) return null;
  const margin = p.sponsorPriceUsd - p.unitCostUsd;
  return (
    <div className="bg-slate-50 rounded-lg p-2 space-y-1.5">
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Pricing per unit</div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-[11px] text-slate-600">
          Our Fourthwall cost
          <input inputMode="decimal" value={cost} placeholder={p.unitCostUsd.toFixed(2)} onChange={e => setCost(e.target.value.replace(/[^\d.]/g, '').slice(0, 7))} className="mt-0.5 block w-24 px-2 py-1 border border-[#DDE1E6] rounded-lg text-xs text-slate-900" />
        </label>
        <label className="text-[11px] text-slate-600">
          Sponsor price
          <input inputMode="decimal" value={price} placeholder={`${p.sponsorPriceUsd.toFixed(2)} (default)`} onChange={e => setPrice(e.target.value.replace(/[^\d.]/g, '').slice(0, 7))} className="mt-0.5 block w-32 px-2 py-1 border border-[#DDE1E6] rounded-lg text-xs text-slate-900" />
        </label>
        <button type="button" disabled={saving} onClick={() => onSave({ unitCostUsd: cost || null, sponsorPriceUsd: price || null })} className="px-2.5 py-1 rounded-lg bg-[#005FB8] disabled:opacity-50 text-white text-[11px] font-bold">
          Save prices
        </button>
      </div>
      <div className="text-[11px] text-slate-600">
        Sponsors pay <strong>{money(p.sponsorPriceUsd)}</strong>; we pay Fourthwall {p.costIsEstimate ? 'about ' : ''}{money(p.unitCostUsd)}
        {' '}(margin <strong className={margin > 0 ? 'text-emerald-700' : 'text-red-700'}>{money(margin)}</strong> before shipping).
        {p.priceIsDefault ? ` The sponsor price is our cost plus ${p.markupPct}%; enter a price to set your own.` : ''}
        {p.costIsEstimate ? ' The cost is an estimate: enter what Fourthwall charges you.' : ''}
      </div>
    </div>
  );
};

interface TemplateHit {
  productId: string;
  name: string;
  brand?: string;
  category?: string;
  thumbnail?: string;
  basePriceUsd: number | null;
  productionMethod?: string;
}

/**
 * Admin Ops: which Fourthwall product each Gear Studio item is printed on,
 * which Fourthwall print area each print zone uses, and which Fourthwall color
 * each gear color maps to. A design can only be approved once its gear type is
 * set up here (src/server/gearFulfillment.ts).
 */
export const FourthwallSetupPanel: React.FC = () => {
  const [gear, setGear] = useState<GearRow[]>([]);
  const [status, setStatus] = useState<{ connected: boolean; live: boolean; webhookSecretSet: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [searchFor, setSearchFor] = useState<GearProductType | null>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<TemplateHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/fourthwall/setup');
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setGear(data.gear || []);
        setStatus({ connected: Boolean(data.connected), live: Boolean(data.live), webhookSecretSet: Boolean(data.webhookSecretSet) });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const search = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSearching(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/fourthwall/templates?q=${encodeURIComponent(query)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage({ ok: false, text: data.message || 'Search failed.' }); setHits([]); return; }
      setHits(data.results || []);
    } finally {
      setSearching(false);
    }
  };

  const save = async (type: GearProductType, body: Record<string, unknown>) => {
    setSaving(type);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/fourthwall/setup/${type}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage({ ok: false, text: data.message || 'Could not save.' }); return; }
      setGear(rows => rows.map(r => (r.type === type ? { ...r, setup: data.setup } : r)));
      setMessage({ ok: true, text: 'Saved.' });
      load();
      setSearchFor(null);
      setHits([]);
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="bg-white border border-[#DDE1E6] rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-extrabold text-sm flex items-center gap-2">
          <Settings2 className="w-4 h-4 text-[#005FB8]" /> Fourthwall setup
          {status && (
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${!status.connected ? 'bg-amber-50 text-amber-700' : status.live ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600'}`}>
              {!status.connected ? 'Not connected' : status.live ? 'Live' : 'Demo'}
            </span>
          )}
        </h3>
        <button type="button" onClick={load} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 text-[11px] font-semibold">
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>
      <p className="text-[11px] text-slate-600">
        Choose the Fourthwall product each gear item is printed on, and what sponsors pay for it. When a design is approved, its artwork is put on that product (kept hidden from your shop); the order is placed separately. Sponsors never see our Fourthwall cost.
      </p>
      {status && !status.connected && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Fourthwall isn't connected. Add FOURTHWALL_API_USERNAME and FOURTHWALL_API_PASSWORD (Fourthwall &gt; Settings &gt; For developers &gt; Open API).
        </p>
      )}
      {status && status.connected && !status.webhookSecretSet && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          FOURTHWALL_WEBHOOK_SECRET isn't set, so order updates from Fourthwall are refused. Use "Refresh status" on each order until it is.
        </p>
      )}
      {message && (
        <p className={`text-[11px] rounded-lg px-3 py-2 border ${message.ok ? 'text-emerald-800 bg-emerald-50 border-emerald-200' : 'text-red-800 bg-red-50 border-red-200'}`}>{message.text}</p>
      )}

      <div className="space-y-3">
        {gear.map(row => {
          const s = row.setup;
          return (
            <div key={row.type} className="border border-[#DDE1E6] rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    {s ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
                    {row.name}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {s ? <>Printed on <strong>{s.templateName}</strong>{s.templateBrand ? ` (${s.templateBrand})` : ''}{s.minimumOrder ? ` · minimum ${s.minimumOrder}` : ''}</> : 'No Fourthwall product chosen'}
                  </div>
                </div>
                <span className={`ml-auto px-1.5 py-0.5 rounded text-[10px] font-bold ${row.notOffered ? 'bg-slate-100 text-slate-600' : 'bg-emerald-50 text-emerald-700'}`}>
                  {row.notOffered ? 'Hidden from advertisers' : 'Shown to advertisers'}
                </span>
                <button
                  type="button"
                  disabled={!status?.connected}
                  onClick={() => { setSearchFor(searchFor === row.type ? null : row.type); setHits([]); setQuery(row.name.split(' ').slice(-1)[0]); }}
                  className="px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 disabled:opacity-50 text-[11px] font-semibold"
                >
                  {s ? 'Change product' : 'Choose product'}
                </button>
              </div>

              {row.notOffered && <p className="text-[11px] text-slate-600">{row.notOffered}</p>}

              {searchFor === row.type && (
                <div className="bg-slate-50 rounded-lg p-2 space-y-2">
                  <form onSubmit={search} className="flex gap-2">
                    <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search Fourthwall products, e.g. hoodie" className="flex-1 px-2 py-1 border border-[#DDE1E6] rounded-lg text-xs" />
                    <button type="submit" className="px-2.5 py-1 rounded-lg bg-[#005FB8] text-white text-[11px] font-bold inline-flex items-center gap-1">
                      <Search className={`w-3 h-3 ${searching ? 'animate-pulse' : ''}`} /> Search
                    </button>
                  </form>
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-200">
                    {hits.map(h => (
                      <div key={h.productId} className="flex items-center gap-2 py-1.5">
                        {h.thumbnail ? <img src={h.thumbnail} alt="" className="w-10 h-10 object-cover rounded" /> : <div className="w-10 h-10 bg-slate-200 rounded" />}
                        <div className="flex-1 min-w-0">
                          <div className="text-[11px] font-semibold text-slate-900 truncate">{h.name}</div>
                          <div className="text-[10px] text-slate-500 truncate">{[h.brand, h.productionMethod, h.basePriceUsd !== null ? `from $${h.basePriceUsd.toFixed(2)}` : ''].filter(Boolean).join(' · ')}</div>
                        </div>
                        <button type="button" disabled={saving === row.type} onClick={() => save(row.type, { templateId: h.productId })} className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[10px] font-bold">
                          Use this
                        </button>
                      </div>
                    ))}
                    {!searching && hits.length === 0 && <div className="text-[11px] text-slate-500 py-2">Search to see Fourthwall products.</div>}
                  </div>
                </div>
              )}

              {s && <PricingRow row={row} saving={saving === row.type} onSave={body => save(row.type, body)} />}

              {s && (
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Print zones</div>
                    {row.zones.map(z => (
                      <label key={z.zone} className="flex items-center justify-between gap-2 text-[11px] py-0.5">
                        <span className="text-slate-700 truncate">{z.label}</span>
                        <select
                          value={s.zoneRegions[z.zone] || ''}
                          disabled={saving === row.type}
                          onChange={e => save(row.type, { zoneRegions: { [z.zone]: e.target.value } })}
                          className="border border-[#DDE1E6] rounded px-1 py-0.5 text-[11px] max-w-[45%]"
                        >
                          <option value="">Not printed</option>
                          {s.regions.map(r => <option key={r.region} value={r.region}>{r.name}</option>)}
                        </select>
                      </label>
                    ))}
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Colors</div>
                    {row.colors.map(c => (
                      <label key={c} className="flex items-center justify-between gap-2 text-[11px] py-0.5">
                        <span className="text-slate-700">{c.replace(/_/g, ' ').toLowerCase()}</span>
                        <select
                          value={s.colorMap[c] || ''}
                          disabled={saving === row.type}
                          onChange={e => save(row.type, { colorMap: { [c]: e.target.value } })}
                          className="border border-[#DDE1E6] rounded px-1 py-0.5 text-[11px] max-w-[55%]"
                        >
                          <option value="">Not offered</option>
                          {s.templateColors.map(name => <option key={name} value={name}>{name}</option>)}
                        </select>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
