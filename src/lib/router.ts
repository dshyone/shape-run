import type { Graph } from './graph';
import { segDist } from './geom';

/** Cost multiplier per road class: main roads are slightly avoided. */
export const MULT = [1.25, 1, 1.05];
const MAX_ITERATIONS = 40000;

type HeapItem = [number, number];

/**
 * A* between two junctions. Edge cost grows with the edge midpoint's distance from the straight
 * line a-b, so routes hug the target outline. Returns edge indices from s to t, or null.
 */
export function route(G: Graph, s: number, t: number, ax: number, ay: number, bx: number, by: number): number[] | null {
  const { nx, ny, E, adj } = G;
  const gS = new Map<number, number>([[s, 0]]);
  const prev = new Map<number, number>();
  const heap: HeapItem[] = [[Math.hypot(nx[s] - nx[t], ny[s] - ny[t]), s]];
  const closed = new Set<number>();
  let it = 0;

  const push = (v: HeapItem) => {
    heap.push(v);
    let i = heap.length - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): HeapItem => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };

  while (heap.length && it++ < MAX_ITERATIONS) {
    const [, u] = pop();
    if (u === t) break;
    if (closed.has(u)) continue;
    closed.add(u);
    const gu = gS.get(u)!;
    for (const ei of adj[u]) {
      const e = E[ei];
      const v = e.a === u ? e.b : e.a;
      if (closed.has(v)) continue;
      const dev = segDist(e.mx, e.my, ax, ay, bx, by);
      const g = gu + e.len * (MULT[e.c] + dev / 35);
      if (g < (gS.get(v) ?? Infinity)) {
        gS.set(v, g);
        prev.set(v, ei);
        push([g + Math.hypot(nx[v] - nx[t], ny[v] - ny[t]), v]);
      }
    }
  }
  if (!prev.has(t) && s !== t) return null;
  const path: number[] = [];
  let v = t;
  while (v !== s) {
    const ei = prev.get(v)!;
    path.push(ei);
    const e = E[ei];
    v = e.a === v ? e.b : e.a;
  }
  return path.reverse();
}
