import { perim, resample, segDist, type Pt } from './geom';

/** Mean distance from each sampled point of A to the polyline B. */
const meanDistance = (A: Pt[], B: Pt[]): number => {
  const S = resample(A, Math.max(20, perim(A) / 300));
  let s = 0;
  for (const [x, y] of S) {
    let m = 1e9;
    for (let i = 1; i < B.length; i++) {
      const d = segDist(x, y, B[i - 1][0], B[i - 1][1], B[i][0], B[i][1]);
      if (d < m) m = d;
    }
    s += m;
  }
  return s / S.length;
};

/**
 * Shape match, 0..100: the symmetric mean distance between route and outline as a share of
 * 12% of the shape size, mapped so 0 m is 100% and 12% of size or more is 0%.
 */
export function matchScore(line: Pt[], pts: Pt[], size: number): number {
  const dev = (meanDistance(pts, line) + meanDistance(line, pts)) / 2;
  return Math.max(0, Math.min(100, Math.round(100 * (1 - dev / (size * 0.12)))));
}
