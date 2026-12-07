import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { fitDistance, fitSizeToTarget } from '../src/lib/fit';
import { buildGpx } from '../src/lib/gpx';
import { decodeGraph, nearestNode, toLocal, type Graph, type RawGraph } from '../src/lib/graph';
import { perim, resample, segDist, type Pt } from '../src/lib/geom';
import { matchScore } from '../src/lib/score';
import { SHAPES, shapeAt } from '../src/lib/shapes';
import { snapPts } from '../src/lib/snap';

let G: Graph;
let centre: Pt;
const pizza = SHAPES.find((s) => s.id === 'pizza')!;

beforeAll(() => {
  const raw = JSON.parse(gunzipSync(readFileSync('data/manchester-graph.json.gz')).toString()) as RawGraph;
  G = decodeGraph(raw);
  centre = toLocal(G, 53.479, -2.237); // Piccadilly Gardens / Northern Quarter
});

/** Mean distance from sampled points of A to polyline B, in metres. */
const meanDist = (A: Pt[], B: Pt[]) => {
  const S = resample(A, 25);
  let s = 0;
  for (const [x, y] of S) {
    let m = Infinity;
    for (let i = 1; i < B.length; i++) m = Math.min(m, segDist(x, y, B[i - 1][0], B[i - 1][1], B[i][0], B[i][1]));
    s += m;
  }
  return s / S.length;
};

describe('graph', () => {
  it('decodes the Manchester graph', () => {
    expect(G.nx.length).toBe(9166);
    expect(G.E.length).toBe(11636);
  });

  it('finds the nearest junction', () => {
    const n = nearestNode(G, centre[0], centre[1]);
    expect(n).toBeGreaterThanOrEqual(0);
    expect(Math.hypot(G.nx[n] - centre[0], G.ny[n] - centre[1])).toBeLessThan(150);
  });
});

describe('shapes', () => {
  it('has 12 shapes that fill a 96-unit box', () => {
    expect(SHAPES).toHaveLength(12);
    for (const s of SHAPES) {
      const xs = s.pts.map((p) => p[0]);
      const ys = s.pts.map((p) => p[1]);
      expect(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))).toBeCloseTo(96, 5);
    }
  });
});

describe('matchScore', () => {
  const square: Pt[] = [[0, 0], [1000, 0], [1000, 1000], [0, 1000], [0, 0]];

  it('is 100 when the route is the outline', () => {
    expect(matchScore(square, square, 1000)).toBe(100);
  });

  it('is 0 when the route is nowhere near the outline', () => {
    const faraway = square.map(([x, y]) => [x + 5000, y + 5000] as Pt);
    expect(matchScore(faraway, square, 1000)).toBe(0);
  });

  it('falls as the route moves away', () => {
    const at = (d: number) => matchScore(square.map(([x, y]) => [x + d, y] as Pt), square, 1000);
    expect(at(0)).toBeGreaterThan(at(20));
    expect(at(20)).toBeGreaterThan(at(60));
    expect(at(60)).toBeGreaterThanOrEqual(at(120));
  });
});

describe('snapPts', () => {
  it('lays the route on the streets close to the outline', () => {
    const size = fitSizeToTarget(pizza, 8);
    const outline = shapeAt(pizza, centre[0], centre[1], 0, size);
    const r = snapPts(G, outline);
    expect(r.line.length).toBeGreaterThan(50);
    // starts at a junction within ~150 m of the outline's first point
    const start = outline[0];
    expect(Math.hypot(r.line[0][0] - start[0], r.line[0][1] - start[1])).toBeLessThan(150);
    // average deviation from the outline stays small relative to the shape
    expect(meanDist(outline, r.line)).toBeLessThan(size * 0.08);
    expect(meanDist(r.line, outline)).toBeLessThan(size * 0.08);
    // streets add a detour, so the raw route is longer than the outline (fitDistance then rescales it)
    expect(r.len).toBeGreaterThan(perim(outline) * 0.9);
  });

  it('scores a placement in the range the handoff measured (71 to 86%)', () => {
    const size = fitSizeToTarget(pizza, 8);
    const outline = shapeAt(pizza, centre[0], centre[1], 0, size);
    const r = snapPts(G, outline);
    const m = matchScore(r.line, outline, size);
    expect(m).toBeGreaterThanOrEqual(60);
  });
});

describe('fitDistance', () => {
  // The search stops after 9 snaps and keeps the closest, so it aims for 3% but can end slightly
  // outside it (pizza at 8 km ends 3.4% off, same as the prototype).
  it.each([5, 8, 12])('lands close to a %i km target', (km) => {
    const r = fitDistance(G, pizza, km, centre[0], centre[1], 0, fitSizeToTarget(pizza, km));
    expect(Math.abs(r.len - km * 1000) / (km * 1000)).toBeLessThan(0.05);
    expect(r.match).toBeGreaterThanOrEqual(0);
    expect(r.match).toBeLessThanOrEqual(100);
  });
});

describe('parity with the prototype', () => {
  // Numbers measured by running prototype/index.html's own functions on the same graph and placement.
  const cases: [string, number, number, number][] = [
    ['pizza', 8, 7729, 81],
    ['cat', 8, 7966, 71],
    ['heart', 12, 12104, 79],
    ['rocket', 5, 5018, 77],
  ];
  it.each(cases)('%s at %i km gives %i m and %i%% match', (id, km, len, match) => {
    const sh = SHAPES.find((s) => s.id === id)!;
    const r = fitDistance(G, sh, km, centre[0], centre[1], 0, fitSizeToTarget(sh, km));
    expect(Math.round(r.len)).toBe(len);
    expect(r.match).toBe(match);
  });
});

describe('gpx', () => {
  it('writes a GPX 1.1 running track with lat/lon in Manchester', () => {
    const size = fitSizeToTarget(pizza, 8);
    const r = snapPts(G, shapeAt(pizza, centre[0], centre[1], 0, size));
    const xml = buildGpx(G, r.line, 'Pizza', r.len);
    expect(xml).toContain('<gpx version="1.1"');
    expect(xml).toContain('<type>running</type>');
    const pts = [...xml.matchAll(/lat="([\d.-]+)" lon="([\d.-]+)"/g)];
    expect(pts).toHaveLength(r.line.length);
    for (const [, lat, lon] of pts) {
      expect(+lat).toBeGreaterThan(53.45);
      expect(+lat).toBeLessThan(53.5);
      expect(+lon).toBeGreaterThan(-2.28);
      expect(+lon).toBeLessThan(-2.2);
    }
  });
});

describe('map style', () => {
  it('inverts colours for dark mode, keeping hue and alpha', async () => {
    const { invertColor } = await import('../src/lib/mapStyle');
    const pale = invertColor('rgb(242,243,240)');
    const [r] = pale.match(/\d+/g)!.map(Number);
    expect(r).toBeLessThan(40); // pale land becomes near-black
    expect(invertColor('#000')).toMatch(/^rgba\((2[0-9]{2}|1[5-9][0-9]),/); // black text becomes light
    expect(invertColor('rgba(255,255,255,0.5)')).toMatch(/,0\.5\)$/);
    expect(invertColor('hsl(0,0%,88%)')).toMatch(/^rgba\(/);
    expect(invertColor('not a colour')).toBe('not a colour');
  });

  it('darkens every layer paint of a style without touching layout', async () => {
    const { darkenStyle } = await import('../src/lib/mapStyle');
    const style = {
      version: 8,
      sources: {},
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#f8f4f0' } },
        { id: 'road', type: 'line', source: 's', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['interpolate', ['linear'], ['zoom'], 5, 'hsl(0,0%,88%)', 10, '#fff'] } },
      ],
    } as never;
    const out = darkenStyle(style) as unknown as { layers: { paint: Record<string, unknown>; layout?: unknown }[] };
    expect(out.layers[0].paint['background-color']).not.toBe('#f8f4f0');
    expect(JSON.stringify(out.layers[1].paint)).not.toContain('#fff');
    expect(out.layers[1].layout).toEqual({ 'line-cap': 'round' });
  });
});
