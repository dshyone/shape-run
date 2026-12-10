/** Splash screen timing. Pure, so it can be tested without a browser. */

/** Never flash the splash for less than this, even if the app is ready at once. */
export const SPLASH_MIN_MS = 1500;
/** Never keep someone waiting longer than this, even if the app is not ready (a failed load must not trap them). */
export const SPLASH_MAX_MS = 8000;
/** Fade-out time; matches the CSS transition. */
export const SPLASH_FADE_MS = 300;
const SEEN_KEY = 'shape-run-splash-seen';

export const SPLASH_LINES = ['Clock the km.', 'Make it fun.', 'Make shapes.'] as const;

/** True when the splash should start fading out: skipped, or ready after the minimum, or out of patience. */
export function splashShouldLeave(elapsedMs: number, ready: boolean, skipped: boolean): boolean {
  if (skipped) return true;
  if (elapsedMs >= SPLASH_MAX_MS) return true;
  return ready && elapsedMs >= SPLASH_MIN_MS;
}

/** Show the splash once per browser tab session, so a reload or theme change does not repeat it. */
export function splashAlreadySeen(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markSplashSeen(): void {
  try {
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* private mode: it just shows again next time */
  }
}
