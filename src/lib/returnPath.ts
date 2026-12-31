// Where to bring someone back after a Stripe-hosted page (identity, card or
// payout setup), which always returns to the home page. Used by the creator
// link (/c/<handle>), a partner's private link and the creator dashboard, so nobody loses their place.
const KEY = 'mutualpool_return_path';
const MAX_AGE_MS = 2 * 60 * 60 * 1000;
const ALLOWED = /^\/(creator|c\/[a-z0-9_]{3,30}|p\/[a-z0-9_]{3,30}(\?code=[A-Z0-9]{1,20})?)$/;

export function rememberReturnPath(path: string): void {
  if (!ALLOWED.test(path)) return;
  try { localStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() })); } catch { /* storage unavailable */ }
}

/** The remembered path, once; null if there is none or it is old. */
export function takeReturnPath(now: number = Date.now()): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    const saved = raw ? JSON.parse(raw) : null;
    return saved && ALLOWED.test(saved.path) && now - Number(saved.at) < MAX_AGE_MS ? saved.path : null;
  } catch {
    return null;
  }
}
