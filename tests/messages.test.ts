import { describe, expect, it } from 'vitest';
import { toastDuration, toastText } from '../src/lib/messages';

describe('status message timing', () => {
  it('stays long enough to read: at least 5 s, more for longer messages, never more than 10 s', () => {
    expect(toastDuration('Cancelled.')).toBe(5000);
    expect(toastDuration('x'.repeat(60))).toBeGreaterThan(5000);
    expect(toastDuration('x'.repeat(60))).toBeLessThan(10000);
    expect(toastDuration('x'.repeat(400))).toBe(10000);
    const long = 'Shape is getting lost in the streets. Try Auto-fit, or rotate, move or go bigger.';
    expect(toastDuration(long)).toBeGreaterThan(toastDuration('Cancelled.'));
  });

  it('shows nothing while the loading card is up, or for an empty message', () => {
    expect(toastText('Snapped in 20 ms.', true)).toBe('');
    expect(toastText('   ', false)).toBe('');
    expect(toastText('', false)).toBe('');
    expect(toastText('Snapped in 20 ms.', false)).toBe('Snapped in 20 ms.');
  });
});
