import React, { useEffect, useState } from 'react';
import { X, RefreshCw, ShoppingCart, AlertTriangle } from 'lucide-react';
import type { GearDesignOrder } from '../types';

interface Quote {
  valid: boolean;
  problems: string[];
  units: number;
  costs: { manufacturingUsd: number; fulfillmentUsd: number; shippingUsd: number; totalUsd: number } | null;
  sponsor?: { sponsorUnitUsd: number; sponsorTotalUsd: number; marginUsd: number; marginPct: number } | null;
  delivery: { minDate: string; maxDate: string } | null;
  live: boolean;
}

const EMPTY_ADDRESS = { firstName: '', lastName: '', address1: '', address2: '', city: '', state: '', zip: '', country: 'US', phone: '' };
const usd = (n: number) => `$${n.toFixed(2)}`;

/**
 * Admin: order an approved gear design from Fourthwall. The admin enters units
 * per size and a shipping address, checks Fourthwall's price, then orders.
 * Fourthwall charges the shop's payment method.
 */
export const FourthwallOrderModal: React.FC<{ design: GearDesignOrder; onClose: () => void; onOrdered: (d: GearDesignOrder) => void }> = ({ design, onClose, onOrdered }) => {
  const [sizes, setSizes] = useState<string[]>([]);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [address, setAddress] = useState(EMPTY_ADDRESS);
  const [minimum, setMinimum] = useState<number | null>(null);
  const [live, setLive] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`/api/fourthwall/designs/${design.id}/order-options`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { setError(data.message || 'Could not load sizes from Fourthwall.'); return; }
        setSizes(data.sizes || []);
        setMinimum(data.minimumOrder ?? null);
        setLive(Boolean(data.live));
        // One size only (bags, caps): put the planned quantity there.
        if ((data.sizes || []).length === 1) setQty({ [data.sizes[0]]: String(data.plannedUnits || '') });
      } finally {
        setLoading(false);
      }
    })();
  }, [design.id]);

  const body = () => ({
    sizes: Object.fromEntries(Object.entries(qty).map(([k, v]) => [k, Number(v) || 0])),
    shipTo: address,
  });
  const units = Object.values(qty).reduce((s, v) => s + (Number(v) || 0), 0);

  const edit = (fn: () => void) => { fn(); setQuote(null); setError(''); };

  const checkPrice = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/fourthwall/designs/${design.id}/order-quote`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body()) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.message || 'Fourthwall could not price this order.'); return; }
      setQuote(data);
    } finally {
      setBusy(false);
    }
  };

  const placeOrder = async () => {
    if (!quote?.costs) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/fourthwall/designs/${design.id}/order`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body(), confirmTotalUsd: quote.costs.totalUsd }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'The order was not placed.');
        if (data.error === 'PRICE_CHANGED') setQuote(null);
        return;
      }
      onOrdered(data.design);
    } finally {
      setBusy(false);
    }
  };

  const field = (key: keyof typeof EMPTY_ADDRESS, label: string, className = '') => (
    <label className={`text-[11px] text-slate-600 ${className}`}>
      {label}
      <input value={address[key]} onChange={e => edit(() => setAddress(a => ({ ...a, [key]: e.target.value })))} className="mt-0.5 w-full px-2 py-1 border border-[#DDE1E6] rounded-lg text-xs text-slate-900" />
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="fw-order-title">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="fw-order-title" className="font-extrabold text-sm">Order from Fourthwall</h3>
            <p className="text-[11px] text-slate-600">{design.sponsorBrand} · {design.gearName} · {design.fourthwallColorName}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded hover:bg-gray-100"><X className="w-4 h-4" /></button>
        </div>

        {design.fourthwallMockups?.[0] && <img src={design.fourthwallMockups[0]} alt="Fourthwall mockup" className="w-full max-h-56 object-contain rounded-lg bg-slate-50" />}

        {loading ? (
          <div className="text-xs text-slate-500 flex items-center gap-2"><RefreshCw className="w-3 h-3 animate-spin" /> Loading sizes…</div>
        ) : (
          <>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Units per size (planned: {design.quantity}{minimum ? `, Fourthwall minimum ${minimum}` : ''})</div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {sizes.map(sz => (
                  <label key={sz} className="text-[11px] text-slate-600">
                    {sz}
                    <input inputMode="numeric" value={qty[sz] || ''} onChange={e => edit(() => setQty(q => ({ ...q, [sz]: e.target.value.replace(/\D/g, '').slice(0, 4) })))} className="mt-0.5 w-full px-2 py-1 border border-[#DDE1E6] rounded-lg text-xs text-slate-900" />
                  </label>
                ))}
              </div>
              <div className="text-[11px] text-slate-600 mt-1">Total: <strong>{units}</strong> units</div>
            </div>

            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Ship to</div>
              <div className="grid grid-cols-2 gap-2">
                {field('firstName', 'First name')}
                {field('lastName', 'Last name')}
                {field('address1', 'Address', 'col-span-2')}
                {field('address2', 'Apt, suite (optional)', 'col-span-2')}
                {field('city', 'City')}
                {field('state', 'State')}
                {field('zip', 'ZIP')}
                {field('country', 'Country (2 letters)')}
                {field('phone', 'Phone (optional)', 'col-span-2')}
              </div>
            </div>

            {quote && (
              <div className={`rounded-lg border p-3 text-[11px] space-y-1 ${quote.valid ? 'border-[#DDE1E6]' : 'border-red-200 bg-red-50'}`}>
                {!quote.valid && <div className="text-red-800 font-semibold pb-1">{quote.problems.join(' ') || 'Fourthwall would not accept this order.'}</div>}
                {quote.costs ? (
                  <>
                    <div className="flex justify-between"><span>Making {quote.units} units</span><span>{usd(quote.costs.manufacturingUsd)}</span></div>
                    <div className="flex justify-between"><span>Fulfillment</span><span>{usd(quote.costs.fulfillmentUsd)}</span></div>
                    <div className="flex justify-between"><span>Shipping</span><span>{usd(quote.costs.shippingUsd)}</span></div>
                    <div className="flex justify-between font-bold text-slate-900 border-t border-[#DDE1E6] pt-1"><span>Fourthwall charges</span><span>{usd(quote.costs.totalUsd)}</span></div>
                    {quote.sponsor && (
                      <>
                        <div className="flex justify-between pt-1"><span>{design.sponsorBrand} pays ({quote.units} × {usd(quote.sponsor.sponsorUnitUsd)})</span><span>{usd(quote.sponsor.sponsorTotalUsd)}</span></div>
                        <div className={`flex justify-between font-bold ${quote.sponsor.marginUsd > 0 ? 'text-emerald-700' : 'text-red-700'}`}><span>Our margin</span><span>{usd(quote.sponsor.marginUsd)} ({quote.sponsor.marginPct}%)</span></div>
                        {quote.sponsor.marginUsd <= 0 && (
                          <div className="text-red-800 bg-red-50 border border-red-200 rounded px-2 py-1">Fourthwall charges more than the sponsor pays. Raise the sponsor price in Fourthwall setup before ordering.</div>
                        )}
                        {quote.sponsor.marginUsd > 0 && quote.sponsor.marginPct < 15 && (
                          <div className="text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">Thin margin: shipping takes most of it.</div>
                        )}
                      </>
                    )}
                    {quote.delivery && <div className="text-slate-500">Estimated delivery {quote.delivery.minDate} to {quote.delivery.maxDate}</div>}
                  </>
                ) : null}
              </div>
            )}
          </>
        )}

        {error && <p className="text-[11px] text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2 flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0" />{error}</p>}

        {!live && !loading && <p className="text-[11px] text-slate-500">Demo mode: nothing is ordered or charged.</p>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg border border-[#DDE1E6] text-xs font-semibold">Cancel</button>
          {quote?.valid && quote.costs ? (
            <button type="button" disabled={busy} onClick={placeOrder} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5">
              <ShoppingCart className="w-3.5 h-3.5" /> {busy ? 'Ordering…' : `Place order (${usd(quote.costs.totalUsd)})`}
            </button>
          ) : (
            <button type="button" disabled={busy || loading || units === 0} onClick={checkPrice} className="px-3 py-1.5 rounded-lg bg-[#005FB8] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5">
              {busy && <RefreshCw className="w-3 h-3 animate-spin" />} Check price
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
