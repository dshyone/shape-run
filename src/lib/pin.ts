import type { Pt } from './geom';

/** Auto-fit only keeps placements whose route starts within this many metres of the start pin. */
export const PIN_MAX_M = 150;
/** The acceptance target: a route should start within this many metres of the pin. */
export const PIN_TARGET_M = 50;
/** A route whose two ends are this close together is treated as a closed loop. */
const CLOSED_TOL_M = 25;

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export interface NearestOnLine {
  /** distance from the point to the line, metres */
  dist: number;
  /** index of the segment (line[index] to line[index + 1]) */
  index: number;
  /** the closest point on that segment */
  point: Pt;
}

/** Closest point of a polyline to p. */
export function nearestOnPolyline(p: Pt, line: Pt[]): NearestOnLine {
  let best: NearestOnLine = { dist: Infinity, index: 0, point: line[0] };
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i];
    const [bx, by] = line[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const L = dx * dx + dy * dy;
    let t = L ? ((p[0] - ax) * dx + (p[1] - ay) * dy) / L : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const q: Pt = [ax + t * dx, ay + t * dy];
    const d = dist(p, q);
    if (d < best.dist) best = { dist: d, index: i, point: q };
  }
  return best;
}

/** True when a route's start and finish are the same place (a loop), so it can be started anywhere on it. */
export const isClosedLoop = (line: Pt[]): boolean => line.length > 3 && dist(line[0], line[line.length - 1]) <= CLOSED_TOL_M;

/**
 * How far from the pin a route would start: for a loop, the distance to the nearest point of the route
 * (the loop can be started there); for a route that is not a loop, the distance to the nearer end.
 */
export function startDistance(line: Pt[], pin: Pt): number {
  if (line.length < 2) return line.length ? dist(pin, line[0]) : Infinity;
  if (isClosedLoop(line)) return nearestOnPolyline(pin, closeRing(line)).dist;
  return Math.min(dist(pin, line[0]), dist(pin, line[line.length - 1]));
}

/** The route's points as a ring: without a repeated closing point, then closed again for segment tests. */
function ringOf(line: Pt[]): Pt[] {
  return dist(line[0], line[line.length - 1]) < 1e-6 ? line.slice(0, -1) : line.slice();
}
const closeRing = (line: Pt[]): Pt[] => {
  const ring = ringOf(line);
  return [...ring, ring[0]];
};

export interface PinnedRoute {
  line: Pt[];
  /** distance from the pin to where the route now starts, metres */
  startDist: number;
  closed: boolean;
}

/**
 * Re-order a route so it starts and finishes at the point nearest the pin.
 *
 * - A loop is cut at the point of the route closest to the pin (a new vertex is added there if the
 *   closest point is mid-segment) and re-joined, so the length and the shape are unchanged.
 * - A route that is not a loop (the snail) cannot be re-cut, so it starts from whichever end is
 *   nearer the pin, reversed if needed.
 */
export function startAtPin(line: Pt[], pin: Pt): PinnedRoute {
  if (line.length < 2) return { line, startDist: line.length ? dist(pin, line[0]) : Infinity, closed: false };
  if (!isClosedLoop(line)) {
    const first = dist(pin, line[0]);
    const last = dist(pin, line[line.length - 1]);
    return last < first ? { line: [...line].reverse(), startDist: last, closed: false } : { line, startDist: first, closed: false };
  }
  const ring = ringOf(line);
  const n = ring.length;
  const near = nearestOnPolyline(pin, [...ring, ring[0]]);
  const out: Pt[] = [near.point];
  for (let k = 1; k <= n; k++) out.push(ring[(near.index + k) % n]);
  out.push(near.point);
  // drop zero-length steps (the cut landed exactly on a vertex)
  const clean = out.filter((p, i) => i === 0 || dist(p, out[i - 1]) > 1e-6);
  return { line: clean, startDist: near.dist, closed: true };
}

/**
 * Centre of a shape placed so that the outline point `uv` (in the shape's own 0..100 box) sits exactly on
 * `fixed` (metres), at the given rotation and size. Resizing about this point keeps it on the pin.
 */
export function centreForAnchor(uv: Pt, fixed: Pt, rot: number, size: number): Pt {
  const k = size / 100;
  const c = Math.cos((rot * Math.PI) / 180);
  const s = Math.sin((rot * Math.PI) / 180);
  const x = (uv[0] - 50) * k;
  const y = -(uv[1] - 50) * k;
  return [fixed[0] - (x * c - y * s), fixed[1] - (x * s + y * c)];
}

/** Where a shape is pinned: this outline point (shape units) stays on this world point (metres). */
export interface Anchor {
  uv: Pt;
  fixed: Pt;
}
