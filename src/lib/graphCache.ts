import type { RawGraph } from './graph';
import type { BBox } from './overpass';

const DB_NAME = 'shape-run';
const STORE = 'graphs';
const MAX_ENTRIES = 6;
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

export interface CacheEntry {
  id: string;
  bbox: BBox;
  savedAt: number;
  raw: RawGraph;
}

/** True when (lat, lon) lies inside bbox by at least `marginM` metres on every side. */
export function coversPoint(bbox: BBox, lat: number, lon: number, marginM: number): boolean {
  const [S, W, N, E] = bbox;
  const mLat = marginM / 111320;
  const mLon = marginM / (111320 * Math.cos((lat * Math.PI) / 180));
  return lat >= S + mLat && lat <= N - mLat && lon >= W + mLon && lon <= E - mLon;
}

/** The freshest cached area that covers the point with room to spare. */
export function findCovering(entries: CacheEntry[], lat: number, lon: number, marginM: number, now = Date.now()): CacheEntry | null {
  const ok = entries.filter((e) => now - e.savedAt < MAX_AGE_MS && coversPoint(e.bbox, lat, lon, marginM));
  ok.sort((a, b) => b.savedAt - a.savedAt);
  return ok[0] ?? null;
}

const req = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: 'id' });
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

/** Every cache call swallows storage errors (private mode, quota): the cache is only an optimisation. */
async function all(db: IDBDatabase): Promise<CacheEntry[]> {
  return req(db.transaction(STORE).objectStore(STORE).getAll() as IDBRequest<CacheEntry[]>);
}

export async function getCachedGraph(lat: number, lon: number, marginM: number): Promise<CacheEntry | null> {
  try {
    const db = await openDb();
    const hit = findCovering(await all(db), lat, lon, marginM);
    db.close();
    return hit;
  } catch {
    return null;
  }
}

export async function putCachedGraph(bbox: BBox, raw: RawGraph): Promise<void> {
  try {
    const db = await openDb();
    const entries = (await all(db)).sort((a, b) => b.savedAt - a.savedAt);
    const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
    const entry: CacheEntry = { id: bbox.map((v) => v.toFixed(4)).join(','), bbox, savedAt: Date.now(), raw };
    store.put(entry);
    // keep only the newest few areas
    for (const old of entries.filter((e) => e.id !== entry.id).slice(MAX_ENTRIES - 1)) store.delete(old.id);
    await new Promise<void>((resolve, reject) => {
      store.transaction.oncomplete = () => resolve();
      store.transaction.onerror = () => reject(store.transaction.error);
    });
    db.close();
  } catch {
    /* ignore */
  }
}
