import { useEffect, useRef, useState } from 'react';
import { SHAPES } from '../lib/shapes';
import { SPLASH_FADE_MS, SPLASH_LINES, SPLASH_MAX_MS, markSplashSeen, splashShouldLeave } from '../lib/splash';

interface Props {
  /** true once the first route is on the map */
  ready: boolean;
  onDone: () => void;
}

const SHAPE = SHAPES[0];
const POINTS = SHAPE.pts.map(([x, y]) => `${x},${y}`).join(' ');

/**
 * Full-screen welcome shown on landing while the street data loads and the first route snaps.
 * It leaves by itself when the app is ready (after a short minimum so it never flashes), can be skipped at
 * any time (button, Escape), and gives up after a maximum so a failed load cannot trap anyone behind it.
 */
export function Splash({ ready, onDone }: Props) {
  const [skipped, setSkipped] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef(Date.now());
  const skipRef = useRef<HTMLButtonElement>(null);

  // tick often enough to catch the minimum and maximum
  useEffect(() => {
    const id = setInterval(() => setElapsed(Date.now() - startRef.current), 100);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!leaving && splashShouldLeave(elapsed, ready, skipped)) setLeaving(true);
  }, [elapsed, ready, skipped, leaving]);

  useEffect(() => {
    if (!leaving) return;
    markSplashSeen();
    const id = setTimeout(onDone, SPLASH_FADE_MS);
    return () => clearTimeout(id);
  }, [leaving, onDone]);

  // the page behind is inert, so put focus on Skip and let Escape leave
  useEffect(() => {
    skipRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSkipped(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={'splash' + (leaving ? ' is-leaving' : '')} role="dialog" aria-modal="true" aria-label="Welcome to Shape Run">
      <button ref={skipRef} className="splash-skip" onClick={() => setSkipped(true)}>Skip</button>
      <div className="splash-body">
        <svg className="splash-art" viewBox="-6 -6 112 112" aria-hidden="true" focusable="false">
          <polyline className="splash-ghost" points={POINTS} pathLength={100} />
          <polyline className="splash-route" points={POINTS} pathLength={100} />
        </svg>
        <div className="splash-name" aria-hidden="true">Shape<span>Run</span></div>
        <p className="splash-copy">
          {SPLASH_LINES.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </p>
        <p className="splash-status" role="status">
          {ready ? 'Ready' : elapsed > SPLASH_MAX_MS / 2 ? 'Still loading the streets…' : 'Loading the streets…'}
        </p>
      </div>
    </div>
  );
}
