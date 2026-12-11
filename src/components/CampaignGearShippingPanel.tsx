import React, { useEffect, useState } from 'react';
import { Package, RefreshCw, Truck, CheckCircle2, Copy, Undo2 } from 'lucide-react';

interface Enrollment {
  id: string;
  campaignId: string;
  campaignTitle: string;
  brandName: string;
  campaignStatus: string;
  enrolledAt: string;
  gearStatus: 'TO_SHIP' | 'SHIPPED' | 'DELIVERED';
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  shipTo: { name: string; street: string; city: string; state: string; zipCode: string } | null;
  sizes: { jacketSize: string; shirtSize: string } | null;
  courier: { id: string; name: string; email: string | null };
}

const CARRIERS = ['UPS', 'USPS', 'FedEx', 'DHL', 'Other'];
const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  TO_SHIP: { label: 'To ship', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  SHIPPED: { label: 'Shipped', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  DELIVERED: { label: 'Delivered', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
};
const addressText = (a: NonNullable<Enrollment['shipTo']>) => `${a.name}\n${a.street}\n${a.city}, ${a.state} ${a.zipCode}`;

/**
 * Admin Ops: couriers who enrolled in a brand campaign, where to send their
 * gear, and its shipping status. Marking it shipped tells the courier (in the
 * app and by email) with the tracking link.
 */
export const CampaignGearShippingPanel: React.FC = () => {
  const [rows, setRows] = useState<Enrollment[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, { carrier: string; tracking: string }>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [showAll, setShowAll] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/campaign-enrollments');
      const data = await res.json().catch(() => ({}));
      if (res.ok) setRows(data.enrollments || []);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const update = async (row: Enrollment, body: Record<string, unknown>, done: string) => {
    setBusy(row.id);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/campaign-enrollments/${row.id}/gear`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage({ ok: false, text: data.message || 'Could not save.' }); return; }
      setRows(list => list.map(r => (r.id === row.id ? { ...r, ...data.enrollment } : r)));
      setMessage({ ok: true, text: done });
    } finally {
      setBusy(null);
    }
  };

  const toShip = rows.filter(r => r.gearStatus === 'TO_SHIP');
  const shown = showAll ? rows : toShip;

  return (
    <div className="bg-white border border-[#DDE1E6] rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="font-extrabold text-sm flex items-center gap-2">
          <Package className="w-4 h-4 text-[#005FB8]" /> Campaign gear shipping
          {toShip.length > 0 && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">{toShip.length} to ship</span>}
        </h3>
        <div className="flex items-center gap-2">
          <label className="text-[11px] text-slate-600 flex items-center gap-1">
            <input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Show shipped and delivered
          </label>
          <button type="button" onClick={load} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 text-[11px] font-semibold">
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>
      <p className="text-[11px] text-slate-600">
        Couriers who enrolled in a brand campaign and where to send their gear. Mark each one shipped with the carrier and tracking number: the courier is told in the app and by email. Addresses are private; don't copy them anywhere else.
      </p>
      {message && (
        <p className={`text-[11px] rounded-lg px-3 py-2 border ${message.ok ? 'text-emerald-800 bg-emerald-50 border-emerald-200' : 'text-red-800 bg-red-50 border-red-200'}`}>{message.text}</p>
      )}

      {shown.length === 0 ? (
        <p className="text-[11px] text-slate-500">{showAll ? 'No enrollments yet.' : 'Nothing to ship.'}</p>
      ) : (
        <div className="space-y-3">
          {shown.map(r => {
            const f = form[r.id] || { carrier: 'UPS', tracking: '' };
            const setF = (patch: Partial<typeof f>) => setForm(all => ({ ...all, [r.id]: { ...f, ...patch } }));
            const st = STATUS_LABEL[r.gearStatus] || STATUS_LABEL.TO_SHIP;
            return (
              <div key={r.id} className="border border-[#DDE1E6] rounded-xl p-3 space-y-2 text-[11px]">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{r.courier.name}</div>
                    <div className="text-slate-600">{r.brandName}: {r.campaignTitle}{r.campaignStatus === 'completed' ? ' (ended)' : ''}</div>
                    <div className="text-slate-500">Enrolled {new Date(r.enrolledAt).toLocaleDateString()}{r.courier.email ? ` · ${r.courier.email}` : ''}</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${st.cls}`}>{st.label}</span>
                </div>

                <div className="grid sm:grid-cols-2 gap-2">
                  <div className="bg-slate-50 rounded-lg p-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-0.5 flex items-center justify-between">
                      Ship to
                      {r.shipTo && (
                        <button type="button" onClick={() => { navigator.clipboard?.writeText(addressText(r.shipTo!)); setMessage({ ok: true, text: 'Address copied.' }); }} className="inline-flex items-center gap-0.5 text-[#005FB8] normal-case font-semibold">
                          <Copy className="w-3 h-3" /> Copy
                        </button>
                      )}
                    </div>
                    {r.shipTo ? <div className="whitespace-pre-line text-slate-800">{addressText(r.shipTo)}</div> : <div className="text-slate-500">No address (enrolled before addresses were recorded). Ask the courier for it.</div>}
                  </div>
                  <div className="bg-slate-50 rounded-lg p-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-0.5">Sizes</div>
                    {r.sizes ? <div className="text-slate-800">Jacket {r.sizes.jacketSize} · Shirt {r.sizes.shirtSize}</div> : <div className="text-slate-500">Not given</div>}
                    {r.trackingNumber && (
                      <div className="mt-1 text-slate-700">
                        {r.carrier}{' '}
                        {r.trackingUrl ? <a href={r.trackingUrl} target="_blank" rel="noopener noreferrer" className="text-[#005FB8] underline font-mono">{r.trackingNumber}</a> : <span className="font-mono">{r.trackingNumber}</span>}
                        {r.shippedAt ? ` · shipped ${new Date(r.shippedAt).toLocaleDateString()}` : ''}
                        {r.deliveredAt ? ` · delivered ${new Date(r.deliveredAt).toLocaleDateString()}` : ''}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {r.gearStatus === 'TO_SHIP' && (
                    <>
                      <select value={f.carrier} onChange={e => setF({ carrier: e.target.value })} className="border border-[#DDE1E6] rounded-lg px-1.5 py-1 text-[11px]">
                        {CARRIERS.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                      <input value={f.tracking} onChange={e => setF({ tracking: e.target.value.slice(0, 40) })} placeholder="Tracking number" className="flex-1 min-w-[160px] px-2 py-1 border border-[#DDE1E6] rounded-lg text-[11px] font-mono" />
                      <button type="button" disabled={busy === r.id || !f.tracking.trim()} onClick={() => update(r, { status: 'SHIPPED', carrier: f.carrier, trackingNumber: f.tracking }, `Marked shipped; ${r.courier.name} was notified.`)} className="px-2.5 py-1 rounded-lg bg-[#005FB8] disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1">
                        <Truck className="w-3 h-3" /> Mark shipped
                      </button>
                    </>
                  )}
                  {r.gearStatus === 'SHIPPED' && (
                    <button type="button" disabled={busy === r.id} onClick={() => update(r, { status: 'DELIVERED' }, 'Marked delivered.')} className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Mark delivered
                    </button>
                  )}
                  {r.gearStatus !== 'TO_SHIP' && (
                    <button type="button" disabled={busy === r.id} onClick={() => { if (window.confirm('Move this back to "To ship"? The tracking number is cleared.')) update(r, { status: 'TO_SHIP' }, 'Moved back to "To ship".'); }} className="px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 disabled:opacity-50 text-[11px] font-semibold inline-flex items-center gap-1">
                      <Undo2 className="w-3 h-3" /> Undo
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
