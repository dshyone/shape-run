import type { Bounds } from './geom';

export const MLAT = 111320;

/** On-disk format, see HANDOFF.md. */
export interface RawGraph {
  o: [number, number];
  s: number;
  n: number[];
  e: number[][];
}

export interface Edge {
  a: number;
  b: number;
  /** 0 main road, 1 street, 2 footpath/cycleway/track */
  c: number;
  /** flat [x, y, x, y, ...] geometry in metres, from node a to node b */
  g: number[];
  len: number;
  mx: number;
  my: number;
}

export interface Graph {
  /** [lat0, lon0], the projection origin */
  o: [number, number];
  mlon: number;
  nx: Float64Array;
  ny: Float64Array;
  E: Edge[];
  adj: number[][];
  grid: Map<string, number[]>;
  C: number;
  bounds: Bounds;
}

export function decodeGraph(d: RawGraph): Graph {
  const o = d.o;
  const mlon = MLAT * Math.cos((o[0] * Math.PI) / 180);
  const k = 1 / d.s;
  const nx = new Float64Array(d.n.length / 2);
  const ny = new Float64Array(d.n.length / 2);
  let x = 0, y = 0;
  for (let i = 0; i < nx.length; i++) {
    x += d.n[2 * i];
    y += d.n[2 * i + 1];
    nx[i] = x * k * mlon;
    ny[i] = y * k * MLAT;
  }
  const E: Edge[] = [];
  const adj: number[][] = Array.from({ length: nx.length }, () => []);
  let pa = 0;
  for (const r of d.e) {
    const a = pa + r[0];
    pa = a;
    const b = a + r[1];
    const c = r[2];
    const g: number[] = [nx[a], ny[a]];
    let lx = Math.round(nx[a] / (k * mlon));
    let ly = Math.round(ny[a] / (k * MLAT));
    for (let i = 3; i < r.length; i += 2) {
      lx += r[i];
      ly += r[i + 1];
      g.push(lx * k * mlon, ly * k * MLAT);
    }
    g.push(nx[b], ny[b]);
    let len = 0;
    for (let i = 2; i < g.length; i += 2) len += Math.hypot(g[i] - g[i - 2], g[i + 1] - g[i - 1]);
    const ei = E.length;
    E.push({ a, b, c, g, len, mx: (nx[a] + nx[b]) / 2, my: (ny[a] + ny[b]) / 2 });
    adj[a].push(ei);
    adj[b].push(ei);
  }
  let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
  for (let i = 0; i < nx.length; i++) {
    minx = Math.min(minx, nx[i]);
    maxx = Math.max(maxx, nx[i]);
    miny = Math.min(miny, ny[i]);
    maxy = Math.max(maxy, ny[i]);
  }
  // spatial hash of junctions for nearest-node lookups
  const C = 80;
  const grid = new Map<string, number[]>();
  for (let i = 0; i < nx.length; i++) {
    if (!adj[i].length) continue;
    const key = Math.floor(nx[i] / C) + ',' + Math.floor(ny[i] / C);
    let a = grid.get(key);
    if (!a) grid.set(key, (a = []));
    a.push(i);
  }
  return { o, mlon, nx, ny, E, adj, grid, C, bounds: { minx, miny, maxx, maxy } };
}

/** Parse graph JSON that is either gzip-compressed or plain text. */
export async function parseRawGraph(bytes: Uint8Array): Promise<RawGraph> {
  const gz = bytes[0] === 0x1f && bytes[1] === 0x8b;
  let text: string;
  if (gz) {
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
    text = await new Response(stream).text();
  } else {
    text = new TextDecoder().decode(bytes);
  }
  return JSON.parse(text) as RawGraph;
}

export async function parseGraphBytes(bytes: Uint8Array): Promise<Graph> {
  return decodeGraph(await parseRawGraph(bytes));
}

export async function loadGraph(url: string): Promise<Graph> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
  return parseGraphBytes(new Uint8Array(await res.arrayBuffer()));
}

/** Nearest junction to (x, y) in metres, or -1 if none within range. */
export function nearestNode(G: Graph, x: number, y: number): number {
  const { C, grid, nx, ny } = G;
  const cx = Math.floor(x / C);
  const cy = Math.floor(y / C);
  let best = -1;
  let bd = 1e18;
  for (let r = 0; r < 12; r++) {
    for (let i = cx - r; i <= cx + r; i++) {
      for (let j = cy - r; j <= cy + r; j++) {
        if (r && Math.abs(i - cx) < r && Math.abs(j - cy) < r) continue;
        const a = grid.get(i + ',' + j);
        if (!a) continue;
        for (const n of a) {
          const d = (nx[n] - x) ** 2 + (ny[n] - y) ** 2;
          if (d < bd) {
            bd = d;
            best = n;
          }
        }
      }
    }
    if (best >= 0 && Math.sqrt(bd) < r * C) break;
  }
  return best;
}

/** lat/lon to local metres around the graph origin. */
export const toLocal = (G: Graph, lat: number, lon: number): [number, number] => [(lon - G.o[1]) * G.mlon, (lat - G.o[0]) * MLAT];
/** local metres to [lat, lon]. */
export const toLatLon = (G: Graph, x: number, y: number): [number, number] => [G.o[0] + y / MLAT, G.o[1] + x / G.mlon];
