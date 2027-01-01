import React from 'react';

export type HoodieView = 'front' | 'back' | 'sleeve';

// The part of each 896x1200 photo that is shown, and where its print sits.
// Pictures: scripts/make-brand-apparel-assets.ts.
const PLACES: Record<HoodieView, { crop: string; art: { x: number; y: number; width: number; height: number }; turn?: string; over: boolean }> = {
  front: { crop: '192 165 536 670', art: { x: 382, y: 440, width: 168, height: 168 }, over: true },
  back: { crop: '190 135 536 670', art: { x: 351, y: 371, width: 208, height: 260 }, over: true },
  sleeve: { crop: '110 20 696 870', art: { x: -111, y: -370, width: 222, height: 740 }, turn: 'translate(482 452) rotate(-15.4)', over: false },
};
const FILES = '/brand-apparel';
export const sampleArt = (view: HoodieView) => `${FILES}/sample_${view}.webp`;

/** A hoodie photo with artwork on it (the example brand's until `art` is given; null = nothing printed). */
export const BrandHoodie: React.FC<{ view: HoodieView; art?: string | null; label: string; className?: string }> = ({ view, art, label, className }) => {
  const p = PLACES[view];
  return (
    <svg viewBox={p.crop} role="img" aria-label={label} className={className} preserveAspectRatio="xMidYMid slice">
      <image href={`${FILES}/photo_${view}.webp`} width="896" height="1200" />
      <g transform={p.turn}>
        {art !== null && <image href={art || sampleArt(view)} {...p.art} opacity="0.95" />}
      </g>
      {/* The bag strap and drawstrings hang in front of the print. */}
      {p.over && <image href={`${FILES}/over_${view}.webp`} width="896" height="1200" />}
    </svg>
  );
};
