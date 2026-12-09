import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { abortable, isAbort } from '../src/lib/abort';
import { graphForLocation, NoStreetsError, type AreaPhase } from '../src/lib/area';
import { fetchCachedArea } from '../src/lib/areaApi';
import { autoFit } from '../src/lib/autofit';
import { fitSizeToTarget } from '../src/lib/fit';
import { decodeGraph, toLocal, type Graph, type RawGraph } from '../src/lib/graph';
import {
  SLOW_NOTICE_S, STAGES, VERY_SLOW_S, describeLoadError, detailText, formatElapsed, hidesOldRoute, hintText, showElapsed, stepStates, type LoadState,
} from '../src/lib/loadProgress';
import { SHAPES } from '../src/lib/shapes';
import { makeCity } from './fixtures';
import { buildGraph } from '../src/lib/buildGraph';
import { bboxAround } from '../src/lib/overpass';

describe('steps and wording', () => {
  it('lists three steps in order and marks done, active and pending correctly', () => {
    expect(STAGES.map((s) => s.id)).toEqual(['locate', 'streets', 'fit']);
    expect(stepStates('locate')).toEqual({ locate: 'active', streets: 'pending', fit: 'pending' });
    expect(stepStates('streets')).toEqual({ locate: 'done', streets: 'active', fit: 'pending' });
    expect(stepStates('fit')).toEqual({ locate: 'done', streets: 'done', fit: 'active' });
  });

  it('says what is happening in each phase of getting streets', () => {
    const phases: AreaPhase[] = ['device', 'server', 'server-building', 'download', 'build'];
    const lines = phases.map((p) => detailText('streets', p, null, 1));
    expect(new Set(lines).size).toBe(phases.length); // every phase has its own words
    expect(lines.every((l) => l.length > 10)).toBe(true);
    expect(detailText('streets', null, null, 1)).toMatch(/streets/i);
  });

  it('prompts for permission only after a wait, because the browser prompt may be unnoticed', () => {
    expect(detailText('locate', null, null, 1)).not.toMatch(/Allow/);
    expect(detailText('locate', null, null, SLOW_NOTICE_S)).toMatch(/Allow/);
  });

  it('shows the real search label in the final step', () => {
    expect(detailText('fit', null, 'Searching… 42%', 3)).toBe('Searching… 42%');
  });

  it('sets expectations for a slow new area, and admits when it is taking too long', () => {
    expect(hintText('streets', 'server-building', 1)).toBeNull();
    expect(hintText('streets', 'server-building', SLOW_NOTICE_S)).toMatch(/about a minute/);
    expect(hintText('streets', 'download', SLOW_NOTICE_S)).toMatch(/about a minute/);
    expect(hintText('streets', 'device', 30)).toBeNull(); // checking this device is instant: no "about a minute"
    expect(hintText('streets', 'server-building', VERY_SLOW_S)).toMatch(/longer than usual/);
    expect(hintText('streets', 'server-building', VERY_SLOW_S)).toMatch(/cancel/i);
    expect(hintText('locate', null, 30)).toBeNull();
    expect(hintText('fit', null, 30)).toBeNull();
  });

  it('formats elapsed time and only shows it once the wait is long enough to need a timer', () => {
    expect(formatElapsed(4.7)).toBe('4 s');
    expect(formatElapsed(65)).toBe('1 min 05 s');
    expect(formatElapsed(-3)).toBe('0 s');
    expect(showElapsed(2)).toBe(false);
    expect(showElapsed(3)).toBe(true);
  });

  it('hides the previous area on the map until the new one is ready to show', () => {
    const working = (stage: 'locate' | 'streets' | 'fit'): LoadState => ({ kind: 'working', stage, phase: null, startedAt: 0, fit: null, fitLabel: null });
    expect(hidesOldRoute(null)).toBe(false);
    expect(hidesOldRoute(working('locate'))).toBe(true);
    expect(hidesOldRoute(working('streets'))).toBe(true);
    expect(hidesOldRoute(working('fit'))).toBe(false); // the new area's first placement is shown while auto-fit runs
    expect(hidesOldRoute({ kind: 'error', title: '', message: '', canRetry: true })).toBe(false);
  });
});

describe('error messages say what happened and what to do', () => {
  it.each([
    [{ code: 1 }, /blocked/i, /settings/i, true],
    [{ code: 2 }, /find your location/i, /try again/i, true],
    [{ code: 3 }, /timed out/i, /try again/i, true],
    [new Error('overpass-api.de answered 429'), /couldn't load/i, /try again/i, true],
    [new NoStreetsError(), /no streets/i, /somewhere else/i, false],
  ])('%#', (err, title, message, canRetry) => {
    const d = describeLoadError(err);
    expect(d.title).toMatch(title);
    expect(d.message).toMatch(message);
    expect(d.canRetry).toBe(canRetry);
    expect(`${d.title} ${d.message}`).not.toMatch(/\b(429|406|502|503|undefined|\[object)/); // no codes or jargon leak through
  });
});

describe('cancelling', () => {
  it('recognises an abort and lets other errors through', () => {
    expect(isAbort(new DOMException('x', 'AbortError'))).toBe(true);
    expect(isAbort(new Error('x'))).toBe(false);
  });

  it('abortable() rejects at once when cancelled, and passes results and errors through otherwise', async () => {
    const c = new AbortController();
    const never = new Promise<number>(() => {});
    const p = abortable(never, c.signal);
    c.abort();
    await expect(p).rejects.toSatisfy(isAbort);
    await expect(abortable(Promise.resolve(7), new AbortController().signal)).resolves.toBe(7);
    await expect(abortable(Promise.reject(new Error('boom')), new AbortController().signal)).rejects.toThrow('boom');
    const already = new AbortController();
    already.abort();
    await expect(abortable(Promise.resolve(1), already.signal)).rejects.toSatisfy(isAbort);
  });

  it('stops waiting between server polls the moment Cancel is pressed', async () => {
    const c = new AbortController();
    const building = () => new Response(JSON.stringify({ state: 'building', retryAfterMs: 5000 }), { status: 202, headers: { 'content-type': 'application/json' } });
    const f = vi.fn().mockImplementation(async () => building());
    const sleep = () => new Promise<void>(() => {}); // a poll wait that would never end
    const p = fetchCachedArea(51.5, -0.1, { fetchImpl: f, sleep, signal: c.signal });
    await new Promise((r) => setTimeout(r, 20));
    c.abort();
    await expect(p).rejects.toSatisfy(isAbort);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('tells the caller when the server starts building an area', async () => {
    const building = () => new Response(JSON.stringify({ state: 'building', retryAfterMs: 1000 }), { status: 202, headers: { 'content-type': 'application/json' } });
    const ok = () => new Response(gzipSync(JSON.stringify({ o: [1, 2], s: 20000, n: [], e: [] })), { status: 200, headers: { 'content-type': 'application/gzip' } });
    const f = vi.fn().mockResolvedValueOnce(building()).mockResolvedValueOnce(ok());
    const onBuilding = vi.fn();
    await fetchCachedArea(51.5, -0.1, { fetchImpl: f, sleep: async () => {}, onBuilding });
    expect(onBuilding).toHaveBeenCalledTimes(1);
  });
});

describe('graphForLocation reports its phases', () => {
  const LONDON = { lat: 51.5074, lon: -0.1278 };
  const home = decodeGraph(buildGraph(makeCity(53.479, -2.237, 2, 120), 53.455, -2.275));

  it('goes device, server, then build when the shared cache has the area', async () => {
    const [S, W] = bboxAround(LONDON.lat, LONDON.lon);
    const raw = buildGraph(makeCity(LONDON.lat, LONDON.lon), S, W);
    const phases: AreaPhase[] = [];
    await graphForLocation(LONDON.lat, LONDON.lon, { home, serverImpl: async () => raw, fetchOsmImpl: vi.fn(), onPhase: (p) => phases.push(p) });
    expect(phases).toEqual(['device', 'server']);
  });

  it('goes device, server, server-building when the shared cache has to build it', async () => {
    const [S, W] = bboxAround(LONDON.lat, LONDON.lon);
    const raw = buildGraph(makeCity(LONDON.lat, LONDON.lon), S, W);
    const phases: AreaPhase[] = [];
    const serverImpl = async (_a: number, _b: number, o: { onBuilding?: () => void }) => {
      o.onBuilding?.();
      return raw;
    };
    await graphForLocation(LONDON.lat, LONDON.lon, { home, serverImpl, fetchOsmImpl: vi.fn(), onPhase: (p) => phases.push(p) });
    expect(phases).toEqual(['device', 'server', 'server-building']);
  });

  it('goes device, server, download, build when it falls back to the public map server', async () => {
    const phases: AreaPhase[] = [];
    await graphForLocation(LONDON.lat, LONDON.lon, {
      home,
      serverImpl: async () => null,
      fetchOsmImpl: async () => makeCity(LONDON.lat, LONDON.lon),
      onPhase: (p) => phases.push(p),
    });
    expect(phases).toEqual(['device', 'server', 'download', 'build']);
  });

  it('reports no phases for the built-in area, which needs no loading', async () => {
    const phases: AreaPhase[] = [];
    await graphForLocation(53.479, -2.237, { home, onPhase: (p) => phases.push(p) });
    expect(phases).toEqual([]);
  });

  it('stops with an AbortError when cancelled before, during or after the download', async () => {
    const c0 = new AbortController();
    c0.abort();
    await expect(graphForLocation(LONDON.lat, LONDON.lon, { home, signal: c0.signal, serverImpl: async () => null, fetchOsmImpl: vi.fn() })).rejects.toSatisfy(isAbort);

    const c1 = new AbortController();
    const fetchOsmImpl = vi.fn().mockImplementation(async () => {
      c1.abort(); // pressed Cancel while the download was in flight
      return makeCity(LONDON.lat, LONDON.lon);
    });
    await expect(graphForLocation(LONDON.lat, LONDON.lon, { home, signal: c1.signal, serverImpl: async () => null, fetchOsmImpl })).rejects.toSatisfy(isAbort);
  });
});

describe('auto-fit progress and cancel', () => {
  let G: Graph;
  let centre: [number, number];
  beforeAll(() => {
    G = decodeGraph(JSON.parse(gunzipSync(readFileSync('data/manchester-graph.json.gz')).toString()) as RawGraph);
    centre = toLocal(G, 53.479, -2.237);
  });
  const base = () => ({ cx: centre[0], cy: centre[1], rot: 0, size: fitSizeToTarget(SHAPES[0], 8) });

  it('reports a real, rising fraction from 0 to 1 and finishes with a result', async () => {
    const seen: number[] = [];
    const r = await autoFit({ G, shape: SHAPES[0], targetKm: 8, base: base(), upright: true, currentMatch: 70, onProgress: (_l, f) => f !== undefined && seen.push(f) });
    expect(r.kind).toBe('ok');
    expect(seen.length).toBeGreaterThan(5);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]); // never goes backwards
    expect(seen[0]).toBeGreaterThanOrEqual(0);
    expect(Math.max(...seen)).toBeLessThanOrEqual(1);
    expect(Math.max(...seen)).toBeGreaterThan(0.85);
  }, 60000);

  it('stops promptly and returns "cancelled" when aborted mid-search', async () => {
    const c = new AbortController();
    let calls = 0;
    const t0 = performance.now();
    const r = await autoFit({
      G, shape: SHAPES[0], targetKm: 8, base: base(), upright: false, currentMatch: 70, signal: c.signal,
      onProgress: () => { if (++calls === 3) c.abort(); },
    });
    expect(r).toEqual({ kind: 'cancelled' });
    expect(performance.now() - t0).toBeLessThan(3000); // far less than a full search
  }, 60000);

  it('returns "cancelled" at once if already aborted', async () => {
    const c = new AbortController();
    c.abort();
    const r = await autoFit({ G, shape: SHAPES[0], targetKm: 8, base: base(), upright: true, currentMatch: 70, signal: c.signal });
    expect(r).toEqual({ kind: 'cancelled' });
  }, 60000);
});
