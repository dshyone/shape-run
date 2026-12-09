import { abortable } from './abort';
import { areaCell } from './areaKey';
import { parseRawGraph, type RawGraph } from './graph';

export interface ServerAreaOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  endpoint?: string;
  pollMs?: number;
  /** give up waiting for a build after this long */
  maxWaitMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** called when the server says the area is being built (so the app can tell the user it will take a while) */
  onBuilding?: () => void;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Ask our own cache (the Netlify function) for the street graph around a point.
 *
 * Privacy: only the centre of the roughly 1 km grid cell is sent, never the exact position.
 * Returns null when the cache can't help (not deployed, misconfigured, build failed, timed out, offline),
 * so the caller can fall back to downloading from Overpass itself.
 */
export async function fetchCachedArea(lat: number, lon: number, o: ServerAreaOptions = {}): Promise<RawGraph | null> {
  const { signal, fetchImpl = fetch, endpoint = '/api/area', pollMs, maxWaitMs = 150000, sleep = wait, onBuilding } = o;
  const cell = areaCell(lat, lon);
  const url = `${endpoint}?lat=${cell.lat}&lon=${cell.lon}`;
  const started = Date.now();
  for (;;) {
    let res: Response;
    try {
      res = await fetchImpl(url, { signal });
    } catch {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      return null; // offline or blocked
    }
    if (res.status === 200) {
      // a static host answers unknown paths with the app's index.html: that means "no cache here"
      if (!(res.headers.get('content-type') ?? '').includes('gzip')) return null;
      try {
        return await parseRawGraph(new Uint8Array(await res.arrayBuffer()));
      } catch {
        return null;
      }
    }
    if (res.status !== 202 || Date.now() - started > maxWaitMs) return null;
    onBuilding?.();
    let retry = pollMs;
    if (retry === undefined) {
      const j = (await res.json().catch(() => null)) as { retryAfterMs?: number } | null;
      retry = Math.min(Math.max(j?.retryAfterMs ?? 3000, 1000), 10000);
    }
    await abortable(sleep(retry), signal); // Cancel takes effect at once, not after the next poll
  }
}
