import { describe, expect, it, vi } from 'vitest';
import { graphForLocation, MANCHESTER_BBOX, NoStreetsError } from '../src/lib/area';
import { buildGraph } from '../src/lib/buildGraph';
import { fitDistance, fitSizeToTarget } from '../src/lib/fit';
import { coversPoint, findCovering, type CacheEntry } from '../src/lib/graphCache';
import { decodeGraph, toLocal } from '../src/lib/graph';
import { bboxAround, fetchOsm, overpassQuery, type BBox } from '../src/lib/overpass';
import { SHAPES } from '../src/lib/shapes';
import { makeCity } from './fixtures';

const LONDON = { lat: 51.5074, lon: -0.1278 };

describe('buildGraph', () => {
  const [S, W] = bboxAround(LONDON.lat, LONDON.lon);
  const raw = buildGraph(makeCity(LONDON.lat, LONDON.lon), S, W);
  const G = decodeGraph(raw);

  it('builds a graph with the expected format and origin', () => {
    expect(raw.o).toEqual([S, W]);
    expect(raw.s).toBe(20000);
    expect(G.nx.length).toBeGreaterThan(1000);
    expect(G.E.length).toBeGreaterThan(G.nx.length);
  });

  it('keeps main roads (0), streets (1) and paths (2) and drops service, sidewalk and private ways', () => {
    const classes = new Set(G.E.map((e) => e.c));
    expect(classes).toEqual(new Set([0, 1, 2]));
    // a grid of 120 m blocks: every edge is a block long (or a few merged ones), never a stray stub
    expect(Math.min(...G.E.map((e) => e.len))).toBeGreaterThan(90);
  });

  it('is routable: a shape snaps and fits a distance target', () => {
    const [cx, cy] = toLocal(G, LONDON.lat, LONDON.lon);
    const pizza = SHAPES[0];
    const r = fitDistance(G, pizza, 8, cx, cy, 0, fitSizeToTarget(pizza, 8));
    expect(r.line.length).toBeGreaterThan(20);
    expect(Math.abs(r.len - 8000) / 8000).toBeLessThan(0.1);
  });
});

describe('overpass', () => {
  it('makes a square of twice the radius around a point', () => {
    const [S, W, N, E] = bboxAround(LONDON.lat, LONDON.lon, 2);
    expect(((N - S) * 111.32).toFixed(1)).toBe('4.0');
    expect(((E - W) * 111.32 * Math.cos((LONDON.lat * Math.PI) / 180)).toFixed(1)).toBe('4.0');
    expect(S).toBeLessThan(LONDON.lat);
    expect(N).toBeGreaterThan(LONDON.lat);
  });

  it('asks only for the highway types the builder keeps', () => {
    const q = overpassQuery([1, 2, 3, 4]);
    expect(q).toContain('(1,2,3,4)');
    expect(q).toContain('residential');
    expect(q).toContain('footway');
    expect(q).not.toContain('motorway');
    expect(q).not.toContain('service');
  });

  it('filters out on the server what the builder would drop, and nothing else', () => {
    const q = overpassQuery([1, 2, 3, 4]);
    // paths are fetched without pavements, crossings and islands; every way without areas or indoor ways
    expect(q).toContain('["footway"!~"^(sidewalk|crossing|traffic_island)$"]');
    expect(q).toContain('["area"!="yes"]["indoor"!="yes"]');
    // roads are NOT narrowed by the footway tag (the builder only applies that to paths)
    const roads = q.split('way[').find((p) => p.includes('residential'))!;
    expect(roads).not.toContain('footway');
    // two statements in a union, then the node pass
    expect(q).toMatch(/\(way\[.*\);way\[.*\);\);out body;>;out skel qt;$/);
  });

  const bbox: BBox = [51, -1, 52, 0];
  const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;

  it('sends a plain GET with no custom headers', async () => {
    const f = vi.fn().mockResolvedValue(ok({ elements: [{ type: 'node', id: 1, lat: 0, lon: 0 }] }));
    await fetchOsm(bbox, { endpoints: ['https://a.test/api'], fetchImpl: f });
    const [url, init] = f.mock.calls[0];
    expect(url).toMatch(/^https:\/\/a\.test\/api\?data=/);
    expect(init.headers).toBeUndefined();
    expect(init.method).toBeUndefined();
  });

  it('falls back to the next server on an error status, a rejected request or a server-side timeout', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({}) } as Response)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(ok({ elements: [], remark: 'runtime error: Query timed out' }))
      .mockResolvedValueOnce(ok({ elements: [{ type: 'node', id: 1, lat: 0, lon: 0 }] }));
    const r = await fetchOsm(bbox, { endpoints: ['https://a.test', 'https://b.test', 'https://c.test', 'https://d.test'], fetchImpl: f });
    expect(r.elements).toHaveLength(1);
    expect(f).toHaveBeenCalledTimes(4);
  });

  it('reports the last failure when every server fails', async () => {
    const f = vi.fn().mockResolvedValue({ ok: false, status: 504, json: async () => ({}) } as Response);
    await expect(fetchOsm(bbox, { endpoints: ['https://a.test', 'https://b.test'], fetchImpl: f })).rejects.toThrow(/b\.test answered 504/);
  });
});

describe('graph cache lookup', () => {
  const bbox: BBox = [51.4, -0.2, 51.6, 0.0];
  const entry = (savedAt: number, b = bbox): CacheEntry => ({ id: String(savedAt), bbox: b, savedAt, raw: { o: [b[0], b[1]], s: 20000, n: [], e: [] } });

  it('only covers points with room to spare', () => {
    expect(coversPoint(bbox, 51.5, -0.1, 1500)).toBe(true);
    expect(coversPoint(bbox, 51.401, -0.1, 1500)).toBe(false); // 110 m from the south edge
    expect(coversPoint(bbox, 51.5, -0.001, 1500)).toBe(false);
    expect(coversPoint(bbox, 52, 0, 0)).toBe(false);
  });

  it('prefers the freshest covering entry and ignores stale ones', () => {
    const now = 100 * 24 * 3600 * 1000;
    const stale = entry(now - 40 * 24 * 3600 * 1000);
    const older = entry(now - 3 * 24 * 3600 * 1000);
    const newer = entry(now - 1000);
    expect(findCovering([stale, older, newer], 51.5, -0.1, 1500, now)).toBe(newer);
    expect(findCovering([stale], 51.5, -0.1, 1500, now)).toBeNull();
    expect(findCovering([newer], 53, -2, 1500, now)).toBeNull();
  });
});

describe('graphForLocation', () => {
  const home = decodeGraph(buildGraph(makeCity(53.479, -2.237, 2, 120), MANCHESTER_BBOX[0], MANCHESTER_BBOX[1]));

  it('reuses the bundled graph inside Manchester, with no download', async () => {
    const fetchOsmImpl = vi.fn();
    const a = await graphForLocation(53.479, -2.237, { home, fetchOsmImpl });
    expect(a.source).toBe('bundled');
    expect(a.graph).toBe(home);
    expect(fetchOsmImpl).not.toHaveBeenCalled();
  });

  it('downloads and builds a graph for another city, reporting progress', async () => {
    const fetchOsmImpl = vi.fn().mockResolvedValue(makeCity(LONDON.lat, LONDON.lon));
    const status: string[] = [];
    const a = await graphForLocation(LONDON.lat, LONDON.lon, { home, fetchOsmImpl, serverImpl: async () => null, onStatus: (s) => status.push(s) });
    expect(a.source).toBe('download');
    expect(fetchOsmImpl).toHaveBeenCalledTimes(1);
    const bbox = fetchOsmImpl.mock.calls[0][0] as BBox;
    expect(coversPoint(bbox, LONDON.lat, LONDON.lon, 1100)).toBe(true);
    expect(status).toEqual(['Getting streets for your area…', 'Building the street map…']);
    // the point sits inside the new graph, near its centre
    const [x, y] = toLocal(a.graph, LONDON.lat, LONDON.lon);
    expect(x).toBeGreaterThan(a.graph.bounds.minx);
    expect(x).toBeLessThan(a.graph.bounds.maxx);
    expect(y).toBeGreaterThan(a.graph.bounds.miny);
    expect(y).toBeLessThan(a.graph.bounds.maxy);
  });

  it('refuses an area with no streets', async () => {
    const empty = { elements: [{ type: 'node', id: 1, lat: 0, lon: 0 }] };
    await expect(graphForLocation(10, 10, { home, serverImpl: async () => null, fetchOsmImpl: async () => empty as never })).rejects.toBeInstanceOf(NoStreetsError);
  });

  it('passes download failures through', async () => {
    await expect(
      graphForLocation(10, 10, { home, serverImpl: async () => null, fetchOsmImpl: async () => Promise.reject(new Error('overpass-api.de answered 429')) }),
    ).rejects.toThrow(/429/);
  });

  it('uses the shared cache when it has the area, and never touches Overpass', async () => {
    const [S, W] = bboxAround(LONDON.lat, LONDON.lon);
    const raw = buildGraph(makeCity(LONDON.lat, LONDON.lon), S, W);
    const fetchOsmImpl = vi.fn();
    const serverImpl = vi.fn().mockResolvedValue(raw);
    const a = await graphForLocation(LONDON.lat, LONDON.lon, { home, serverImpl, fetchOsmImpl });
    expect(a.source).toBe('server');
    expect(fetchOsmImpl).not.toHaveBeenCalled();
    expect(a.graph.nx.length).toBe(raw.n.length / 2);
  });

  it('falls back to Overpass when the shared cache cannot help', async () => {
    const fetchOsmImpl = vi.fn().mockResolvedValue(makeCity(LONDON.lat, LONDON.lon));
    const a = await graphForLocation(LONDON.lat, LONDON.lon, { home, serverImpl: async () => null, fetchOsmImpl });
    expect(a.source).toBe('download');
    expect(fetchOsmImpl).toHaveBeenCalledTimes(1);
  });
});
