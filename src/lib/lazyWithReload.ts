// Lazy-loaded screens after a deploy.
//
// Each deploy replaces the hashed page files under /assets. A browser still
// running the previous version (an open tab, or Safari restoring one) then asks
// for a file that no longer exists and the import fails. Reloading picks up the
// new version. One reload per session is allowed, so a real outage shows the
// error screen instead of reloading forever.
import { lazy, type ComponentType } from 'react';

const RELOAD_KEY = 'mp_chunk_reload_at';
const RELOAD_WINDOW_MS = 60_000;

// Set once a reload for a new version has started. Until the page goes, any
// screen that fails to load just waits instead of showing the error screen:
// the same missing file can be reported twice (Vite's preload event, then the
// import itself), and when Vite's event is handled the import resolves to
// nothing, so the screen code reads from undefined.
let reloadPending = false;
export const isReloadPending = () => reloadPending;
/** Tests only: forget that a reload started. */
export const resetReloadStateForTests = () => { reloadPending = false; };

export function isChunkLoadError(err: unknown): boolean {
  const message = String((err as any)?.message || err || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError|Loading chunk \S+ failed/i.test(message);
}

// Reloads the page once. Returns false when a reload already happened within
// the last minute (the new version did not fix it).
export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < RELOAD_WINDOW_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // Without storage, still reload once: the flag below stops a loop in this page.
    if ((window as any).__mpChunkReloaded) return false;
    (window as any).__mpChunkReloaded = true;
  }
  reloadPending = true;
  window.location.reload();
  return true;
}

/** Load a screen; if its file is gone because of a deploy, reload and wait (never resolves). */
export async function loadOrWaitForReload<M>(load: () => Promise<M>): Promise<M> {
  try {
    return await load();
  } catch (err) {
    // Keep the spinner up while the page reloads.
    if (reloadPending || (isChunkLoadError(err) && reloadForNewVersion())) {
      return new Promise<M>(() => {});
    }
    throw err;
  }
}

export function lazyWithReload<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() => loadOrWaitForReload(load));
}

// Vite reports failed preloads of a screen's dependencies with this event.
export function installChunkReloadHandler(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadForNewVersion()) event.preventDefault();
  });
}
