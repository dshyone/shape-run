import { useEffect, useRef, useState } from 'react';
import { STAGES, detailText, formatElapsed, hintText, showElapsed, stepStates, type LoadState } from '../lib/loadProgress';

interface Props {
  load: LoadState;
  onCancel: () => void;
  onRetry: () => void;
  onClose: () => void;
}

/** Seconds since `startedAt`, ticking once a second while mounted. */
function useElapsed(startedAt: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  return startedAt === null ? 0 : Math.max(0, (now - startedAt) / 1000);
}

/**
 * Progress card shown over the map while a new area loads, or the error that stopped it.
 * Visible status (steps, what is happening now, elapsed time, a bar), a way out (Cancel, Esc), and for errors a
 * button to try again.
 */
export function LoadingCard({ load, onCancel, onRetry, onClose }: Props) {
  const working = load.kind === 'working';
  const elapsed = useElapsed(working ? load.startedAt : null);
  const primary = useRef<HTMLButtonElement>(null);

  // move focus to the card's main button so keyboard users can reach it, and let Esc leave
  useEffect(() => {
    primary.current?.focus();
  }, [load.kind]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') (load.kind === 'working' ? onCancel : onClose)();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [load.kind, onCancel, onClose]);

  if (load.kind === 'error') {
    return (
      <div className="load-card load-error" role="alert">
        <h2 className="load-title">{load.title}</h2>
        <p className="load-detail">{load.message}</p>
        <div className="load-actions">
          {load.canRetry && (
            <button ref={primary} className="btn btn-primary" onClick={onRetry}>
              Try again
            </button>
          )}
          <button ref={load.canRetry ? undefined : primary} className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    );
  }

  const states = stepStates(load.stage);
  const detail = detailText(load.stage, load.phase, load.fitLabel, elapsed);
  const hint = hintText(load.stage, load.phase, elapsed);
  const determinate = load.stage === 'fit' && load.fit !== null;
  const pct = determinate ? Math.round((load.fit as number) * 100) : 0;

  return (
    <div className="load-card" aria-busy="true">
      {/* announced to screen readers only when the step or phase changes, not every second */}
      <p className="sr-only" role="status" aria-live="polite">
        {STAGES.find((s) => s.id === load.stage)?.label}. {detail}
      </p>
      <h2 className="load-title">Setting up your area</h2>
      <ol className="load-steps">
        {STAGES.map((s) => (
          <li key={s.id} className={`load-step is-${states[s.id]}`} aria-current={states[s.id] === 'active' ? 'step' : undefined}>
            <span className="load-mark" aria-hidden="true">
              {states[s.id] === 'done' ? '✓' : ''}
            </span>
            <span className="load-step-text">
              <span className="load-step-label">{s.label}</span>
              {states[s.id] === 'active' && (
                <span className="load-detail" aria-hidden="true">
                  {detail}
                  {showElapsed(elapsed) && <span className="load-elapsed"> {formatElapsed(elapsed)}</span>}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
      <div
        className={`load-bar${determinate ? '' : ' is-indeterminate'}`}
        role="progressbar"
        aria-label="Setting up your area"
        aria-valuemin={determinate ? 0 : undefined}
        aria-valuemax={determinate ? 100 : undefined}
        aria-valuenow={determinate ? pct : undefined}
      >
        <span style={determinate ? { width: `${pct}%` } : undefined} />
      </div>
      {hint && <p className="load-hint">{hint}</p>}
      <div className="load-actions">
        <button ref={primary} className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
