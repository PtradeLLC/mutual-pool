import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { AppUpdateGate } from './components/AppUpdateGate.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { CountryProvider } from './context/CountryContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { LanguageProvider } from './i18n';
import { installFetchInterceptor } from './lib/apiClient.ts';
import { installTelemetry } from './lib/telemetry.ts';
import { installChunkReloadHandler } from './lib/lazyWithReload.ts';
import { initNativeApp, claimAppIntro, hideLaunchScreen } from './lib/native.ts';
import { AppIntro } from './components/AppIntro.tsx';
import './index.css';

// Initialize global authenticated API interceptor
installFetchInterceptor();
// App health: errors, screens and journey steps (src/lib/telemetry.ts)
installTelemetry();
// After a deploy, a page still running the old version reloads once instead of crashing.
installChunkReloadHandler();
// iOS and Android apps only: links that open the app, status bar, back button,
// and the animated logo once per launch.
const showAppIntro = claimAppIntro();
void initNativeApp({ introWillShow: showAppIntro });

if (typeof window !== 'undefined') {
  // Suppress unhandled errors from crypto/wallet browser extensions
  window.addEventListener('error', (event) => {
    const msg = event.message || (event.error && (event.error.message || String(event.error))) || '';
    const filename = event.filename || '';
    const stack = (event.error && event.error.stack) || '';
    const fullText = (msg + ' ' + filename + ' ' + stack).toLowerCase();

    if (
      fullText.includes('metamask') ||
      fullText.includes('ethereum') ||
      fullText.includes('extension') ||
      fullText.includes('inpage.js') ||
      fullText.includes('contentscript') ||
      fullText.includes('resetting the streams') ||
      fullText.includes('error restoring session') ||
      fullText.includes('failed to connect to metamask') ||
      fullText.includes('chrome-extension') ||
      fullText.includes('moz-extension')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  // Suppress unhandled rejections from crypto/wallet browser extensions
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason?.message || (typeof event.reason === 'string' ? event.reason : '') || String(event.reason || '');
    const stack = event.reason?.stack || '';
    const fullText = (reason + ' ' + stack).toLowerCase();

    if (
      fullText.includes('metamask') ||
      fullText.includes('ethereum') ||
      fullText.includes('extension') ||
      fullText.includes('inpage.js') ||
      fullText.includes('contentscript') ||
      fullText.includes('resetting the streams') ||
      fullText.includes('error restoring session') ||
      fullText.includes('failed to connect to metamask') ||
      fullText.includes('chrome-extension') ||
      fullText.includes('moz-extension')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  // Filter out repetitive third-party browser extension contentscript logs
  const origLog = console.log;
  const origError = console.error;
  const origWarn = console.warn;

  const isExtensionNoise = (args: any[]) => {
    try {
      const str = args.map(a => {
        if (typeof a === 'object' && a !== null) {
          if (a instanceof Error) return a.message + ' ' + (a.stack || '');
          try {
            return JSON.stringify(a);
          } catch {
            return String(a);
          }
        }
        return String(a);
      }).join(' ').toLowerCase();

      return (
        str.includes('resetting the streams') ||
        str.includes('metamask') ||
        str.includes('contentscript') ||
        str.includes('ethereum') ||
        str.includes('inpage.js') ||
        str.includes('error restoring session') ||
        str.includes('failed to connect to metamask') ||
        str.includes('maxlistenersexceededwarning') ||
        str.includes('could not establish connection') ||
        str.includes('chrome-extension://') ||
        str.includes('moz-extension://')
      ) && !str.includes('firestore');
    } catch {
      return false;
    }
  };

  // Production builds never emit console.log (it carried toast text and user
  // data). Errors and warnings are kept, minus extension noise.
  console.log = (...args: any[]) => {
    if (import.meta.env.PROD) return;
    if (isExtensionNoise(args)) return;
    origLog.apply(console, args);
  };

  console.error = (...args: any[]) => {
    if (isExtensionNoise(args)) return;
    origError.apply(console, args);
  };

  console.warn = (...args: any[]) => {
    if (isExtensionNoise(args)) return;
    origWarn.apply(console, args);
  };
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <CountryProvider>
        <LanguageProvider>
          <ToastProvider>
            <App />
            <AppUpdateGate />
            {showAppIntro && <AppIntro onShown={hideLaunchScreen} />}
          </ToastProvider>
        </LanguageProvider>
      </CountryProvider>
    </ErrorBoundary>
  </StrictMode>,
);

