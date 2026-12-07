import { nearestNode, type Graph } from './graph';
import { perim, resample, type Pt } from './geom';
import { route } from './router';

export interface Snap {
  line: Pt[];
  /** route length in metres */
  len: number;
}

/** Waypoint spacing along the outline: perimeter / 70, clamped to 90..220 m. */
export const waypointStep = (perimeter: number): number => Math.max(90, Math.min(220, perimeter / 70));

/**
 * Snap one outline (world points, metres) onto the street graph: resample it, move each waypoint to
 * its nearest junction, route between consecutive junctions, then cancel immediate reversals
 * (out-and-back spurs).
 */
export function snapPts(G: Graph, pts: Pt[]): Snap {
  const step = waypointStep(perim(pts));
  const wp = resample(pts, step);
  const { nx, ny, E } = G;
  const nodes: number[] = [];
  for (const [x, y] of wp) {
    const n = nearestNode(G, x, y);
    if (n >= 0 && nodes[nodes.length - 1] !== n) nodes.push(n);
  }
  const walk: number[] = [];
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1];
    const b = nodes[i];
    const p = route(G, a, b, nx[a], ny[a], nx[b], ny[b]);
    if (!p) continue;
    for (const ei of p) {
      if (walk.length && walk[walk.length - 1] === ei) walk.pop();
      else walk.push(ei);
    }
  }
  let cur = nodes[0];
  const line: Pt[] = [[nx[cur], ny[cur]]];
  let len = 0;
  for (const ei of walk) {
    const e = E[ei];
    const g = e.g;
    if (e.a === cur) {
      for (let j = 2; j < g.length; j += 2) line.push([g[j], g[j + 1]]);
      cur = e.b;
    } else {
      for (let j = g.length - 4; j >= 0; j -= 2) line.push([g[j], g[j + 1]]);
      cur = e.a;
    }
    len += e.len;
  }
  return { line, len };
}
