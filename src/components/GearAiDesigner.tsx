import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, Loader2, Check, Wand2, X, AlertTriangle, Image as ImageIcon } from 'lucide-react';
import type { GearColor, GearDesignZoneConfig, GearProductType } from '../types';
import { GARMENT_HEX, type ZoneArtSpec } from '../lib/gearArtSpec';
import { useToast } from '../context/ToastContext';
import { FOURTHWALL_GEAR_CATALOG } from '../services/fourthwall';

// Print areas big enough for an AI illustration (shorter side, px; matches
// MIN_ILLUSTRATION_SIDE in src/server/gearIllustration.ts).
const MIN_ILLUSTRATION_SIDE = 1200;
const zonePixels = (dimensions: string) => {
  const m = /\((\d+)\s*x\s*(\d+)\s*px\)/i.exec(dimensions || '');
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
};
interface IllustrationOption { id: string; preview: string; note: string | null }

// Gear Studio: the AI art director (src/server/gearArtDirector.ts). It designs
// the advertiser's exact words in three styles; the advertiser picks one, and
// can accept or ignore suggested wording. The print files are drawn from the
// chosen design, so what's previewed here is what gets printed.

interface Variant {
  id: string;
  name: string;
  rationale: string;
  specs: Record<string, ZoneArtSpec>;
  previews: Record<string, string>;
  metrics: Record<string, { warnings: string[] }>;
  score: number | null;
  critique?: string;
}
interface Suggestion { zone: string; headline?: string; sub?: string; why: string }

interface Props {
  gearType: GearProductType;
  baseColor: GearColor;
  brandName: string;
  campaignTitle?: string;
  zones: Record<string, GearDesignZoneConfig>;
  onApply: (specs: Record<string, ZoneArtSpec>, name: string) => void;
  onApplyWording: (zone: string, headline?: string, sub?: string) => void;
  onClear: () => void;
  /** Transparent artwork per zone, for the garment mockup. */
  onPreviews: (previews: Record<string, string>) => void;
  /** Sets (or clears) the AI illustration printed in a zone. */
  onSetIllustration: (zone: string, illustrationId: string | null) => void;
}

export const GearAiDesigner: React.FC<Props> = ({ gearType, baseColor, brandName, campaignTitle, zones, onApply, onApplyWording, onClear, onPreviews, onSetIllustration }) => {
  const toast = useToast();
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [info, setInfo] = useState<string[]>([]);
  const [appliedName, setAppliedName] = useState<string | null>(null);
  const [live, setLive] = useState<Record<string, { image: string; warnings: string[] }>>({});
  const timer = useRef<number | null>(null);

  const activeZones = Object.values(zones).filter(z => z && z.active && String(z.sponsorMessage || '').trim());
  // Zones drawn by the server (AI design and/or illustration): previewed live.
  const designed = activeZones.filter(z => z.artDirection || z.illustrationId);

  // AI illustrations: only on print areas big enough for a picture and words.
  const catalogItem = FOURTHWALL_GEAR_CATALOG.find(c => c.type === gearType);
  const illustratable = activeZones.filter(z => {
    const px = zonePixels(catalogItem?.supportedZones.find(s => s.zone === z.zone)?.dimensions || '');
    return px && Math.min(px.width, px.height) >= MIN_ILLUSTRATION_SIDE;
  });
  const [illusZone, setIllusZone] = useState<string>('');
  const [idea, setIdea] = useState('');
  const [illusLoading, setIllusLoading] = useState(false);
  const [illusOptions, setIllusOptions] = useState<IllustrationOption[]>([]);
  const [remaining, setRemaining] = useState<number | null>(null);
  const targetZone = illustratable.find(z => z.zone === illusZone) || illustratable[0];

  const illustrate = async () => {
    if (!targetZone) return;
    setIllusLoading(true);
    setIllusOptions([]);
    try {
      const res = await fetch('/api/ai/gear-illustrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gearType, baseColor, zone: targetZone, idea }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || 'The illustrator could not finish. Please try again.');
      setIllusOptions(body.options || []);
      if (typeof body.remainingToday === 'number') setRemaining(body.remainingToday);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The illustrator could not finish.');
    } finally {
      setIllusLoading(false);
    }
  };
  const garmentHex = GARMENT_HEX[baseColor];

  const generate = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/ai/gear-design', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gearType, baseColor, sponsorBrand: brandName, campaignTitle, notes, zones }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || 'The designer could not finish. Please try again.');
      setVariants(body.variants || []);
      setSuggestions(body.suggestions || []);
      setInfo(body.notes || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The designer could not finish.');
    } finally {
      setLoading(false);
    }
  };

  // Live print previews of the chosen design, redrawn as the wording changes.
  const key = JSON.stringify({ baseColor, gearType, zones: designed.map(z => [z.zone, z.sponsorMessage, z.subMessage, z.artDirection, z.illustrationId, z.qrCodeEnabled, z.qrCodeUrl, z.qrCodePosition]) });
  useEffect(() => {
    if (!designed.length) { setLive({}); onPreviews({}); return; }
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const next: Record<string, { image: string; warnings: string[] }> = {};
      await Promise.all(designed.map(async z => {
        const res = await fetch('/api/gear/artwork-preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ gearType, baseColor, zone: z, transparent: true }),
        }).catch(() => null);
        const body = res?.ok ? await res.json().catch(() => null) : null;
        if (body?.image) next[z.zone] = { image: body.image, warnings: body.metrics?.warnings || [] };
      }));
      setLive(next);
      onPreviews(Object.fromEntries(Object.entries(next).map(([k, v]) => [k, v.image])));
    }, 500);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const apply = (v: Variant) => {
    onApply(v.specs, v.name);
    setAppliedName(v.name);
    toast.success(`"${v.name}" applied. This is what will be printed.`);
  };

  const zoneLabel = (zone: string) => zones[zone]?.label || zone;

  return (
    <div className="p-4 rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5"><Sparkles className="w-4 h-4 text-violet-600" /> AI designer</span>
        {designed.length > 0 && (
          <button type="button" onClick={() => { onClear(); setAppliedName(null); }} className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 flex items-center gap-1 cursor-pointer">
            <X className="w-3 h-3" /> Remove AI design
          </button>
        )}
      </div>
      <p className="text-[11px] text-slate-600 leading-relaxed">
        Turns your words into finished artwork in three styles, checked for readability from the street. Your wording is never changed unless you accept a suggestion.
      </p>
      <textarea
        value={notes}
        onChange={e => setNotes(e.target.value.slice(0, 600))}
        rows={2}
        placeholder="Optional: your brand colors, mood and audience (e.g. 'friendly local pizza place, red and cream, retro feel')"
        className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-violet-400"
      />
      <button type="button" onClick={generate} disabled={loading || !activeZones.length}
        className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
        {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Designing… (about 20 seconds)</> : <><Wand2 className="w-4 h-4" /> {variants.length ? 'Design again' : 'Design with AI'}</>}
      </button>

      {info.map(n => <p key={n} className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2">{n}</p>)}

      {variants.length > 0 && (
        <div className="space-y-2.5">
          {variants.map(v => (
            <div key={v.id} className={`rounded-lg border bg-white p-2.5 space-y-2 ${appliedName === v.name ? 'border-violet-500 ring-2 ring-violet-200' : 'border-slate-200'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">{v.name}</span>
                {v.score !== null && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-800" title="Readability and impact score from the AI review">{v.score.toFixed(1)} / 10</span>}
              </div>
              <div className="flex gap-1.5 overflow-x-auto">
                {Object.entries(v.previews).map(([zone, src]) => (
                  <img key={zone} src={src} alt={`${v.name}: ${zoneLabel(zone)}`} title={zoneLabel(zone)} className="h-28 w-auto rounded border border-slate-200 shrink-0" />
                ))}
              </div>
              <p className="text-[11px] text-slate-600">{v.rationale}</p>
              {v.critique && <p className="text-[10.5px] text-slate-500 italic">Review: {v.critique}</p>}
              {Object.values(v.metrics).some(m => m.warnings.length) && (
                <p className="text-[10.5px] text-amber-700 flex gap-1"><AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" /> {Object.values(v.metrics).flatMap(m => m.warnings)[0]}</p>
              )}
              <button type="button" onClick={() => apply(v)}
                className={`w-full py-1.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${appliedName === v.name ? 'bg-violet-100 text-violet-800' : 'bg-slate-900 hover:bg-slate-800 text-white'}`}>
                {appliedName === v.name ? <><Check className="w-3.5 h-3.5" /> Using this design</> : 'Use this design'}
              </button>
            </div>
          ))}
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[11px] font-bold text-slate-700 block">Suggested wording (optional)</span>
          {suggestions.map(s => (
            <div key={s.zone} className="p-2 rounded-md border border-slate-200 bg-white text-[11px] space-y-1">
              <div className="text-slate-500">{zoneLabel(s.zone)}</div>
              {s.headline && <div className="font-bold text-slate-900">{s.headline}</div>}
              {s.sub && <div className="text-slate-700">{s.sub}</div>}
              <div className="text-slate-500 italic">{s.why}</div>
              <button type="button" onClick={() => { onApplyWording(s.zone, s.headline, s.sub); setSuggestions(list => list.filter(x => x !== s)); toast.success('Wording updated.'); }}
                className="px-2 py-1 rounded bg-violet-600 hover:bg-violet-700 text-white font-bold cursor-pointer">Use this wording</button>
            </div>
          ))}
        </div>
      )}

      {/* AI illustration */}
      <div className="pt-3 border-t border-violet-200 space-y-2">
        <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5"><ImageIcon className="w-4 h-4 text-violet-600" /> AI illustration</span>
        {illustratable.length === 0 ? (
          <p className="text-[11px] text-slate-600">Add a headline to a large print area (such as the back) to add an illustration.</p>
        ) : (
          <>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Describe a picture and get two illustrations made for this garment color, printed with your exact words. Pictures never include text or logos.
            </p>
            {illustratable.length > 1 && (
              <select value={targetZone?.zone || ''} onChange={e => { setIllusZone(e.target.value); setIllusOptions([]); }}
                className="w-full text-xs px-2 py-1.5 rounded-lg border border-slate-300 bg-white">
                {illustratable.map(z => <option key={z.zone} value={z.zone}>{z.label}</option>)}
              </select>
            )}
            <textarea
              value={idea}
              onChange={e => setIdea(e.target.value.slice(0, 400))}
              rows={2}
              placeholder="e.g. 'a steaming coffee cup in front of a city skyline at sunrise'"
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-violet-400"
            />
            <button type="button" onClick={illustrate} disabled={illusLoading || idea.trim().length < 3 || !targetZone}
              className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
              {illusLoading ? <><Loader2 className="w-4 h-4 animate-spin" /> Illustrating… (about 40 seconds)</> : <><Wand2 className="w-4 h-4" /> {illusOptions.length ? 'Illustrate again' : 'Create illustrations'}</>}
            </button>
            {remaining !== null && <p className="text-[10.5px] text-slate-500">{remaining} illustrations left today.</p>}
            {targetZone?.illustrationId && (
              <button type="button" onClick={() => onSetIllustration(targetZone.zone, null)} className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 flex items-center gap-1 cursor-pointer">
                <X className="w-3 h-3" /> Remove the illustration from {targetZone.label}
              </button>
            )}
            {illusOptions.length > 0 && targetZone && (
              <div className="grid grid-cols-2 gap-2">
                {illusOptions.map((o, i) => {
                  const chosen = targetZone.illustrationId === o.id;
                  return (
                    <div key={o.id} className={`rounded-lg border bg-white p-1.5 space-y-1.5 ${chosen ? 'border-violet-500 ring-2 ring-violet-200' : 'border-slate-200'}`}>
                      <img src={o.preview} alt={`Illustration option ${i + 1}`} className="w-full h-auto rounded" />
                      {o.note && <p className="text-[10px] text-amber-700 flex gap-1"><AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" /> {o.note}</p>}
                      <button type="button" onClick={() => { onSetIllustration(targetZone.zone, o.id); toast.success('Illustration added. This is what will be printed.'); }}
                        className={`w-full py-1 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${chosen ? 'bg-violet-100 text-violet-800' : 'bg-slate-900 hover:bg-slate-800 text-white'}`}>
                        {chosen ? <><Check className="w-3.5 h-3.5" /> Using this</> : 'Use this illustration'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {designed.length > 0 && Object.keys(live).length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[11px] font-bold text-slate-700 block">Print preview{appliedName ? `: ${appliedName}` : ''}</span>
          <div className="flex gap-1.5 overflow-x-auto">
            {designed.map(z => live[z.zone] && (
              <div key={z.zone} className="shrink-0 rounded border border-slate-200 p-1" style={{ background: garmentHex }} title={z.label}>
                <img src={live[z.zone].image} alt={z.label} className="h-28 w-auto" />
              </div>
            ))}
          </div>
          {designed.flatMap(z => (live[z.zone]?.warnings || []).map(w => `${z.label}: ${w}`)).slice(0, 2).map(w => (
            <p key={w} className="text-[10.5px] text-amber-700 flex gap-1"><AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" /> {w}</p>
          ))}
        </div>
      )}
    </div>
  );
};
