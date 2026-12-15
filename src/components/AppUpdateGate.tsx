// iOS/Android apps only. The app's screens are bundled in the installed app,
// so an old version may not work with a newer server. When the server says a
// version is too old (MIN_APP_VERSION), ask the member to update.
import { useEffect, useState } from 'react';
import { isNativeApp, nativePlatform } from '../lib/native';
import { loadPublicConfig } from '../lib/directPayMode';

/** -1 if a < b, 0 if equal, 1 if a > b ("1.10.0" > "1.9.2"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(n => parseInt(n, 10) || 0);
  const pb = b.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

export function AppUpdateGate() {
  const [storeUrl, setStoreUrl] = useState<string | null>(null);
  const [needsUpdate, setNeedsUpdate] = useState(false);

  useEffect(() => {
    if (!isNativeApp()) return;
    let cancelled = false;
    (async () => {
      const cfg = await loadPublicConfig();
      if (!cfg?.minAppVersion) return;
      const { App } = await import('@capacitor/app');
      const { version } = await App.getInfo();
      if (cancelled || compareVersions(version, cfg.minAppVersion) >= 0) return;
      setStoreUrl(nativePlatform() === 'ios' ? cfg.appStoreUrl || null : cfg.playStoreUrl || null);
      setNeedsUpdate(true);
    })().catch(() => {});
    return () => { cancelled = true; };
  }, []);

  if (!needsUpdate) return null;
  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-[#F8FAFC] p-6 text-center" role="alertdialog" aria-labelledby="app-update-title">
      <div className="max-w-sm">
        <h1 id="app-update-title" className="text-2xl font-bold text-slate-900">Update MutualPool</h1>
        <p className="mt-3 text-slate-600">This version of the app is out of date. Please update to keep using MutualPool.</p>
        {storeUrl && (
          <button
            type="button"
            // Leaving the app's own pages hands the link to the phone, which opens the store.
            onClick={() => { window.location.href = storeUrl; }}
            className="mt-6 rounded-xl bg-[#005FB8] px-6 py-3 font-semibold text-white"
          >
            Update now
          </button>
        )}
      </div>
    </div>
  );
}
