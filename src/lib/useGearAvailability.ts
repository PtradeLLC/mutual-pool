import { useEffect, useState } from 'react';
import type { GearProductType } from '../types';
import { CHECKED_FOURTHWALL_GEAR, type GearAvailability } from './gearOffer';

/**
 * The apparel and colors advertisers can choose, and the price per unit. Starts
 * with the checked list (src/lib/gearOffer.ts), then uses the server's answer.
 */
export function useGearAvailability(enabled = true) {
  const [availability, setAvailability] = useState<GearAvailability>(CHECKED_FOURTHWALL_GEAR);
  const [prices, setPrices] = useState<Partial<Record<GearProductType, number>>>({});
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetch('/api/fourthwall/catalog')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!alive) return;
        if (data?.availability) setAvailability(data.availability);
        if (data?.prices) setPrices(data.prices);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [enabled]);
  return { availability, prices };
}
