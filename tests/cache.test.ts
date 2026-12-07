import { gunzipSync, gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { fetchCachedArea } from '../src/lib/areaApi';
import { areaCell, cellBbox, validPoint } from '../src/lib/areaKey';
import { coversPoint } from '../src/lib/graphCache';
import {
  BUILD_STALE_MS, FAILURE_COOLDOWN_MS, GRAPH_MAX_AGE_MS, MAX_BUILDS_IN_FLIGHT, buildArea, handleAreaRequest, type BlobStoreLike,
} from '../src/server/areaService';
import { makeCity } from './fixtures';

/** In-memory stand-in for a Netlify Blobs store. */
function memoryStore(): BlobStoreLike & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: (async (key: string, opts: { type: string }) => {
      const v = data.get(key);
      if (v === undefined) return null;
      return opts.type === 'json' ? structuredClone(v) : v;
    }) as BlobStoreLike['get'],
    set: async (key, value) => void data.set(key, value),
    setJSON: async (key, value) => void data.set(key, structuredClone(value)),
    delete: async (key) => void data.delete(key),
    list: async ({ prefix }) => ({ blobs: [...data.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }),
  };
}

const LONDON = { lat: 51.5074, lon: -0.1278 };

describe('area cells', () => {
  it('puts nearby points in the same cell and far ones in another', () => {
    expect(areaCell(51.5074, -0.1278).key).toBe(areaCell(51.5081, -0.1262).key);
    expect(areaCell(51.5074, -0.1278).key).not.toBe(areaCell(51.5274, -0.1278).key);
  });

  it('is deterministic and snaps to the cell centre', () => {
    const c = areaCell(LONDON.lat, LONDON.lon);
    expect(areaCell(c.lat, c.lon)).toEqual(c); // a centre belongs to its own cell
  });

  it('keeps a user at least 1.2 km inside the box built for their cell, anywhere on Earth', () => {
    for (const [lat, lon] of [[51.5, -0.12], [53.48, -2.24], [-33.87, 151.2], [35.68, 139.65], [64.15, -21.94], [0.01, 0.01], [-79, 170]]) {
      for (const [dLat, dLon] of [[0, 0], [0.004, 0.005], [-0.0049, -0.0049], [0.0049, -0.0049]]) {
        const p = [lat + dLat, lon + dLon];
        const cell = areaCell(p[0], p[1]);
        expect(coversPoint(cellBbox(cell), p[0], p[1], 1200), `${p}`).toBe(true);
      }
    }
  });

  it('rejects invalid points', () => {
    expect(validPoint(51, 0)).toBe(true);
    for (const [a, b] of [[NaN, 0], [0, Infinity], [91, 0], [85, 0], [0, 181]]) expect(validPoint(a, b)).toBe(false);
  });
});

describe('handleAreaRequest', () => {
  const setup = () => {
    const store = memoryStore();
    const startBuild = vi.fn().mockResolvedValue(undefined);
    let t = 1_000_000;
    return { store, startBuild, advance: (ms: number) => (t += ms), deps: () => ({ store, startBuild, now: () => t }) };
  };
  const OK_GRAPH = gzipSync('{"o":[1,2],"s":20000,"n":[],"e":[]}');
  const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

  it('rejects bad coordinates without touching storage', async () => {
    const x = setup();
    const r = await handleAreaRequest(NaN, 5, x.deps());
    expect(r.status).toBe(400);
    expect(x.startBuild).not.toHaveBeenCalled();
    expect(x.store.data.size).toBe(0);
  });

  it('starts one background build on a miss and answers 202', async () => {
    const x = setup();
    const r = await handleAreaRequest(LONDON.lat, LONDON.lon, x.deps());
    expect(r.status).toBe(202);
    expect(x.startBuild).toHaveBeenCalledTimes(1);
    expect(x.startBuild.mock.calls[0][0]).toMatchObject({ key: areaCell(LONDON.lat, LONDON.lon).key });
  });

  it('does not start a second build while one is running, even for a nearby point', async () => {
    const x = setup();
    await handleAreaRequest(LONDON.lat, LONDON.lon, x.deps());
    x.advance(5000);
    const r = await handleAreaRequest(LONDON.lat + 0.001, LONDON.lon + 0.001, x.deps());
    expect(r.status).toBe(202);
    expect(x.startBuild).toHaveBeenCalledTimes(1);
  });

  it('restarts a build that has been stuck for too long', async () => {
    const x = setup();
    await handleAreaRequest(LONDON.lat, LONDON.lon, x.deps());
    x.advance(BUILD_STALE_MS + 1);
    await handleAreaRequest(LONDON.lat, LONDON.lon, x.deps());
    expect(x.startBuild).toHaveBeenCalledTimes(2);
  });

  it('serves a stored graph, with no build', async () => {
    const x = setup();
    const key = areaCell(LONDON.lat, LONDON.lon).key;
    x.store.data.set(`meta/${key}`, { builtAt: 1_000_000 - 1000, nodes: 300, edges: 500, bbox: [0, 0, 0, 0] });
    x.store.data.set(`graph/${key}.json.gz`, ab(OK_GRAPH));
    const r = await handleAreaRequest(LONDON.lat, LONDON.lon, x.deps());
    expect(r.status).toBe(200);
    expect(gunzipSync(Buffer.from((r as { body: ArrayBuffer }).body)).toString()).toContain('"s":20000');
    expect(x.startBuild).not.toHaveBeenCalled();
  });

  it('rebuilds a graph that is older than the maximum age', async () => {
    const x = setup();
    const key = areaCell(LONDON.lat, LONDON.lon).key;
    x.store.data.set(`meta/${key}`, { builtAt: 1_000_000 - GRAPH_MAX_AGE_MS - 1, nodes: 300, edges: 500, bbox: [0, 0, 0, 0] });
    x.store.data.set(`graph/${key}.json.gz`, ab(OK_GRAPH));
    expect((await handleAreaRequest(LONDON.lat, LONDON.lon, x.deps())).status).toBe(202);
  });

  it('reports a failed build for a cooldown, then tries again', async () => {
    const x = setup();
    const key = areaCell(LONDON.lat, LONDON.lon).key;
    x.store.data.set(`job/${key}`, { state: 'failed', at: 1_000_000, error: 'overpass-api.de answered 429' });
    const r = await handleAreaRequest(LONDON.lat, LONDON.lon, x.deps());
    expect(r).toMatchObject({ status: 502, json: { error: expect.stringContaining('429') } });
    x.advance(FAILURE_COOLDOWN_MS + 1);
    expect((await handleAreaRequest(LONDON.lat, LONDON.lon, x.deps())).status).toBe(202);
    expect(x.startBuild).toHaveBeenCalledTimes(1);
  });

  it('refuses new builds when too many are already running', async () => {
    const x = setup();
    for (let i = 0; i < MAX_BUILDS_IN_FLIGHT; i++) x.store.data.set(`job/${i}:${i}`, { state: 'building', at: 1_000_000 });
    expect((await handleAreaRequest(LONDON.lat, LONDON.lon, x.deps())).status).toBe(429);
    expect(x.startBuild).not.toHaveBeenCalled();
  });

  it('undoes the job record if the background function cannot be started', async () => {
    const x = setup();
    x.startBuild.mockRejectedValue(new Error('background function answered 401'));
    const r = await handleAreaRequest(LONDON.lat, LONDON.lon, x.deps());
    expect(r.status).toBe(503);
    expect([...x.store.data.keys()].filter((k) => k.startsWith('job/'))).toHaveLength(0);
  });
});

describe('request, build, request again', () => {
  it('builds the cell once and then serves it from storage', async () => {
    const store = memoryStore();
    const fetchOsm = vi.fn().mockResolvedValue(makeCity(LONDON.lat, LONDON.lon));
    let cellToBuild: { key: string; lat: number; lon: number } | null = null;
    const deps = { store, startBuild: async (c: { key: string; lat: number; lon: number }) => void (cellToBuild = c) };

    expect((await handleAreaRequest(LONDON.lat, LONDON.lon, deps)).status).toBe(202);
    const built = await buildArea(cellToBuild!, { store, fetchOsm });
    expect(built.ok).toBe(true);
    expect(fetchOsm).toHaveBeenCalledTimes(1);

    const r = await handleAreaRequest(LONDON.lat + 0.002, LONDON.lon - 0.002, deps); // a neighbour in the same cell
    expect(r.status).toBe(200);
    const raw = JSON.parse(gunzipSync(Buffer.from((r as { body: ArrayBuffer }).body)).toString());
    expect(raw.n.length / 2).toBeGreaterThan(200);
    expect(raw.o).toEqual([cellBbox(areaCell(LONDON.lat, LONDON.lon))[0], cellBbox(areaCell(LONDON.lat, LONDON.lon))[1]]);
    expect(fetchOsm).toHaveBeenCalledTimes(1);
    expect([...store.data.keys()].some((k) => k.startsWith('job/'))).toBe(false);
  });

  it('records a failure when Overpass fails or there are no streets', async () => {
    for (const fetchOsm of [vi.fn().mockRejectedValue(new Error('kumi: answered 504')), vi.fn().mockResolvedValue({ elements: [] })]) {
      const store = memoryStore();
      const cell = areaCell(10, 10);
      const r = await buildArea(cell, { store, fetchOsm });
      expect(r.ok).toBe(false);
      expect(store.data.get(`job/${cell.key}`)).toMatchObject({ state: 'failed' });
      expect([...store.data.keys()].some((k) => k.startsWith('graph/'))).toBe(false);
    }
  });
});

describe('fetchCachedArea (browser side)', () => {
  const gz = (o: unknown) => new Response(gzipSync(JSON.stringify(o)), { status: 200, headers: { 'content-type': 'application/gzip' } });
  const building = () => new Response(JSON.stringify({ state: 'building', retryAfterMs: 1000 }), { status: 202, headers: { 'content-type': 'application/json' } });
  const raw = { o: [1, 2], s: 20000, n: [1, 1], e: [] };

  it('sends only the cell centre, not the exact position', async () => {
    const f = vi.fn().mockResolvedValue(gz(raw));
    await fetchCachedArea(51.50741234, -0.12781234, { fetchImpl: f });
    const url = String(f.mock.calls[0][0]);
    const c = areaCell(51.50741234, -0.12781234);
    expect(url).toBe(`/api/area?lat=${c.lat}&lon=${c.lon}`);
    expect(url).not.toContain('51.50741');
  });

  it('returns the graph on a hit', async () => {
    expect(await fetchCachedArea(51.5, -0.1, { fetchImpl: vi.fn().mockResolvedValue(gz(raw)) })).toEqual(raw);
  });

  it('polls while the server builds, then returns the graph', async () => {
    const f = vi.fn().mockResolvedValueOnce(building()).mockResolvedValueOnce(building()).mockResolvedValueOnce(gz(raw));
    const sleep = vi.fn().mockResolvedValue(undefined);
    expect(await fetchCachedArea(51.5, -0.1, { fetchImpl: f, sleep })).toEqual(raw);
    expect(f).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a static host answering with index.html', () => new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } })],
    ['the cache not being configured (503)', () => Response.json({ error: 'x' }, { status: 503 })],
    ['a failed build (502)', () => Response.json({ error: 'x' }, { status: 502 })],
    ['being busy (429)', () => Response.json({ error: 'x' }, { status: 429 })],
    ['a corrupt body', () => new Response('not gzip', { status: 200, headers: { 'content-type': 'application/gzip' } })],
  ])('returns null (so the app falls back to Overpass) on %s', async (_name, make) => {
    expect(await fetchCachedArea(51.5, -0.1, { fetchImpl: vi.fn().mockResolvedValue(make()) })).toBeNull();
  });

  it('returns null when offline', async () => {
    expect(await fetchCachedArea(51.5, -0.1, { fetchImpl: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) })).toBeNull();
  });

  it('gives up waiting after maxWaitMs', async () => {
    const f = vi.fn().mockImplementation(async () => building());
    let slept = 0;
    const sleep = async (ms: number) => {
      slept += ms;
      await new Promise((r) => setTimeout(r, 2)); // let real time pass for the deadline check
    };
    expect(await fetchCachedArea(51.5, -0.1, { fetchImpl: f, sleep, pollMs: 1, maxWaitMs: 20 })).toBeNull();
    expect(slept).toBeGreaterThan(0);
  });
});
