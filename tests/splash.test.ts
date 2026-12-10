import { describe, expect, it } from 'vitest';
import { SPLASH_MAX_MS, SPLASH_MIN_MS, splashShouldLeave } from '../src/lib/splash';

describe('splashShouldLeave', () => {
  it('stays for the minimum even when the app is ready at once', () => {
    expect(splashShouldLeave(200, true, false)).toBe(false);
    expect(splashShouldLeave(SPLASH_MIN_MS, true, false)).toBe(true);
  });
  it('waits for the app after the minimum', () => {
    expect(splashShouldLeave(SPLASH_MIN_MS + 2000, false, false)).toBe(false);
  });
  it('gives up at the maximum so a failed load cannot trap anyone', () => {
    expect(splashShouldLeave(SPLASH_MAX_MS, false, false)).toBe(true);
  });
  it('leaves straight away when skipped', () => {
    expect(splashShouldLeave(0, false, true)).toBe(true);
  });
});
