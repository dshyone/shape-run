import type { Pt } from './geom';

export type Category = 'food' | 'animals' | 'objects';

export interface Shape {
  id: string;
  name: string;
  cat: Category;
  /** Ordered outline in a 0..100 box, y down. The first point is the route's start. */
  pts: Pt[];
}

const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n: number, ry?: number): Pt[] => {
  const o: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    o.push([cx + r * Math.cos(a), cy - (ry ?? r) * Math.sin(a)]);
  }
  return o;
};

/** Scale and centre an outline so it fills 96 of the 100 box. */
const norm = (pts: Pt[]): Pt[] => {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const s = 96 / Math.max(x1 - x0, y1 - y0);
  const ox = (100 - (x1 - x0) * s) / 2;
  const oy = (100 - (y1 - y0) * s) / 2;
  return pts.map(([x, y]) => [ox + (x - x0) * s, oy + (y - y0) * s] as Pt);
};

const snailPts = (): Pt[] => {
  const s: Pt[] = [[94, 82], [16, 82], [8, 72], [12, 62], [6, 44], [16, 60], [24, 70], [34, 76]];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const a = ((-90 + 720 * t) * Math.PI) / 180;
    const r = 32 - 26 * t;
    s.push([58 + r * Math.cos(a), 46 - r * Math.sin(a)]);
  }
  return s;
};

const heartPts = (): Pt[] => {
  const o: Pt[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = ((i / 40) * 2 * Math.PI);
    o.push([16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]);
  }
  return o;
};

const starPts = (): Pt[] => {
  const o: Pt[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = ((90 + i * 36) * Math.PI) / 180;
    const r = i % 2 ? 20 : 50;
    o.push([50 + r * Math.cos(a), 52 - r * Math.sin(a)]);
  }
  return o;
};

const RAW: Shape[] = [
  { id: 'pizza', name: 'Pizza', cat: 'food', pts: [[50, 96], ...arc(50, 42, 40, 157, 23, 14), [50, 96]] },
  { id: 'doughnut', name: 'Doughnut', cat: 'food', pts: [...arc(50, 50, 46, -90, 270, 24), [50, 68], ...arc(50, 50, 18, -90, -450, 14), [50, 96]] },
  { id: 'banana', name: 'Banana', cat: 'food', pts: [[6, 30], [2, 24], [6, 22], [10, 28], ...arc(50, 22, 46, 210, 330, 12), [96, 24], ...arc(50, 0, 50, 330, 210, 12), [6, 30]] },
  { id: 'icecream', name: 'Ice cream', cat: 'food', pts: [[50, 98], [28, 46], [22, 44], ...arc(50, 40, 28, 190, -10, 14), [78, 44], [72, 46], [50, 98]] },
  { id: 'cat', name: 'Cat', cat: 'animals', pts: [[50, 95], [22, 88], [10, 68], [12, 45], [18, 28], [14, 4], [36, 20], [50, 18], [64, 20], [86, 4], [82, 28], [88, 45], [90, 68], [78, 88], [50, 95]] },
  { id: 'fish', name: 'Fish', cat: 'animals', pts: [...arc(42, 50, 34, 0, 360, 22, 24), [96, 28], [90, 50], [96, 72], [76, 50]] },
  { id: 'snail', name: 'Snail', cat: 'animals', pts: snailPts() },
  { id: 'bird', name: 'Bird', cat: 'animals', pts: [[20, 60], [28, 40], [45, 30], [58, 32], [68, 22], [80, 22], [92, 30], [80, 34], [72, 40], [74, 58], [66, 72], [50, 80], [46, 94], [42, 80], [30, 78], [6, 84], [20, 60]] },
  { id: 'heart', name: 'Heart', cat: 'objects', pts: heartPts() },
  { id: 'star', name: 'Star', cat: 'objects', pts: starPts() },
  { id: 'teapot', name: 'Teapot', cat: 'objects', pts: [[24, 46], [36, 36], [44, 36], [46, 28], [54, 28], [56, 36], [64, 36], [76, 46], [88, 40], [94, 54], [80, 70], [74, 76], [50, 84], [26, 76], [20, 64], [12, 58], [4, 34], [10, 32], [22, 52], [24, 46]] },
  { id: 'rocket', name: 'Rocket', cat: 'objects', pts: [[50, 2], [64, 20], [68, 60], [84, 76], [82, 94], [66, 84], [60, 92], [40, 92], [34, 84], [18, 94], [16, 76], [32, 60], [36, 20], [50, 2]] },
];

export const SHAPES: Shape[] = RAW.map((s) => ({ ...s, pts: norm(s.pts) }));

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'food', label: 'Food' },
  { id: 'animals', label: 'Animals' },
  { id: 'objects', label: 'Objects' },
];

/** A shape placed on the map: centre (metres), rotation (degrees) and size (metres across). */
export interface Placement {
  cx: number;
  cy: number;
  rot: number;
  size: number;
}

/** World-space outline of a shape at the given placement. */
export function shapeAt(shape: Shape, cx: number, cy: number, rot: number, size: number): Pt[] {
  const k = size / 100;
  const c = Math.cos((rot * Math.PI) / 180);
  const s = Math.sin((rot * Math.PI) / 180);
  return shape.pts.map(([u, v]) => {
    const x = (u - 50) * k;
    const y = -(v - 50) * k;
    return [cx + x * c - y * s, cy + x * s + y * c] as Pt;
  });
}
