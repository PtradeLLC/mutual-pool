import React, { useEffect, useState } from 'react';
import { X, Plus, Trash2, ShieldCheck, Loader2 } from 'lucide-react';
import type { PayoutMethod, PayoutMethodType } from '../types';
import { useToast } from '../context/ToastContext';
import { FeeBillingSection } from './FeeBillingSection';

// "How you get paid" for Direct Pay pods (src/server/directPay.ts): the
// accounts pod members pay in your payout week. Shown only to your own pod's
// members, and only while a payment to you is open.

const METHODS: Array<{ type: PayoutMethodType; label: string; placeholder: string; hint: string }> = [
  { type: 'CASHAPP', label: 'Cash App', placeholder: '$YourCashtag', hint: 'Your $cashtag' },
  { type: 'VENMO', label: 'Venmo', placeholder: '@your-username', hint: 'Your Venmo username' },
  { type: 'PAYPAL', label: 'PayPal', placeholder: 'paypal.me/YourName', hint: 'Your paypal.me name' },
  { type: 'ZELLE', label: 'Zelle', placeholder: 'you@example.com or (555) 555-0100', hint: 'The email or US mobile number your Zelle uses' },
];
const labelOf = (t: PayoutMethodType) => METHODS.find(m => m.type === t)?.label || t;

interface Draft {
  type: PayoutMethodType;
  handle: string;
  accountName: string;
  confirmed: boolean;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  defaultName?: string;
  onSaved?: (methods: PayoutMethod[]) => void;
  onFeesChanged?: () => void;
}

const shown = (m: Pick<PayoutMethod, 'type' | 'handle'>) => {
  if (m.type === 'CASHAPP') return `$${m.handle}`;
  if (m.type === 'VENMO') return `@${m.handle}`;
  if (m.type === 'PAYPAL') return `paypal.me/${m.handle}`;
  const p = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(m.handle);
  return p ? `(${p[1]}) ${p[2]}-${p[3]}` : m.handle;
};

export const PayoutMethodsModal: React.FC<Props> = ({ isOpen, onClose, defaultName, onSaved, onFeesChanged }) => {
  const toast = useToast();
  const [methods, setMethods] = useState<PayoutMethod[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setDraft(null);
    setLoading(true);
    fetch('/api/direct-pay/methods', { headers: { Accept: 'application/json' } })
      .then(r => (r.ok ? r.json() : Promise.reject(r)))
      .then(body => setMethods(Array.isArray(body.methods) ? body.methods : []))
      .catch(() => setError('Could not load your payout methods. Please try again.'))
      .finally(() => setLoading(false));
  }, [isOpen]);

  if (!isOpen) return null;

  const unused = METHODS.filter(m => !methods.some(x => x.type === m.type));

  const save = async (next: Array<Omit<PayoutMethod, 'confirmedAt'> & { confirmed: true }>) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/direct-pay/methods', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ methods: next }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.message || 'Could not save. Please check the details and try again.');
        return false;
      }
      setMethods(body.methods || []);
      onSaved?.(body.methods || []);
      return true;
    } catch {
      setError('Could not save. Please check your connection and try again.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const existing = () => methods.map(m => ({ type: m.type, handle: m.handle, accountName: m.accountName, confirmed: true as const }));

  const addDraft = async () => {
    if (!draft) return;
    if (!draft.confirmed) {
      setError(`Confirm that this ${labelOf(draft.type)} account is yours and shows your name.`);
      return;
    }
    const ok = await save([...existing(), { type: draft.type, handle: draft.handle, accountName: draft.accountName, confirmed: true }]);
    if (ok) {
      setDraft(null);
      toast.success(`${labelOf(draft.type)} added. Pod members will see it in your payout week.`);
    }
  };

  const remove = async (type: PayoutMethodType) => {
    const ok = await save(existing().filter(m => m.type !== type));
    if (ok) toast.info(`${labelOf(type)} removed.`);
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="payout-methods-title">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between p-5 border-b border-gray-200">
          <div>
            <h2 id="payout-methods-title" className="text-lg font-bold text-[#111827]">How you pay and get paid</h2>
            <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
              In your payout week, the other members of your pod send their payments straight to you. MutualPool never holds the money.
              Only your pod&apos;s members see these details, and only while a payment to you is open.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-md hover:bg-gray-100 text-gray-500 cursor-pointer" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-[#6B7280]"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
          ) : methods.length === 0 && !draft ? (
            <p className="text-sm text-[#374151]">Add at least one account so your pod can pay you. You need one before your pod can start.</p>
          ) : (
            <ul className="space-y-2">
              {methods.map(m => (
                <li key={m.type} className="flex items-center justify-between gap-3 p-3 rounded-lg border border-gray-200 bg-gray-50">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#111827]">{labelOf(m.type)} <span className="font-mono font-semibold">{shown(m)}</span></div>
                    <div className="text-xs text-[#6B7280] flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Shows as {m.accountName}</div>
                  </div>
                  <button type="button" disabled={saving} onClick={() => remove(m.type)} className="p-2 rounded-md text-rose-600 hover:bg-rose-50 disabled:opacity-50 cursor-pointer" aria-label={`Remove ${labelOf(m.type)}`}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {draft ? (
            <div className="p-4 rounded-xl border border-[#005FB8]/30 bg-blue-50/40 space-y-3">
              <div className="flex flex-wrap gap-2">
                {unused.map(m => (
                  <button key={m.type} type="button" onClick={() => setDraft({ ...draft, type: m.type, handle: '' })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${draft.type === m.type ? 'bg-[#005FB8] text-white border-[#005FB8]' : 'bg-white text-[#111827] border-gray-300 hover:bg-gray-50'}`}>
                    {m.label}
                  </button>
                ))}
              </div>
              <label className="block text-xs font-semibold text-[#374151]">
                {METHODS.find(m => m.type === draft.type)?.hint}
                <input type="text" value={draft.handle} onChange={e => setDraft({ ...draft, handle: e.target.value })}
                  placeholder={METHODS.find(m => m.type === draft.type)?.placeholder}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-gray-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#005FB8]" autoComplete="off" />
              </label>
              <label className="block text-xs font-semibold text-[#374151]">
                Name people see when they pay this account
                <input type="text" value={draft.accountName} onChange={e => setDraft({ ...draft, accountName: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#005FB8]" maxLength={80} />
              </label>
              <label className="flex items-start gap-2 text-xs text-[#374151] cursor-pointer">
                <input type="checkbox" checked={draft.confirmed} onChange={e => setDraft({ ...draft, confirmed: e.target.checked })} className="mt-0.5" />
                <span>This {labelOf(draft.type)} account is mine, and it shows the name above to people paying me.</span>
              </label>
              <div className="flex gap-2 justify-end">
                <button type="button" onClick={() => { setDraft(null); setError(null); }} className="px-3 py-2 rounded-lg text-xs font-semibold text-[#374151] hover:bg-gray-100 cursor-pointer">Cancel</button>
                <button type="button" disabled={saving || !draft.handle.trim() || !draft.accountName.trim()} onClick={addDraft}
                  className="px-4 py-2 rounded-lg bg-[#005FB8] hover:bg-[#004C93] text-white text-xs font-bold disabled:opacity-50 cursor-pointer flex items-center gap-1.5">
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Save
                </button>
              </div>
            </div>
          ) : unused.length > 0 && !loading ? (
            <button type="button" onClick={() => { setError(null); setDraft({ type: unused[0].type, handle: '', accountName: defaultName || '', confirmed: false }); }}
              className="w-full px-4 py-2.5 rounded-lg border border-dashed border-[#005FB8] text-[#005FB8] text-sm font-bold hover:bg-blue-50 cursor-pointer flex items-center justify-center gap-1.5">
              <Plus className="w-4 h-4" /> Add a way to get paid
            </button>
          ) : null}

          {error && <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5" role="alert">{error}</p>}

          <FeeBillingSection onChanged={onFeesChanged} />
        </div>
      </div>
    </div>
  );
};
