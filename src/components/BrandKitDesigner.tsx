import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, ImageUp, Loader2, Trash2 } from 'lucide-react';
import { useTranslation } from '../i18n/LanguageContext';
import { BRAND_LIMITS, DEFAULT_BRAND_COLOR, MAX_LOGO_BYTES, normalizePhone, normalizeWebsite, type BrandKit } from '../lib/brandKit';
import { sampleArt } from './BrandHoodie';

type Fields = Pick<BrandKit, 'messageTop' | 'messageMain' | 'phone' | 'location' | 'brandColor'> & { logoPanel: boolean };
const EMPTY: Fields = { messageTop: '', messageMain: '', phone: '', location: '', brandColor: DEFAULT_BRAND_COLOR, logoPanel: false };
interface LogoState { id: string; dataUrl: string; name: string; lowResolution: boolean; transparent: boolean }

const readAsDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(file);
});

async function uploadLogo(dataUrl: string) {
  const res = await fetch('/api/gear/brand-logo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ logo: dataUrl }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || '');
  return data as { logoId: string; transparent: boolean; dark: boolean; lowResolution: boolean };
}

/**
 * What a brand has entered for its hoodie, and the artwork the server draws
 * from it. The brand name and website are shared with the campaign form.
 */
export function useBrandKit(brandName: string, websiteUrl: string) {
  const { t } = useTranslation();
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [logo, setLogo] = useState<LogoState | null>(null);
  const [touched, setTouched] = useState(false);
  const [art, setArt] = useState<{ front: string; back: string | null } | null>(null);
  const [unprintable, setUnprintable] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState(false);

  const kit = useCallback((logoId?: string) => ({
    ...fields, brandName: brandName.trim(), websiteUrl: websiteUrl.trim(), ...(logoId || logo ? { logoId: logoId || logo!.id } : {}),
  }), [fields, brandName, websiteUrl, logo]);

  const ready = Boolean(brandName.trim());
  useEffect(() => {
    if (!ready) { setArt(null); setUnprintable(false); setDrawing(false); setPreviewError(false); return; }
    const abort = new AbortController();
    setDrawing(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/gear/brand-preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandKit: kit() }), signal: abort.signal });
        const data = await res.json();
        if (abort.signal.aborted) return;
        setPreviewError(!res.ok);
        if (res.ok) { setArt({ front: data.front, back: data.back }); setUnprintable(Boolean(data.unprintable)); }
      } catch {
        if (!abort.signal.aborted) setPreviewError(true);
      } finally {
        if (!abort.signal.aborted) setDrawing(false);
      }
    }, 600);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [kit, ready]);

  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => { setTouched(true); setFields(f => ({ ...f, [key]: value })); };

  const chooseLogo = async (file: File | undefined) => {
    if (!file) return;
    setLogoError(null);
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) { setLogoError(t('brandKit.logoType')); return; }
    if (file.size > MAX_LOGO_BYTES) { setLogoError(t('brandKit.logoSize')); return; }
    setUploading(true);
    try {
      const dataUrl = await readAsDataUrl(file);
      const r = await uploadLogo(dataUrl);
      setLogo({ id: r.logoId, dataUrl, name: file.name, lowResolution: r.lowResolution, transparent: r.transparent });
      // A dark logo would vanish on the black hoodie without the white panel.
      setFields(f => ({ ...f, logoPanel: r.dark }));
      setTouched(true);
    } catch (err) {
      setLogoError((err as Error).message || t('brandKit.logoFailed'));
    } finally {
      setUploading(false);
    }
  };

  /** Uploads the logo again (the server keeps unsent ones for a day) and returns the kit to send. */
  const renewLogo = async () => {
    if (!logo) return kit();
    const r = await uploadLogo(logo.dataUrl);
    setLogo({ ...logo, id: r.logoId });
    return kit(r.logoId);
  };

  const reset = () => { setFields(EMPTY); setLogo(null); setTouched(false); setLogoError(null); };

  return {
    fields, set, logo, art, drawing, uploading, logoError, previewError, unprintable, chooseLogo, renewLogo, reset, kit,
    removeLogo: () => { setLogo(null); setFields(f => ({ ...f, logoPanel: false })); },
    touch: () => setTouched(true),
    /** The brand designed something, so it goes with the inquiry. */
    attached: touched && ready,
    badWebsite: Boolean(websiteUrl.trim()) && !normalizeWebsite(websiteUrl),
    badPhone: Boolean(fields.phone.trim()) && !normalizePhone(fields.phone),
  };
}
export type BrandKitState = ReturnType<typeof useBrandKit>;

const INPUT = 'w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005FB8] focus:border-[#005FB8]';
const LABEL = 'block text-xs font-bold text-slate-700 mb-1.5';
const LEGEND = 'text-sm font-extrabold text-slate-900';

/** The form where a brand enters its logo, name, message and contact details. */
export const BrandKitDesigner: React.FC<{
  brand: BrandKitState;
  brandName: string;
  websiteUrl: string;
  onBrandName: (v: string) => void;
  onWebsite: (v: string) => void;
}> = ({ brand, brandName, websiteUrl, onBrandName, onWebsite }) => {
  const { t } = useTranslation();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const { fields, set, logo } = brand;

  return (
    <div id="brand-design" className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-5 sm:p-7 scroll-mt-24">
      <h3 className="text-lg sm:text-xl font-black text-slate-950">{t('brandKit.title')}</h3>
      <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-2xl">{t('brandKit.intro')}</p>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 mt-5">
        <div className="lg:col-span-7 space-y-6">
          <fieldset className="space-y-3">
            <legend className={LEGEND}>{t('brandKit.front')}</legend>
            <div>
              <label htmlFor="bk-name" className={LABEL}>{t('advertiser.brandNameLabel')} <span className="text-rose-500">*</span></label>
              <input id="bk-name" className={INPUT} maxLength={BRAND_LIMITS.brandName} value={brandName} placeholder={t('advertiser.brandNamePlaceholder')} onChange={e => { brand.touch(); onBrandName(e.target.value); }} />
            </div>
            <div>
              <span className={LABEL}>{t('brandKit.logo')}</span>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-label={t('brandKit.logo')} onChange={e => { void brand.chooseLogo(e.target.files?.[0]); e.target.value = ''; }} />
              <div className="flex flex-wrap items-center gap-3">
                {logo && <img src={logo.dataUrl} alt="" className={`h-14 w-14 rounded-lg border border-slate-300 object-contain p-1 ${fields.logoPanel ? 'bg-white' : 'bg-[#121316]'}`} />}
                <button type="button" disabled={brand.uploading} onClick={() => fileRef.current?.click()} className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-900 font-bold text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-60">
                  {brand.uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageUp className="w-4 h-4" />}
                  {brand.uploading ? t('brandKit.logoUploading') : logo ? t('brandKit.logoReplace') : t('brandKit.logoUpload')}
                </button>
                {logo && (
                  <button type="button" onClick={brand.removeLogo} className="px-2 py-2.5 text-sm font-semibold text-slate-600 hover:text-rose-700 inline-flex items-center gap-1.5 cursor-pointer">
                    <Trash2 className="w-4 h-4" /> {t('brandKit.logoRemove')}
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1.5">{t('brandKit.logoHint')}</p>
              {brand.logoError && <p role="alert" className="text-xs font-semibold text-rose-700 mt-1.5">{brand.logoError}</p>}
              {logo?.lowResolution && <Warn>{t('brandKit.logoLow')}</Warn>}
              {logo && !logo.transparent && <Warn>{t('brandKit.logoSolid')}</Warn>}
              {logo && (
                <label className="mt-2 flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={fields.logoPanel} onChange={e => set('logoPanel', e.target.checked)} /> {t('brandKit.logoPanel')}
                </label>
              )}
            </div>
            <div className="flex items-center gap-3">
              <input id="bk-color" type="color" value={fields.brandColor} onChange={e => set('brandColor', e.target.value.toUpperCase())} className="h-10 w-14 rounded-lg border border-slate-300 bg-white p-1 cursor-pointer" />
              <label htmlFor="bk-color" className="text-xs font-bold text-slate-700">{t('brandKit.color')}</label>
            </div>
          </fieldset>

          <fieldset className="space-y-3 border-t border-slate-200 pt-5">
            <legend className={LEGEND}>{t('brandKit.back')}</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="bk-top" className={LABEL}>{t('brandKit.messageTop')}</label>
                <input id="bk-top" className={INPUT} maxLength={BRAND_LIMITS.messageTop} value={fields.messageTop} placeholder={t('brandKit.messageTopExample')} onChange={e => set('messageTop', e.target.value)} />
              </div>
              <div>
                <label htmlFor="bk-main" className={LABEL}>{t('brandKit.messageMain')}</label>
                <input id="bk-main" className={INPUT} maxLength={BRAND_LIMITS.messageMain} value={fields.messageMain} placeholder={t('brandKit.messageMainExample')} onChange={e => set('messageMain', e.target.value)} />
              </div>
            </div>
            <p className="text-xs text-slate-600 pt-1">{t('brandKit.circles')}</p>
            <div>
              <label htmlFor="bk-web" className={LABEL}>{t('brandKit.website')}</label>
              <input id="bk-web" className={INPUT} inputMode="url" autoCapitalize="none" maxLength={BRAND_LIMITS.websiteUrl} value={websiteUrl} placeholder="yourbrand.com" aria-invalid={brand.badWebsite} onChange={e => { brand.touch(); onWebsite(e.target.value); }} />
              {brand.badWebsite && <p className="text-xs font-semibold text-rose-700 mt-1">{t('brandKit.websiteBad')}</p>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="bk-phone" className={LABEL}>{t('brandKit.phone')}</label>
                <input id="bk-phone" type="tel" className={INPUT} maxLength={BRAND_LIMITS.phone} value={fields.phone} placeholder="(555) 010-0199" aria-invalid={brand.badPhone} onChange={e => set('phone', e.target.value)} />
                {brand.badPhone && <p className="text-xs font-semibold text-rose-700 mt-1">{t('brandKit.phoneBad')}</p>}
              </div>
              <div>
                <label htmlFor="bk-place" className={LABEL}>{t('brandKit.location')}</label>
                <input id="bk-place" className={INPUT} maxLength={BRAND_LIMITS.location} value={fields.location} placeholder={t('brandKit.locationExample')} onChange={e => set('location', e.target.value)} />
              </div>
            </div>
            <p className="text-xs text-slate-500">{t('brandKit.publicNote')}</p>
          </fieldset>
        </div>

        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-24 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className={LEGEND}>{t('brandKit.print')}</span>
              <span aria-live="polite" className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                {brand.drawing ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> {t('brandKit.drawing')}</> : !brand.art ? t('brandKit.example') : null}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {(['front', 'back'] as const).map(v => (
                <figure key={v} className="rounded-xl bg-[#121316] p-3 flex flex-col">
                  <div className="flex-1 flex items-center justify-center">
                    {v === 'back' && brand.art?.back === null
                      ? <p className="text-xs text-slate-300 text-center">{t('brandKit.backEmpty')}</p>
                      : <img src={brand.art?.[v] || sampleArt(v)} alt={t(v === 'front' ? 'brandKit.front' : 'brandKit.back')} className="w-full" />}
                  </div>
                  <figcaption className="text-[11px] text-slate-300 text-center mt-2">{t(v === 'front' ? 'advertiser.frontView' : 'advertiser.backView')}</figcaption>
                </figure>
              ))}
            </div>
            {brand.previewError && <Warn>{t('brandKit.previewFailed')}</Warn>}
            {brand.unprintable && <Warn>{t('brandKit.unprintable')}</Warn>}
            <p className="text-xs text-slate-600">{t('brandKit.sleeveNote')}</p>
            <a href="#launch-form" className="w-full px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2">
              {t('brandKit.continue')} <ArrowRight className="w-4 h-4" />
            </a>
            <p className="text-xs text-slate-500 text-center">{t('brandKit.continueNote')}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

const Warn: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-1.5 flex items-start gap-1.5">
    <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> <span>{children}</span>
  </p>
);

/** In the campaign form: the design that will be sent with it, or a way to make one. */
export const BrandKitAttachment: React.FC<{ brand: BrandKitState }> = ({ brand }) => {
  const { t } = useTranslation();
  return (
    <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 flex items-center gap-3">
      {brand.attached && brand.art && (
        <div className="flex gap-1.5 shrink-0">
          <img src={brand.art.front} alt="" className="h-16 w-14 rounded bg-[#121316] object-contain p-1" />
          {brand.art.back && <img src={brand.art.back} alt="" className="h-16 w-14 rounded bg-[#121316] object-contain p-1" />}
        </div>
      )}
      <div className="text-xs text-slate-700">
        <div className="font-bold text-slate-900 flex items-center gap-1.5">
          {brand.attached && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
          {t(brand.attached ? 'brandKit.attached' : 'brandKit.notAttached')}
        </div>
        <a href="#brand-design" className="text-[#005FB8] font-semibold underline">{t(brand.attached ? 'brandKit.edit' : 'brandKit.add')}</a>
      </div>
    </div>
  );
};
