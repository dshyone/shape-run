export type Pt = [number, number];

/** Distance from point p to segment a-b. */
export const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number): number => {
  const dx = bx - ax;
  const dy = by - ay;
  const L = dx * dx + dy * dy;
  let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};

export const perim = (p: Pt[]): number => {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return l;
};

/** Points every `step` metres along a polyline, always keeping the first and last point. */
export function resample(p: Pt[], step: number): Pt[] {
  const out: Pt[] = [p[0]];
  let carry = 0;
  for (let i = 1; i < p.length; i++) {
    const [x0, y0] = p[i - 1];
    const [x1, y1] = p[i];
    const L = Math.hypot(x1 - x0, y1 - y0);
    let d = step - carry;
    while (d < L) {
      out.push([x0 + ((x1 - x0) * d) / L, y0 + ((y1 - y0) * d) / L]);
      d += step;
    }
    carry = L - (d - step);
  }
  out.push(p[p.length - 1]);
  return out;
}

/** Wrap a rotation to -180..180 and round to whole degrees. */
export const normRot = (r: number): number => Math.round((((r + 180) % 360) + 360) % 360 - 180);

export interface Bounds {
  minx: number;
  miny: number;
  maxx: number;
  maxy: number;
}

export function boundsOf(pts: Pt[]): Bounds {
  let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
  for (const [x, y] of pts) {
    minx = Math.min(minx, x);
    maxx = Math.max(maxx, x);
    miny = Math.min(miny, y);
    maxy = Math.max(maxy, y);
  }
  return { minx, miny, maxx, maxy };
}
