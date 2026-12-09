/** How long a status message stays on screen before it fades: long enough to read, longer for longer messages. */
export const toastDuration = (message: string): number => Math.min(10000, Math.max(5000, 3500 + 55 * message.length));

/** What to show in the status bar: nothing while the loading card is up (it says the same thing better), nothing for an empty message. */
export const toastText = (message: string, suppressed: boolean): string => (suppressed || !message.trim() ? '' : message);
