/** An error with the standard name for "the user cancelled", so callers can tell it from a real failure. */
export const abortError = (): DOMException => new DOMException('Cancelled', 'AbortError');

export const isAbort = (e: unknown): boolean => e instanceof DOMException && e.name === 'AbortError';

/**
 * Wait for a promise, but give up straight away (rejecting with an AbortError) if the signal fires first.
 * The underlying work is not stopped (a browser location request cannot be), its result is just ignored.
 */
export function abortable<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(
      (v) => {
        signal.removeEventListener('abort', onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener('abort', onAbort);
        reject(e);
      },
    );
  });
}
