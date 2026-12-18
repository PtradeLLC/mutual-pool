// The iOS and Android apps (Capacitor) run the same React app from files
// bundled inside the app, so "/api/..." has no server behind it there: every
// API call, the chat socket and links into the site go to API_ORIGIN instead.
// On the website none of this changes anything (isNativeApp() is false).
import { Capacitor } from '@capacitor/core';

export const API_ORIGIN = ((import.meta.env?.VITE_API_ORIGIN as string | undefined) || 'https://themutualpool.com').replace(/\/+$/, '');

/** Hosts whose links open inside the app (universal links / app links). */
const SITE_HOSTS = new Set(['themutualpool.com', 'www.themutualpool.com', new URL(API_ORIGIN).host]);

/** The custom scheme the app-return page bounces back to (see server.ts /app-return). */
export const APP_URL_SCHEME = 'mutualpool';

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function nativePlatform(): 'ios' | 'android' | 'web' {
  const p = Capacitor.getPlatform();
  return p === 'ios' || p === 'android' ? p : 'web';
}

/** A server path ("/api/...", "/ws") as a full URL the app can reach. */
export function serverUrl(path: string): string {
  if (!isNativeApp() || !path.startsWith('/')) return path;
  return `${API_ORIGIN}${path}`;
}

/**
 * Leave the app's screens for a page somewhere else (Stripe, Astra, a scanned
 * link). In the app this opens the in-app browser so the member can close it
 * and land back where they were; on the website it's a normal navigation.
 */
export async function openExternal(url: string): Promise<void> {
  if (!isNativeApp()) {
    window.location.assign(url);
    return;
  }
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url, presentationStyle: 'fullscreen' });
}

/**
 * Where a link to the site should go inside the app ("/c/name?x=1"), or null
 * for links to anywhere else.
 */
export function inAppPathFor(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol === `${APP_URL_SCHEME}:`) {
      // mutualpool://return?fees=success → /?fees=success
      return `/${u.search}`;
    }
    if ((u.protocol === 'https:' || u.protocol === 'http:') && SITE_HOSTS.has(u.host)) {
      const path = u.pathname.replace(/^\/app-return\/?/, '/');
      return `${path || '/'}${u.search}${u.hash}`;
    }
  } catch {
    // not a URL
  }
  return null;
}

/**
 * Images and videos the server hosts (hero slides, gear art) have site-relative
 * addresses ("/api/hero/assets/..."). In the app those must load from the
 * server, so rewrite them as they appear.
 */
function loadServerMediaFromServer(): void {
  const ATTRS = ['src', 'poster'];
  const fix = (el: Element) => {
    for (const attr of ATTRS) {
      const v = el.getAttribute(attr);
      if (v && v.startsWith('/api/')) el.setAttribute(attr, `${API_ORIGIN}${v}`);
    }
  };
  const scan = (root: Element) => {
    if (root.matches('img,video,source')) fix(root);
    root.querySelectorAll('img[src^="/api/"],video[src^="/api/"],video[poster^="/api/"],source[src^="/api/"]').forEach(fix);
  };
  scan(document.body);
  new MutationObserver(records => {
    for (const r of records) {
      if (r.type === 'attributes' && r.target instanceof Element) fix(r.target);
      r.addedNodes.forEach(n => { if (n instanceof Element) scan(n); });
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ATTRS });
}

/**
 * Whether to play the animated logo (src/components/AppIntro.tsx): once per
 * app launch. A link that opens the app reloads the page, and that doesn't
 * replay it (sessionStorage lasts until the app is closed).
 */
export function claimAppIntro(): boolean {
  if (!isNativeApp()) return false;
  try {
    if (sessionStorage.getItem('mp_app_intro_shown')) return false;
    sessionStorage.setItem('mp_app_intro_shown', '1');
  } catch { /* storage unavailable: play it */ }
  return true;
}

/** Hide the phone's still launch image (the animated logo calls this on its first frame). */
export function hideLaunchScreen(): void {
  if (!isNativeApp()) return;
  void import('@capacitor/splash-screen').then(({ SplashScreen }) => SplashScreen.hide({ fadeOutDuration: 0 })).catch(() => {});
}

/** Pages for businesses (partners, advertisers, creators) live on the website, not in the app. */
export function openOnWebsite(path: string): void {
  void openExternal(`${API_ORIGIN}${path}`);
}

let started = false;

/**
 * App-only setup: status bar, splash screen, Android back button, and links
 * that open the app (invite links, sleeve QR codes, returns from Stripe).
 */
export async function initNativeApp(opts: { introWillShow?: boolean } = {}): Promise<void> {
  if (!isNativeApp() || started) return;
  started = true;
  document.documentElement.classList.add('native-app', `native-${nativePlatform()}`);
  loadServerMediaFromServer();

  const [{ App }, { Browser }, { SplashScreen }, { StatusBar, Style }] = await Promise.all([
    import('@capacitor/app'),
    import('@capacitor/browser'),
    import('@capacitor/splash-screen'),
    import('@capacitor/status-bar'),
  ]);

  StatusBar.setStyle({ style: Style.Light }).catch(() => {});

  // A link opened the app: show that screen. The app reads its route from the
  // URL when it starts, as the website does, so load it fresh.
  App.addListener('appUrlOpen', ({ url }) => {
    const path = inAppPathFor(url);
    if (!path) return;
    Browser.close().catch(() => {});
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (path !== current) window.location.replace(path);
  });

  // The member closed the in-app browser (e.g. after Stripe): their status may
  // have changed, so tell the app to refresh.
  Browser.addListener('browserFinished', () => {
    window.dispatchEvent(new CustomEvent('mutualpool_refresh_user'));
  });

  App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else App.minimizeApp().catch(() => {});
  });

  // The animated logo hides the launch image itself, on its first frame.
  if (!opts.introWillShow) SplashScreen.hide().catch(() => {});
}
