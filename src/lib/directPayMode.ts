// Whether the app runs in Direct Pay mode (members pay each other; see
// src/server/directPay.ts). The server decides (DIRECT_PAY_ENABLED), so the
// browser asks GET /api/public/config once, before sign-in, and remembers the
// last answer to avoid a flash of the old copy on the next visit.
import { useEffect, useState } from 'react';

export interface PublicConfig {
  directPay: boolean;
  directPayFees: boolean;
}

const STORAGE_KEY = 'mp_public_config';
let config: PublicConfig | null = null;
let pending: Promise<PublicConfig | null> | null = null;
const listeners = new Set<() => void>();

function remembered(): PublicConfig | null {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    return raw ? (JSON.parse(raw) as PublicConfig) : null;
  } catch {
    return null;
  }
}

export function loadPublicConfig(): Promise<PublicConfig | null> {
  if (typeof fetch === 'undefined') return Promise.resolve(null);
  if (!pending) {
    pending = fetch('/api/public/config', { headers: { Accept: 'application/json' } })
      .then(r => (r.ok ? r.json() : null))
      .then((c: Partial<PublicConfig> | null) => {
        if (!c) return config;
        config = { directPay: Boolean(c.directPay), directPayFees: c.directPayFees !== false };
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(config)); } catch { /* ignore */ }
        listeners.forEach(l => l());
        return config;
      })
      .catch(() => config);
  }
  return pending;
}

/** The current answer without waiting (last known, or false). */
export function directPayModeNow(): boolean {
  return Boolean((config || remembered())?.directPay);
}

/** True when members pay each other directly (Direct Pay). */
export function useDirectPayMode(): boolean {
  const [on, setOn] = useState<boolean>(directPayModeNow);
  useEffect(() => {
    const l = () => setOn(Boolean(config?.directPay));
    listeners.add(l);
    void loadPublicConfig();
    if (config) l();
    return () => { listeners.delete(l); };
  }, []);
  return on;
}
