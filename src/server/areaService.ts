// Server-side street-graph cache. Pure logic with injected storage so it can be tested without Netlify:
// netlify/functions/*.ts are thin wrappers around these functions.
import { gzipSync } from 'node:zlib';
import { buildGraph, type OsmResponse } from '../lib/buildGraph.ts';
import { areaCell, cellBbox, validPoint } from '../lib/areaKey.ts';
import type { BBox } from '../lib/overpass.ts';

/** The slice of a Netlify Blobs store this code uses. */
export interface BlobStoreLike {
  get(key: string, opts: { type: 'arrayBuffer' }): Promise<ArrayBuffer | null>;
  get(key: string, opts: { type: 'json' }): Promise<unknown>;
  set(key: string, value: ArrayBuffer | string): Promise<unknown>;
  setJSON(key: string, value: unknown): Promise<unknown>;
  delete(key: string): Promise<unknown>;
  list(opts: { prefix: string }): Promise<{ blobs: { key: string }[] }>;
}

export const GRAPH_MAX_AGE_MS = 90 * 24 * 3600 * 1000;
/** A build that has not finished after this long is treated as dead and may be restarted. */
export const BUILD_STALE_MS = 5 * 60 * 1000;
/** After a failed build, report the failure for this long before trying again. */
export const FAILURE_COOLDOWN_MS = 2 * 60 * 1000;
/** Builds allowed at once, so strangers cannot use this to hammer Overpass. */
export const MAX_BUILDS_IN_FLIGHT = 12;
export const RETRY_AFTER_MS = 3000;
const MIN_NODES = 200;

interface Job {
  state: 'building' | 'failed';
  at: number;
  error?: string;
}
interface Meta {
  builtAt: number;
  nodes: number;
  edges: number;
  bbox: BBox;
}

const graphKey = (cell: string) => `graph/${cell}.json.gz`;
const metaKey = (cell: string) => `meta/${cell}`;
const jobKey = (cell: string) => `job/${cell}`;

export type AreaResponse =
  | { status: 200; body: ArrayBuffer }
  | { status: 202; json: { state: 'building'; retryAfterMs: number } }
  | { status: 400 | 429 | 502 | 503; json: { error: string } };

export interface RequestDeps {
  store: BlobStoreLike;
  /** start the background build for a cell (fire and forget) */
  startBuild: (cell: { key: string; lat: number; lon: number }) => Promise<void>;
  now?: () => number;
}

/**
 * Answer "give me the streets around this point": the stored graph if there is one, otherwise start a
 * background build and tell the caller to come back.
 */
export async function handleAreaRequest(lat: number, lon: number, deps: RequestDeps): Promise<AreaResponse> {
  const { store, startBuild } = deps;
  const now = (deps.now ?? Date.now)();
  if (!validPoint(lat, lon)) return { status: 400, json: { error: 'Invalid coordinates' } };
  const cell = areaCell(lat, lon);

  const meta = (await store.get(metaKey(cell.key), { type: 'json' })) as Meta | null;
  if (meta && now - meta.builtAt < GRAPH_MAX_AGE_MS) {
    const bytes = await store.get(graphKey(cell.key), { type: 'arrayBuffer' });
    if (bytes) return { status: 200, body: bytes };
  }

  const job = (await store.get(jobKey(cell.key), { type: 'json' })) as Job | null;
  if (job?.state === 'building' && now - job.at < BUILD_STALE_MS) return { status: 202, json: { state: 'building', retryAfterMs: RETRY_AFTER_MS } };
  if (job?.state === 'failed' && now - job.at < FAILURE_COOLDOWN_MS) return { status: 502, json: { error: job.error ?? 'The last build failed' } };

  const inFlight = (await store.list({ prefix: 'job/' })).blobs.length;
  if (inFlight >= MAX_BUILDS_IN_FLIGHT) return { status: 429, json: { error: 'Busy building other areas, try again shortly' } };

  await store.setJSON(jobKey(cell.key), { state: 'building', at: now } satisfies Job);
  try {
    await startBuild(cell);
  } catch (e) {
    await store.delete(jobKey(cell.key));
    return { status: 503, json: { error: `Could not start the build: ${e instanceof Error ? e.message : String(e)}` } };
  }
  return { status: 202, json: { state: 'building', retryAfterMs: RETRY_AFTER_MS } };
}

export interface BuildDeps {
  store: BlobStoreLike;
  fetchOsm: (bbox: BBox) => Promise<OsmResponse>;
  now?: () => number;
}

/** Download, build and store the graph for a cell. Records a failure instead of throwing. */
export async function buildArea(cell: { key: string; lat: number; lon: number }, deps: BuildDeps): Promise<{ ok: boolean; error?: string }> {
  const { store } = deps;
  const now = (deps.now ?? Date.now)();
  const bbox = cellBbox({ key: cell.key, lat: cell.lat, lon: cell.lon });
  try {
    const osm = await deps.fetchOsm(bbox);
    const raw = buildGraph(osm, bbox[0], bbox[1]);
    const nodes = raw.n.length / 2;
    if (nodes < MIN_NODES) throw new Error('OpenStreetMap has no usable street network here');
    const gz = gzipSync(JSON.stringify(raw), { level: 9 });
    await store.set(graphKey(cell.key), gz.buffer.slice(gz.byteOffset, gz.byteOffset + gz.byteLength) as ArrayBuffer);
    await store.setJSON(metaKey(cell.key), { builtAt: now, nodes, edges: raw.e.length, bbox } satisfies Meta);
    await store.delete(jobKey(cell.key));
    return { ok: true };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await store.setJSON(jobKey(cell.key), { state: 'failed', at: now, error } satisfies Job);
    return { ok: false, error };
  }
}
