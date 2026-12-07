import type { Graph } from './graph';
import { perim } from './geom';
import { matchScore } from './score';
import { centreForAnchor, type Anchor } from './pin';
import { shapeAt, type Shape } from './shapes';
import { snapPts, type Snap } from './snap';

export interface Fit extends Snap {
  /** shape size in metres that produced this route */
  size: number;
  match: number;
  cx: number;
  cy: number;
  rot: number;
}

/** First guess at shape size: outline perimeter is the target distance / 1.15 (street detour). */
export function fitSizeToTarget(shape: Shape, targetKm: number): number {
  const p = perim(shapeAt(shape, 0, 0, 0, 100));
  return (100 * ((targetKm * 1000) / 1.15)) / p;
}

/**
 * Resize a placement until the snapped route is within 3% of the target distance (up to 9 snaps,
 * bisecting size), keeping the closest result.
 *
 * With an `anchor`, the shape is resized about that outline point instead of its centre, so a point of
 * the outline stays on the start pin while the size changes (cx and cy then follow the size).
 */
export function fitDistance(G: Graph, shape: Shape, targetKm: number, cx: number, cy: number, rot: number, size0: number, anchor?: Anchor): Fit {
  const want = targetKm * 1000;
  let size = size0;
  let best: (Snap & { size: number; cx: number; cy: number }) | null = null;
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < 9; i++) {
    const [x, y] = anchor ? centreForAnchor(anchor.uv, anchor.fixed, rot, size) : [cx, cy];
    const r = { ...snapPts(G, shapeAt(shape, x, y, rot, size)), size, cx: x, cy: y };
    if (!best || Math.abs(r.len - want) < Math.abs(best.len - want)) best = r;
    if (Math.abs(r.len - want) / want < 0.03) break;
    if (r.len < want) lo = size;
    else hi = size;
    size = lo && hi ? (lo + hi) / 2 : size * Math.max(0.7, Math.min(1.4, want / r.len));
  }
  const b = best!;
  const match = matchScore(b.line, shapeAt(shape, b.cx, b.cy, rot, b.size), b.size);
  return { ...b, match, rot };
}
