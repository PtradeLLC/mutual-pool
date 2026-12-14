import React, { useEffect, useState } from 'react';
import type { GearPrintZone, GearProductType } from '../types';
import { mockupLayers, mockupZones, type MockupView, type ZoneBox } from '../lib/gearMockups';

// Gear Studio's garment preview: a real product photo (made once by
// scripts/make-gear-mockups.ts) recolored to the garment color in the browser.
//
//   1. a flat layer in the garment color, masked to the photo's outline
//   2. the print in each print area
//   3. the photo's shadows (multiply) and highlights (screen) over both, so
//      the color looks real and the print follows the folds
//   4. click targets and the selection ring, above the shading
//
// If a photo can't be loaded, `fallback` (the drawn garment) is shown.

export interface MockupOverlay {
  zone: GearPrintZone;
  content: React.ReactNode;
  active: boolean;
  label: string;
  onSelect: () => void;
}

const pct = (b: ZoneBox) => ({ left: `${b.left}%`, top: `${b.top}%`, width: `${b.width}%`, height: `${b.height}%` });

export const GarmentMockup: React.FC<{
  gearType: GearProductType;
  view: MockupView;
  color: string;
  overlays: MockupOverlay[];
  fallback: React.ReactNode;
}> = ({ gearType, view, color, overlays, fallback }) => {
  const layers = mockupLayers(gearType, view);
  const zones = mockupZones(gearType, view);
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const key = layers ? `${layers.shade}|${layers.hi}` : '';

  useEffect(() => {
    if (!layers) return;
    let alive = true;
    const shade = new Image();
    shade.onload = () => alive && setLoaded(key);
    shade.onerror = () => alive && setFailed(key);
    shade.src = layers.shade;
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!layers || failed === key) return <>{fallback}</>;
  const placed = overlays.filter(o => zones[o.zone]);

  return (
    <div className="relative h-full max-h-full max-w-full aspect-square select-none" style={{ isolation: 'isolate' }}>
      {loaded !== key && <div className="absolute inset-0 flex items-center justify-center text-[11px] text-slate-500">Loading preview…</div>}
      <div
        className="absolute inset-0 transition-colors duration-300"
        style={{
          backgroundColor: color,
          WebkitMaskImage: `url(${layers.shade})`, maskImage: `url(${layers.shade})`,
          WebkitMaskSize: '100% 100%', maskSize: '100% 100%',
          WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
        }}
      />
      {placed.map(o => (
        <div key={o.zone} className="absolute flex items-center justify-center overflow-hidden pointer-events-none" style={pct(zones[o.zone]!)}>
          {o.content}
        </div>
      ))}
      <img src={layers.shade} alt="" aria-hidden="true" draggable={false} className="absolute inset-0 w-full h-full pointer-events-none" style={{ mixBlendMode: 'multiply' }} />
      <img src={layers.hi} alt="" aria-hidden="true" draggable={false} className="absolute inset-0 w-full h-full pointer-events-none" style={{ mixBlendMode: 'screen' }} />
      {placed.map(o => (
        <button
          key={`${o.zone}-target`}
          type="button"
          onClick={o.onSelect}
          aria-label={`Edit ${o.label}`}
          aria-pressed={o.active}
          className={`absolute rounded-lg transition-all cursor-pointer ${o.active ? 'ring-2 ring-blue-400 bg-blue-500/10' : 'hover:ring-1 hover:ring-amber-300'}`}
          style={pct(zones[o.zone]!)}
        />
      ))}
    </div>
  );
};
