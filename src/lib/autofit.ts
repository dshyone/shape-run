import type { Graph } from './graph';
import { normRot, type Pt } from './geom';
import { fitDistance, type Fit } from './fit';
import { centreForAnchor, PIN_MAX_M, startDistance, type Anchor } from './pin';
import { matchScore } from './score';
import { shapeAt, type Placement, type Shape } from './shapes';
import { snapPts } from './snap';

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** True when every point is at least `m` metres inside the graph's coverage box. */
export function inBounds(G: Graph, pts: Pt[], m = 150): boolean {
  const b = G.bounds;
  return pts.every(([x, y]) => x > b.minx + m && x < b.maxx - m && y > b.miny + m && y < b.maxy - m);
}

interface Cand {
  cx: number;
  cy: number;
  rot: number;
}

/** Score points lost per metre between the pin and where the route would start. */
const PIN_PENALTY_PER_M = 0.05;

/** Points spread evenly along a shape's outline (in shape units), used to slide the outline onto a pin. */
function outlineAnchors(shape: Shape, count: number): Pt[] {
  const pts = shape.pts;
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const out: Pt[] = [];
  const step = total / count;
  let target = 0;
  let run = 0;
  for (let i = 1; i < pts.length && out.length < count; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const L = Math.hypot(x1 - x0, y1 - y0);
    while (target <= run + L && out.length < count) {
      const t = L ? (target - run) / L : 0;
      out.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
      target += step;
    }
    run += L;
  }
  return out;
}
interface Scored extends Cand {
  score: number;
}

export type AutoFitResult =
  | { kind: 'cancelled' }
  | { kind: 'empty'; reason: 'bounds' | 'pin' }
  | { kind: 'ok'; fits: Fit[]; before: number; tried: number; secs: number };

export interface AutoFitOptions {
  G: Graph;
  shape: Shape;
  targetKm: number;
  base: Placement;
  /** keep within 40 degrees of the current rotation */
  upright: boolean;
  /** current shape match, if a route is showing */
  currentMatch: number | null;
  /**
   * The start pin, in metres. When set, only placements whose route starts within PIN_MAX_M of it are kept,
   * and the search slides points of the outline onto the pin instead of searching a grid around the shape.
   */
  pin?: Pt | null;
  /** label for the current step, and how far through the whole search it is (0 to 1) */
  onProgress?: (label: string, fraction?: number) => void;
  /** abort the search; it then resolves with { kind: 'cancelled' } */
  signal?: AbortSignal;
}

/**
 * Search nearby placements for the one whose route looks most like the shape.
 * Coarse pass (1 snap per placement) -> keep 5 diverse picks -> polish each -> fit distance -> top 3.
 */
export async function autoFit(o: AutoFitOptions): Promise<AutoFitResult> {
  const { G, shape, targetKm, base, upright, onProgress, signal } = o;
  const pin = o.pin ?? null;
  const t0 = performance.now();
  const before = o.currentMatch ?? fitDistance(G, shape, targetKm, base.cx, base.cy, base.rot, base.size).match;
  const want = targetKm * 1000;
  const step = base.size * (upright ? 0.07 : 0.12);

  const turns = upright ? [0, -10, 10, -20, 20, -30, 30, -40, 40] : Array.from({ length: 24 }, (_, i) => i * 15);
  const cands: Cand[] = [];
  if (pin) {
    // with a pin: slide each of several outline points onto it, at every angle
    for (const dr of turns)
      for (const uv of outlineAnchors(shape, upright ? 48 : 24)) {
        const rot = base.rot + dr;
        const [cx, cy] = centreForAnchor(uv, pin, rot, base.size);
        cands.push({ cx, cy, rot });
      }
  } else {
    for (const dr of turns)
      for (let i = -3; i <= 3; i++)
        for (let j = -3; j <= 3; j++) cands.push({ cx: base.cx + i * step, cy: base.cy + j * step, rot: base.rot + dr });
  }

  const scoreOf = (c: Cand): number | null => {
    const pts = shapeAt(shape, c.cx, c.cy, c.rot, base.size);
    if (!inBounds(G, pts)) return null;
    const r = snapPts(G, pts);
    const m = matchScore(r.line, pts, base.size);
    const off = Math.abs(r.len - want) / want;
    let score = m - 60 * Math.max(0, off - 0.2);
    if (pin) {
      const d = startDistance(r.line, pin);
      if (d > PIN_MAX_M) return null; // the route would start too far from the pin
      score -= PIN_PENALTY_PER_M * d;
    }
    return score;
  };

  // coarse pass
  const scored: Scored[] = [];
  let tried = 0;
  for (let k = 0; k < cands.length; k++) {
    const c = cands[k];
    const sc = scoreOf(c);
    if (sc !== null) {
      tried++;
      scored.push({ ...c, score: sc });
    }
    if (k % 12 === 11) {
      // the coarse pass is most of the work, so it fills the first 80% of the bar
      onProgress?.(`Searching… ${Math.round((100 * (k + 1)) / cands.length)}%`, (0.8 * (k + 1)) / cands.length);
      await tick();
      if (signal?.aborted) return { kind: 'cancelled' };
    }
  }
  if (!scored.length) return { kind: 'empty', reason: pin ? 'pin' : 'bounds' };

  scored.sort((a, b) => b.score - a.score);
  const angGap = (a: number, b: number) => Math.abs(normRot(a - b));
  const picks: Scored[] = [];
  for (const s of scored) {
    if (picks.every((p) => angGap(p.rot, s.rot) >= 20 || Math.hypot(p.cx - s.cx, p.cy - s.cy) > step * 2.5)) picks.push(s);
    if (picks.length === 5) break;
  }

  // polish: nudge each pick by half a step and a few degrees
  onProgress?.('Polishing…', 0.85);
  await tick();
  if (signal?.aborted) return { kind: 'cancelled' };
  const fine = upright ? [-5, 0, 5] : [-7, 0, 7];
  for (const p of picks) {
    let best = p;
    for (const dr of fine)
      for (const i of [-0.5, 0, 0.5])
        for (const j of [-0.5, 0, 0.5]) {
          if (!dr && !i && !j) continue;
          if (upright && angGap(p.rot + dr, base.rot) > 40) continue;
          const c = { cx: p.cx + i * step, cy: p.cy + j * step, rot: p.rot + dr };
          const sc = scoreOf(c);
          if (sc === null) continue;
          tried++;
          if (sc > best.score) best = { ...c, score: sc };
        }
    Object.assign(p, best);
    await tick();
    if (signal?.aborted) return { kind: 'cancelled' };
  }

  // fine pass: fit the distance for the best few, then keep the top three
  onProgress?.('Finishing…', 0.92);
  await tick();
  if (signal?.aborted) return { kind: 'cancelled' };
  const opts: Fit[] = [];
  for (const p of picks) {
    let anchor: Anchor | undefined;
    if (pin) {
      // resize about the outline vertex nearest the pin, so the route keeps starting there
      const world = shapeAt(shape, p.cx, p.cy, p.rot, base.size);
      let j = 0;
      for (let k = 1; k < world.length; k++) if (Math.hypot(world[k][0] - pin[0], world[k][1] - pin[1]) < Math.hypot(world[j][0] - pin[0], world[j][1] - pin[1])) j = k;
      anchor = { uv: shape.pts[j], fixed: world[j] };
    }
    const fit = fitDistance(G, shape, targetKm, p.cx, p.cy, p.rot, base.size, anchor);
    if (!pin || startDistance(fit.line, pin) <= PIN_MAX_M) opts.push(fit);
    await tick();
    if (signal?.aborted) return { kind: 'cancelled' };
  }
  if (!opts.length) return { kind: 'empty', reason: 'pin' };
  opts.sort((a, b) => b.match - a.match);
  return { kind: 'ok', fits: opts.slice(0, 3), before, tried, secs: (performance.now() - t0) / 1000 };
}
