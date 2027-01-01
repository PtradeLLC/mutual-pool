import React, { useEffect, useState } from 'react';
import type { BrandKit } from '../lib/brandKit';
import { sampleArt } from './BrandHoodie';
import { Megaphone, RefreshCw, CheckCircle2, XCircle, Link2 } from 'lucide-react';

interface Inquiry {
  id: string;
  brandName: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  websiteUrl?: string;
  targetMarkets?: string[];
  campaignObjective?: string;
  estimatedBudget?: string;
  fleetSizeTarget?: number;
  campaignDurationWeeks?: number;
  apparelTypes?: string[];
  customNotes?: string;
  brandKit?: BrandKit;
  gearDesignId?: string;
  submittedAt: string;
  status: 'NEW' | 'APPROVED' | 'DECLINED' | string;
  reviewedAt?: string;
  reviewNote?: string;
  linkedAccount: { id: string; name: string } | null;
}

/** The brand's hoodie as it will print, with the details it entered and its logo file. */
const InquiryArtwork: React.FC<{ id: string; kit: BrandKit; designId?: string }> = ({ id, kit, designId }) => {
  const [art, setArt] = useState<{ front: string; back: string | null; logo: string | null } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    fetch(`/api/admin/advertiser-inquiries/${id}/artwork`)
      .then(async r => { if (!r.ok) throw new Error(); const d = await r.json(); if (on) setArt(d); })
      .catch(() => { if (on) setFailed(true); });
    return () => { on = false; };
  }, [id]);
  const message = [kit.messageTop, kit.messageMain].filter(Boolean).join(' / ');
  return (
    <div className="rounded-lg border border-[#DDE1E6] p-2.5 space-y-2">
      <div className="font-bold text-slate-900">Hoodie design</div>
      {failed ? <p className="text-red-700">The artwork could not be drawn.</p> : (
        <div className="grid grid-cols-3 gap-2 max-w-lg">
          {([['Front', art?.front], ['Back', art?.back], ['Sleeve', sampleArt('sleeve')]] as const).map(([name, src]) => (
            <figure key={name} className="rounded-lg bg-[#121316] p-2 flex flex-col">
              <div className="flex-1 flex items-center justify-center min-h-32">{src ? <img src={src} alt={`${name} artwork`} className="max-h-52 max-w-full object-contain" /> : art ? <span className="text-slate-400">Nothing to print</span> : <RefreshCw className="w-4 h-4 animate-spin text-slate-500" />}</div>
              <figcaption className="text-[10px] text-slate-300 text-center pt-1">{name}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <div className="text-slate-700">
        {[message && `Message: ${message}`, kit.websiteUrl && `QR code: ${kit.websiteUrl}`, kit.phone && `Phone: ${kit.phone}`, kit.location && `Location: ${kit.location}`].filter(Boolean).join(' · ')}
      </div>
      <div className="text-slate-600">
        {art?.logo ? <a href={art.logo} download={`${kit.brandName.replace(/[^a-z0-9]+/gi, '-')}-logo.webp`} className="text-[#005FB8] underline">Download logo</a> : art ? 'No logo uploaded.' : null}
        {designId ? ' · Added to Gear approvals, where you can send it to print.' : ' · Approving puts this hoodie in Gear approvals.'}
      </div>
    </div>
  );
};

const STATUS_STYLE: Record<string, string> = {
  NEW: 'bg-amber-50 text-amber-800 border-amber-200',
  APPROVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  DECLINED: 'bg-red-50 text-red-800 border-red-200',
};

/**
 * Admin Ops: campaign inquiries from the advertiser page. Approving one lets
 * that advertiser submit gear designs for printing (src/server/advertiserApproval.ts).
 */
export const AdvertiserInquiriesPanel: React.FC = () => {
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [showReviewed, setShowReviewed] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/campaigns/advertiser-inquiries');
      const data = await res.json().catch(() => ({}));
      if (res.ok) setInquiries(data.inquiries || []);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const review = async (inq: Inquiry, decision: 'APPROVE' | 'DECLINE') => {
    if (decision === 'DECLINE' && !window.confirm(`Decline ${inq.brandName}? They will be emailed${notes[inq.id] ? ' with your note' : ''}.`)) return;
    setBusy(inq.id);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/advertiser-inquiries/${inq.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, note: notes[inq.id] || '' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage({ ok: false, text: data.message || 'Could not save.' }); return; }
      setInquiries(list => list.map(i => (i.id === inq.id ? data.inquiry : i)));
      setMessage({ ok: true, text: `${inq.brandName} ${decision === 'APPROVE' ? 'approved' : 'declined'}; ${inq.contactEmail} was emailed.` });
    } finally {
      setBusy(null);
    }
  };

  const open = inquiries.filter(i => i.status === 'NEW');
  const shown = showReviewed ? inquiries : open;

  return (
    <div className="bg-white border border-[#DDE1E6] rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="font-extrabold text-sm flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-[#005FB8]" /> Advertiser inquiries
          {open.length > 0 && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">{open.length} to review</span>}
        </h3>
        <div className="flex items-center gap-2">
          <label className="text-[11px] text-slate-600 flex items-center gap-1">
            <input type="checkbox" checked={showReviewed} onChange={e => setShowReviewed(e.target.checked)} /> Show reviewed
          </label>
          <button type="button" onClick={load} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 text-[11px] font-semibold">
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>
      <p className="text-[11px] text-slate-600">
        Brands send these from "Launch Your Partner Campaign". Only approved advertisers can submit gear designs. Approval applies to the account that sent the inquiry, or to whoever signs in with the inquiry's email once it is verified.
      </p>
      {message && (
        <p className={`text-[11px] rounded-lg px-3 py-2 border ${message.ok ? 'text-emerald-800 bg-emerald-50 border-emerald-200' : 'text-red-800 bg-red-50 border-red-200'}`}>{message.text}</p>
      )}

      {shown.length === 0 ? (
        <p className="text-[11px] text-slate-500">{showReviewed ? 'No inquiries yet.' : 'Nothing to review.'}</p>
      ) : (
        <div className="space-y-3">
          {shown.map(inq => (
            <div key={inq.id} className="border border-[#DDE1E6] rounded-xl p-3 space-y-2 text-[11px]">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <div className="text-xs font-bold text-slate-900">{inq.brandName}</div>
                  <div className="text-slate-600">
                    {inq.contactName} · {inq.contactEmail}{inq.contactPhone ? ` · ${inq.contactPhone}` : ''}
                    {inq.websiteUrl ? <> · <a href={/^https?:\/\//i.test(inq.websiteUrl) ? inq.websiteUrl : `https://${inq.websiteUrl}`} target="_blank" rel="noopener noreferrer nofollow" className="text-[#005FB8] underline">{inq.websiteUrl}</a></> : null}
                  </div>
                  <div className="text-slate-500">Sent {new Date(inq.submittedAt).toLocaleString()}</div>
                </div>
                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${STATUS_STYLE[inq.status] || 'bg-slate-50 text-slate-700 border-slate-200'}`}>{inq.status === 'NEW' ? 'To review' : inq.status.toLowerCase()}</span>
              </div>
              <div className="text-slate-700">
                {[inq.campaignObjective, inq.estimatedBudget, inq.fleetSizeTarget ? `${inq.fleetSizeTarget} couriers` : '', inq.campaignDurationWeeks ? `${inq.campaignDurationWeeks} weeks` : '', inq.targetMarkets?.length ? `Markets: ${inq.targetMarkets.join(', ')}` : '', inq.apparelTypes?.length ? `Gear: ${inq.apparelTypes.join(', ')}` : ''].filter(Boolean).join(' · ')}
              </div>
              {inq.customNotes && <div className="text-slate-600 bg-slate-50 rounded px-2 py-1 whitespace-pre-wrap">{inq.customNotes}</div>}
              {inq.brandKit && <InquiryArtwork id={inq.id} kit={inq.brandKit} designId={inq.gearDesignId} />}
              <div className="flex items-center gap-1 text-slate-600">
                <Link2 className="w-3 h-3" />
                {inq.linkedAccount ? <>Linked to account <strong>{inq.linkedAccount.name}</strong></> : 'No account yet: approval applies when they sign in with this email.'}
              </div>
              {inq.reviewedAt && (
                <div className="text-slate-500">Reviewed {new Date(inq.reviewedAt).toLocaleString()}{inq.reviewNote ? `: ${inq.reviewNote}` : ''}</div>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  value={notes[inq.id] || ''}
                  onChange={e => setNotes(n => ({ ...n, [inq.id]: e.target.value.slice(0, 500) }))}
                  placeholder="Note for the email (optional)"
                  className="flex-1 min-w-[180px] px-2 py-1 border border-[#DDE1E6] rounded-lg text-[11px]"
                />
                {inq.status !== 'APPROVED' && (
                  <button type="button" disabled={busy === inq.id} onClick={() => review(inq, 'APPROVE')} className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Approve
                  </button>
                )}
                {inq.status !== 'DECLINED' && (
                  <button type="button" disabled={busy === inq.id} onClick={() => review(inq, 'DECLINE')} className="px-2.5 py-1 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50 text-[11px] font-bold inline-flex items-center gap-1">
                    <XCircle className="w-3 h-3" /> {inq.status === 'APPROVED' ? 'Revoke' : 'Decline'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
