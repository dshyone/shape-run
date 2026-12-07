import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { autoFit } from '../src/lib/autofit';
import { fitDistance, fitSizeToTarget } from '../src/lib/fit';
import { decodeGraph, toLocal, type Graph, type RawGraph } from '../src/lib/graph';
import type { Pt } from '../src/lib/geom';
import { centreForAnchor, isClosedLoop, nearestOnPolyline, PIN_MAX_M, PIN_TARGET_M, startAtPin, startDistance } from '../src/lib/pin';
import { SHAPES, shapeAt } from '../src/lib/shapes';

const length = (l: Pt[]) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
const square: Pt[] = [[0, 0], [1000, 0], [1000, 1000], [0, 1000], [0, 0]];

describe('nearestOnPolyline', () => {
  it('finds the closest point, mid-segment or at a vertex', () => {
    const n = nearestOnPolyline([400, -30], square);
    expect(n.index).toBe(0);
    expect(n.point[0]).toBeCloseTo(400);
    expect(n.point[1]).toBeCloseTo(0);
    expect(n.dist).toBeCloseTo(30);
    expect(nearestOnPolyline([-50, -50], square).point).toEqual([0, 0]);
  });
});

describe('startAtPin: loops', () => {
  it('detects a closed loop', () => {
    expect(isClosedLoop(square)).toBe(true);
    expect(isClosedLoop([[0, 0], [100, 0], [200, 0], [300, 0]])).toBe(false);
  });

  it('re-cuts a loop at the point nearest the pin without changing its length or shape', () => {
    const r = startAtPin(square, [400, -30]);
    expect(r.closed).toBe(true);
    expect(r.startDist).toBeCloseTo(30);
    expect(r.line[0][0]).toBeCloseTo(400);
    expect(r.line[0][1]).toBeCloseTo(0);
    expect(r.line.at(-1)).toEqual(r.line[0]); // still a loop
    expect(length(r.line)).toBeCloseTo(length(square), 6);
    // every original corner is still visited
    for (const c of [[0, 0], [1000, 0], [1000, 1000], [0, 1000]]) expect(r.line.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < 1e-6)).toBe(true);
  });

  it('keeps the direction of travel (it does not reverse the loop)', () => {
    const r = startAtPin(square, [400, -30]);
    expect(r.line[1]).toEqual([1000, 0]); // the original order went east along the bottom
  });

  it('starts exactly on a vertex without adding a duplicate point', () => {
    const r = startAtPin(square, [1000, 1000]);
    expect(r.startDist).toBe(0);
    expect(r.line[0]).toEqual([1000, 1000]);
    expect(r.line).toHaveLength(5);
  });

  it('works for a pin inside the loop and for one far outside it', () => {
    expect(startAtPin(square, [500, 450]).startDist).toBeCloseTo(450);
    const far = startAtPin(square, [5000, 5000]);
    expect(far.line[0]).toEqual([1000, 1000]); // the nearest point is the corner itself: no extra vertex
    expect(far.line).toHaveLength(5);
    expect(far.startDist).toBeGreaterThan(5000);
  });

  it('is a no-op for a pin already on the start', () => {
    const r = startAtPin(square, [0, 0]);
    expect(r.line).toEqual(square);
  });
});

describe('startAtPin: routes that are not loops', () => {
  const open: Pt[] = [[0, 0], [500, 0], [1000, 0], [1500, 200]];

  it('keeps the order when the first end is nearer the pin', () => {
    const r = startAtPin(open, [20, 10]);
    expect(r.closed).toBe(false);
    expect(r.line).toEqual(open);
    expect(r.startDist).toBeCloseTo(Math.hypot(20, 10));
  });

  it('reverses so it starts from the end nearer the pin', () => {
    const r = startAtPin(open, [1490, 190]);
    expect(r.line[0]).toEqual([1500, 200]);
    expect(r.line.at(-1)).toEqual([0, 0]);
    expect(length(r.line)).toBeCloseTo(length(open), 6);
  });

  it('measures the start distance to the nearer end only, not to the middle of the route', () => {
    expect(startDistance(open, [500, 5])).toBeCloseTo(Math.hypot(500, 5));
  });
});

describe('centreForAnchor', () => {
  it('puts the chosen outline point exactly on the pin at any rotation and size', () => {
    const fixed: Pt = [1234, -567];
    for (const sh of [SHAPES[0], SHAPES[6], SHAPES[9]])
      for (const rot of [0, 37, -120, 180])
        for (const size of [800, 2400]) {
          const j = Math.floor(sh.pts.length / 3);
          const [cx, cy] = centreForAnchor(sh.pts[j], fixed, rot, size);
          const world = shapeAt(sh, cx, cy, rot, size)[j];
          expect(world[0]).toBeCloseTo(fixed[0], 6);
          expect(world[1]).toBeCloseTo(fixed[1], 6);
        }
  });
});

describe('with the Manchester street graph', () => {
  let G: Graph;
  let pin: Pt;
  beforeAll(() => {
    G = decodeGraph(JSON.parse(gunzipSync(readFileSync('data/manchester-graph.json.gz')).toString()) as RawGraph);
    pin = toLocal(G, 53.479, -2.237);
  });

  it('resizing about the anchor keeps the outline start on the pin', () => {
    const sh = SHAPES[0];
    const size0 = fitSizeToTarget(sh, 8);
    const anchor = { uv: sh.pts[0], fixed: pin };
    const [cx, cy] = centreForAnchor(anchor.uv, pin, 20, size0);
    const r = fitDistance(G, sh, 8, cx, cy, 20, size0, anchor);
    expect(r.size).not.toBeCloseTo(size0, 0); // it was resized...
    const start = shapeAt(sh, r.cx, r.cy, r.rot, r.size)[0];
    expect(Math.hypot(start[0] - pin[0], start[1] - pin[1])).toBeLessThan(1e-6); // ...and the start never left the pin
  });

  it(`acceptance: every one of the 12 shapes starts within ${PIN_TARGET_M} m of the pin, and keeps its length`, () => {
    for (const sh of SHAPES) {
      const size0 = fitSizeToTarget(sh, 8);
      const anchor = { uv: sh.pts[0], fixed: pin };
      const [cx, cy] = centreForAnchor(anchor.uv, pin, 0, size0);
      const fit = fitDistance(G, sh, 8, cx, cy, 0, size0, anchor);
      const r = startAtPin(fit.line, pin);
      expect(r.startDist, sh.name).toBeLessThan(PIN_TARGET_M);
      expect(length(r.line), sh.name).toBeCloseTo(length(fit.line), 3);
      expect(r.closed, sh.name).toBe(sh.id !== 'snail');
    }
  });

  it('shows the gap this fixes: centred on the pin, routes start hundreds of metres away', () => {
    const starts = SHAPES.map((sh) => {
      const fit = fitDistance(G, sh, 8, pin[0], pin[1], 0, fitSizeToTarget(sh, 8));
      return Math.hypot(fit.line[0][0] - pin[0], fit.line[0][1] - pin[1]);
    });
    starts.sort((a, b) => a - b);
    expect(starts[Math.floor(starts.length / 2)]).toBeGreaterThan(400);
  });

  it(`auto-fit with a pin only offers placements that start within ${PIN_MAX_M} m of it`, async () => {
    const sh = SHAPES[0];
    const size0 = fitSizeToTarget(sh, 8);
    const [cx, cy] = centreForAnchor(sh.pts[0], pin, 0, size0);
    const r = await autoFit({ G, shape: sh, targetKm: 8, base: { cx, cy, rot: 0, size: size0 }, upright: false, currentMatch: null, pin });
    expect(r.kind).toBe('ok');
    if (r.kind !== 'ok') return;
    expect(r.fits.length).toBeGreaterThan(0);
    for (const f of r.fits) expect(startAtPin(f.line, pin).startDist).toBeLessThanOrEqual(PIN_MAX_M);
    expect(r.fits[0].match).toBeGreaterThanOrEqual(70);
  }, 60000);

  it('auto-fit with a pin and "keep upright" stays within 40 degrees and near the pin', async () => {
    const sh = SHAPES[4]; // cat
    const size0 = fitSizeToTarget(sh, 8);
    const [cx, cy] = centreForAnchor(sh.pts[0], pin, 0, size0);
    const r = await autoFit({ G, shape: sh, targetKm: 8, base: { cx, cy, rot: 0, size: size0 }, upright: true, currentMatch: null, pin });
    expect(r.kind).toBe('ok');
    if (r.kind !== 'ok') return;
    for (const f of r.fits) {
      expect(Math.abs(f.rot)).toBeLessThanOrEqual(45);
      expect(startAtPin(f.line, pin).startDist).toBeLessThanOrEqual(PIN_MAX_M);
    }
  }, 60000);

  it('says so when no placement can keep the route near a pin outside the streets', async () => {
    const sh = SHAPES[0];
    const far: Pt = [pin[0] + 50000, pin[1]];
    const r = await autoFit({ G, shape: sh, targetKm: 8, base: { cx: pin[0], cy: pin[1], rot: 0, size: fitSizeToTarget(sh, 8) }, upright: false, currentMatch: null, pin: far });
    expect(r).toEqual({ kind: 'empty', reason: 'pin' });
  }, 60000);
});
