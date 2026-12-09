import { NoStreetsError, type AreaPhase } from './area';

/** The three things that happen after "Use my location", in order. */
export type Stage = 'locate' | 'streets' | 'fit';
export type StepState = 'done' | 'active' | 'pending';

export const STAGES: { id: Stage; label: string }[] = [
  { id: 'locate', label: 'Find your location' },
  { id: 'streets', label: 'Get the streets' },
  { id: 'fit', label: 'Place your shape' },
];

/** What the card shows: working (with progress) or an error with a way forward. */
export type LoadState =
  | { kind: 'working'; stage: Stage; phase: AreaPhase | null; startedAt: number; fit: number | null; fitLabel: string | null }
  | { kind: 'error'; title: string; message: string; canRetry: boolean };

/** After this many seconds with no end in sight we say so, and remind people they can cancel. */
export const SLOW_NOTICE_S = 5;
export const VERY_SLOW_S = 90;

export function stepStates(stage: Stage): Record<Stage, StepState> {
  const at = STAGES.findIndex((s) => s.id === stage);
  const out = {} as Record<Stage, StepState>;
  STAGES.forEach((s, i) => (out[s.id] = i < at ? 'done' : i === at ? 'active' : 'pending'));
  return out;
}

/** One line saying what is happening right now in the active step. */
export function detailText(stage: Stage, phase: AreaPhase | null, fitLabel: string | null, elapsedS: number): string {
  if (stage === 'locate') {
    return elapsedS >= SLOW_NOTICE_S
      ? 'Waiting for your device. If your browser is asking for permission, choose Allow.'
      : 'Waiting for your device to share where you are…';
  }
  if (stage === 'fit') return fitLabel ?? 'Trying placements near you…';
  switch (phase) {
    case 'device':
      return 'Checking areas saved on this device…';
    case 'server':
      return 'Asking the shared street cache…';
    case 'server-building':
      return 'This area has not been built yet, so it is being built now…';
    case 'download':
      return 'Downloading streets from OpenStreetMap…';
    case 'build':
      return 'Preparing the street map…';
    default:
      return 'Getting streets for your area…';
  }
}

/** A second line that sets expectations or reassures. Null when nothing needs saying. */
export function hintText(stage: Stage, phase: AreaPhase | null, elapsedS: number): string | null {
  if (stage !== 'streets') return null;
  const slowPhase = phase === 'server' || phase === 'server-building' || phase === 'download';
  if (elapsedS >= VERY_SLOW_S) return 'This is taking longer than usual. You can keep waiting, or cancel and try again later.';
  if (slowPhase && elapsedS >= SLOW_NOTICE_S) return 'New areas take about a minute the first time. After that they load in seconds.';
  return null;
}

/** "12 s", "1 min 05 s". */
export function formatElapsed(s: number): string {
  const n = Math.max(0, Math.floor(s));
  if (n < 60) return `${n} s`;
  return `${Math.floor(n / 60)} min ${String(n % 60).padStart(2, '0')} s`;
}

/** Only show a timer once the wait is long enough to need one. */
export const showElapsed = (s: number): boolean => s >= 3;

/** True while the map should hide the previous area's shape and route: they are meaningless until the new area is ready. */
export const hidesOldRoute = (load: LoadState | null): boolean => load !== null && load.kind === 'working' && load.stage !== 'fit';

export interface DescribedError {
  title: string;
  message: string;
  canRetry: boolean;
}

/**
 * Turn whatever went wrong while loading an area into plain words: what happened, and what to do next.
 * A browser location error has a numeric `code` (1 blocked, 2 unavailable, 3 timed out).
 */
export function describeLoadError(e: unknown): DescribedError {
  if (e instanceof NoStreetsError) {
    return { title: 'No streets found here', message: 'OpenStreetMap has no streets near this spot to run on. Try somewhere else.', canRetry: false };
  }
  const code = e && typeof e === 'object' && 'code' in e ? (e as { code?: number }).code : undefined;
  if (code === 1) {
    return { title: 'Location is blocked', message: 'Allow location for this site in your browser settings, then try again.', canRetry: true };
  }
  if (code === 3) {
    return { title: 'Finding your location timed out', message: 'Your device took too long to answer. Try again, outdoors or with Wi-Fi on.', canRetry: true };
  }
  if (code === 2) {
    return { title: "Couldn't find your location", message: 'Your device could not work out where you are. Try again, outdoors or with Wi-Fi on.', canRetry: true };
  }
  return { title: "Couldn't load the streets here", message: 'The street servers may be busy. Try again in a minute.', canRetry: true };
}
