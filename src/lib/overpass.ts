// Keep this file free of non-erasable TypeScript syntax: scripts/build-graph.mjs imports it under Node.
import { MAIN_HIGHWAYS, PATH_HIGHWAYS, STREET_HIGHWAYS, type OsmResponse } from './buildGraph.ts';

/** [south, west, north, east] in degrees */
export type BBox = [number, number, number, number];

/** Public Overpass servers, tried in order. */
export const OVERPASS_ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

const ROADS = [...MAIN_HIGHWAYS, ...STREET_HIGHWAYS].join('|');
const PATHS = PATH_HIGHWAYS.join('|');

/** Square bbox of `radiusKm` around a point. */
export function bboxAround(lat: number, lon: number, radiusKm = 3): BBox {
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  return [lat - dLat, lon - dLon, lat + dLat, lon + dLon];
}

/**
 * Overpass query for the ways the graph builder keeps. Everything it filters out here (other
 * highway types, areas, indoor ways, and pavements, crossings and islands among the paths) is
 * something buildGraph would skip anyway, so the graph is identical but the download is smaller.
 * Overpass time grows with the amount of data it selects and sends, so this matters.
 */
export function overpassQuery([S, W, N, E]: BBox): string {
  const box = `(${S},${W},${N},${E})`;
  const notArea = '["area"!="yes"]["indoor"!="yes"]';
  return (
    '[out:json][timeout:90][maxsize:200000000];(' +
    `way["highway"~"^(${ROADS})$"]${notArea}${box};` +
    `way["highway"~"^(${PATHS})$"]["footway"!~"^(sidewalk|crossing|traffic_island)$"]${notArea}${box};` +
    ');out body;>;out skel qt;'
  );
}

export interface FetchOptions {
  endpoints?: string[];
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /**
   * Request headers. Leave empty in the browser (extra headers trigger a CORS preflight). Servers
   * should send a descriptive User-Agent, as Overpass's fair-use policy asks.
   */
  headers?: Record<string, string>;
}

/**
 * Download the OpenStreetMap ways for a bbox. Uses GET with the query in the URL and no custom
 * headers: overpass-api.de answered 406 to a header-less POST, and extra headers would trigger a
 * CORS preflight. Falls back to the next server on errors, busy responses or timeouts.
 */
export async function fetchOsm(bbox: BBox, opts: FetchOptions = {}): Promise<OsmResponse> {
  const { endpoints = OVERPASS_ENDPOINTS, signal, timeoutMs = 100000, fetchImpl = fetch, headers } = opts;
  const q = encodeURIComponent(overpassQuery(bbox));
  let lastError = 'no Overpass server answered';
  for (const endpoint of endpoints) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    try {
      const timeout = AbortSignal.timeout(timeoutMs);
      const res = await fetchImpl(`${endpoint}?data=${q}`, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, ...(headers ? { headers } : {}) });
      if (!res.ok) {
        lastError = `${new URL(endpoint).host} answered ${res.status}`;
        continue;
      }
      const j = (await res.json()) as OsmResponse & { remark?: string };
      // Overpass reports a server-side timeout or out-of-memory as a 200 with a remark and no data
      if (j.remark && !j.elements?.length) {
        lastError = `${new URL(endpoint).host}: ${j.remark.slice(0, 120)}`;
        continue;
      }
      if (!Array.isArray(j.elements)) {
        lastError = `${new URL(endpoint).host} sent an unexpected reply`;
        continue;
      }
      return j;
    } catch (e) {
      if (signal?.aborted) throw e;
      lastError = `${new URL(endpoint).host}: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
  throw new Error(lastError);
}
