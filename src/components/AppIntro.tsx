// iOS/Android apps only: the animated logo shown once each time the app is
// opened (src/main.tsx). It starts exactly where the phone's still launch image
// left the logo (resources/splash.png: a 760px logo centred on a 2732px square
// that fills the screen), so the two read as one animation. It then plays a
// short pulse and fades away, by which time the app knows whether the member
// is signed in (dashboard) or not (welcome screen).
import { useEffect, useState } from 'react';
import { auth } from '../lib/firebase';

/** The logo's share of the launch image's side (760 / 2732). */
const SPLASH_LOGO_RATIO = 760 / 2732;
const PLAY_MS = 1300;
const FADE_MS = 320;
/** Longest extra wait for the sign-in check before fading anyway. */
const MAX_AUTH_WAIT_MS = 700;

const reducedMotion = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

export function AppIntro({ onShown }: { onShown?: () => void }) {
  const [phase, setPhase] = useState<'play' | 'fade' | 'gone'>('play');
  const calm = reducedMotion();

  useEffect(() => {
    // The first frame is on screen: the phone's still launch image can go.
    const raf = requestAnimationFrame(() => onShown?.());
    let cancelled = false;
    const played = new Promise(r => setTimeout(r, calm ? 600 : PLAY_MS));
    const authKnown = Promise.race([auth.authStateReady().catch(() => {}), new Promise(r => setTimeout(r, PLAY_MS + MAX_AUTH_WAIT_MS))]);
    Promise.all([played, authKnown]).then(() => {
      if (cancelled) return;
      setPhase('fade');
      setTimeout(() => { if (!cancelled) setPhase('gone'); }, FADE_MS);
    });
    return () => { cancelled = true; cancelAnimationFrame(raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (phase === 'gone') return null;
  const size = `max(${(SPLASH_LOGO_RATIO * 100).toFixed(2)}vw, ${(SPLASH_LOGO_RATIO * 100).toFixed(2)}vh)`;
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[11000] flex items-center justify-center bg-[#F8FAFC]"
      style={{ opacity: phase === 'fade' ? 0 : 1, transition: `opacity ${FADE_MS}ms ease-out`, pointerEvents: phase === 'fade' ? 'none' : 'auto' }}
    >
      <style>{`
        @keyframes mp-intro-breathe { 0% { transform: scale(1); } 45% { transform: scale(1.07); } 100% { transform: scale(1); } }
        @keyframes mp-intro-ring { 0% { transform: scale(0.85); opacity: 0; } 25% { opacity: 0.35; } 100% { transform: scale(1.7); opacity: 0; } }
        @keyframes mp-intro-glow { 0%, 100% { box-shadow: 0 0 0 rgba(0,95,184,0); } 50% { box-shadow: 0 18px 50px rgba(0,95,184,0.22); } }
      `}</style>
      <div className="relative" style={{ width: size, height: size }}>
        {!calm && (
          <>
            <span className="absolute inset-0 rounded-[22%] border-2 border-[#005FB8]" style={{ animation: 'mp-intro-ring 1100ms ease-out 150ms both' }} />
            <span className="absolute inset-0 rounded-[22%] border-2 border-[#4D6E58]" style={{ animation: 'mp-intro-ring 1100ms ease-out 450ms both' }} />
          </>
        )}
        <img
          src="/logo.png"
          alt=""
          className="relative w-full h-full object-contain rounded-[22%]"
          style={calm ? undefined : { animation: `mp-intro-breathe ${PLAY_MS}ms ease-in-out both, mp-intro-glow ${PLAY_MS}ms ease-in-out both` }}
        />
      </div>
    </div>
  );
}
