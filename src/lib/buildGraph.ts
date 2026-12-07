// Builds the compact walking graph from an OpenStreetMap (Overpass) response.
// Shared by the browser ("Use my location") and scripts/build-graph.mjs, so both always agree.
// Keep this file free of non-erasable TypeScript syntax (enums, parameter properties): Node runs it directly.
import type { RawGraph } from './graph';

export interface OsmNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
}
export interface OsmWay {
  type: 'way';
  id: number;
  nodes: number[];
  tags?: Record<string, string>;
}
export interface OsmResponse {
  elements: (OsmNode | OsmWay | { type: string })[];
}

type LL = [number, number];
interface Way {
  n: number[];
  c: number;
}
interface PEdge {
  a: number;
  b: number;
  c: number;
  p: LL[];
}

/** Highway values the graph keeps, by class. Also used to narrow the Overpass query server-side. */
export const MAIN_HIGHWAYS = ['primary', 'secondary', 'primary_link', 'secondary_link', 'trunk', 'trunk_link'];
export const STREET_HIGHWAYS = ['tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'pedestrian'];
export const PATH_HIGHWAYS = ['footway', 'path', 'cycleway', 'track', 'bridleway'];

/**
 * Same filtering, simplification and encoding the prototype's Manchester graph was built with.
 * S, W = south and west edge of the bbox (the projection origin).
 */
export function buildGraph(j: OsmResponse, S: number, W: number): RawGraph {
  const nodes = new Map<number, LL>();
  const ways: Way[] = [];
  // class 0 = main road, 1 = street, 2 = path (affects routing cost and drawing)
  const MAIN = new Set(MAIN_HIGHWAYS);
  const STREET = new Set(STREET_HIGHWAYS);
  const PATH = new Set(PATH_HIGHWAYS);
  for (const e of j.elements) if (e.type === 'node') nodes.set((e as OsmNode).id, [(e as OsmNode).lat, (e as OsmNode).lon]);
  for (const el of j.elements) {
    if (el.type !== 'way') continue;
    const e = el as OsmWay;
    const t = e.tags || {};
    const h = t.highway;
    let c: number;
    if (MAIN.has(h)) c = 0;
    else if (STREET.has(h)) c = 1;
    else if (PATH.has(h)) c = 2;
    else continue;
    if (h.startsWith('trunk') && !t.sidewalk && !t['sidewalk:both']) continue;
    if (t.area === 'yes' || t.indoor === 'yes') continue;
    if (/^(no|private)$/.test(t.foot || '')) continue;
    if (/^(private|no)$/.test(t.access || '') && !/^(yes|designated|permissive)$/.test(t.foot || '')) continue;
    if (c === 2 && /^(sidewalk|crossing|traffic_island)$/.test(t.footway || '')) continue; // pavements duplicate their road
    if (t.tunnel === 'yes' && c === 2) continue;
    ways.push({ n: e.nodes.filter((id) => nodes.has(id)), c });
  }
  // junctions = nodes used by 2+ ways or at a way's end
  const use = new Map<number, number>();
  for (const w of ways) w.n.forEach((id, i) => use.set(id, (use.get(id) || 0) + (i === 0 || i === w.n.length - 1 ? 2 : 1)));
  const isJ = (id: number) => use.get(id)! > 1;
  const mlat = 111320;
  const mlon = 111320 * Math.cos((S * Math.PI) / 180);
  function dp(pts: LL[], tol: number): LL[] {
    // Douglas-Peucker in metres
    if (pts.length < 3) return pts;
    const a = pts[0];
    const b = pts[pts.length - 1];
    let md = 0;
    let mi = 0;
    const ax = a[1] * mlon, ay = a[0] * mlat, bx = b[1] * mlon, by = b[0] * mlat;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    for (let i = 1; i < pts.length - 1; i++) {
      const px = pts[i][1] * mlon, py = pts[i][0] * mlat;
      let tt = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
      tt = Math.max(0, Math.min(1, tt));
      const d = Math.hypot(px - ax - tt * dx, py - ay - tt * dy);
      if (d > md) {
        md = d;
        mi = i;
      }
    }
    if (md <= tol) return [a, b];
    return dp(pts.slice(0, mi + 1), tol).slice(0, -1).concat(dp(pts.slice(mi), tol));
  }
  const jidx = new Map<number, number>();
  const jl: number[] = [];
  const getJ = (id: number) => {
    if (!jidx.has(id)) {
      jidx.set(id, jl.length);
      jl.push(id);
    }
    return jidx.get(id)!;
  };
  let edges: PEdge[] = [];
  for (const w of ways) {
    let start = 0;
    for (let i = 1; i < w.n.length; i++) {
      if (isJ(w.n[i]) || i === w.n.length - 1) {
        const seg = w.n.slice(start, i + 1);
        if (seg.length >= 2 && !(seg.length === 2 && seg[0] === seg[1])) {
          const pts = dp(seg.map((id) => nodes.get(id)!), 5);
          edges.push({ a: getJ(seg[0]), b: getJ(seg[seg.length - 1]), c: w.c, p: pts.slice(1, -1) });
        }
        start = i;
      }
    }
  }
  // contract degree-2 junctions between edges of the same class
  const adj: number[][] = jl.map(() => []);
  edges.forEach((e, i) => {
    adj[e.a].push(i);
    adj[e.b].push(i);
  });
  const dead = new Uint8Array(edges.length + jl.length * 2);
  const P = (v: number) => nodes.get(jl[v])!;
  for (let v = 0; v < jl.length; v++) {
    const live = adj[v].filter((i) => !dead[i]);
    if (live.length !== 2) continue;
    const [i1, i2] = live;
    if (i1 === i2) continue;
    const e1 = edges[i1], e2 = edges[i2];
    if (e1.c !== e2.c) continue;
    const p1 = e1.b === v ? e1.p : [...e1.p].reverse();
    const o1 = e1.b === v ? e1.a : e1.b;
    const p2 = e2.a === v ? e2.p : [...e2.p].reverse();
    const o2 = e2.a === v ? e2.b : e2.a;
    if (o1 === o2 && o1 === v) continue;
    const ne: PEdge = { a: o1, b: o2, c: e1.c, p: dp([P(o1), ...p1, P(v), ...p2, P(o2)], 5).slice(1, -1) };
    dead[i1] = 1;
    dead[i2] = 1;
    edges.push(ne);
    const ni = edges.length - 1;
    adj[o1] = adj[o1].map((x) => (x === i1 || x === i2 ? ni : x));
    if (o2 !== o1) adj[o2] = adj[o2].map((x) => (x === i1 || x === i2 ? ni : x));
    adj[v] = [];
  }
  edges = edges.filter((e, i) => !dead[i] && e.a !== e.b);
  // keep the largest connected component
  const adj2: number[][] = jl.map(() => []);
  edges.forEach((e, i) => {
    adj2[e.a].push(i);
    adj2[e.b].push(i);
  });
  const comp = new Int32Array(jl.length).fill(-1);
  let best = -1;
  let bestSize = 0;
  let cid = 0;
  for (let s = 0; s < jl.length; s++) {
    if (comp[s] >= 0 || !adj2[s].length) continue;
    let size = 0;
    const st = [s];
    comp[s] = cid;
    while (st.length) {
      const v = st.pop()!;
      size++;
      for (const ei of adj2[v]) {
        const e = edges[ei];
        const u = e.a === v ? e.b : e.a;
        if (comp[u] < 0) {
          comp[u] = cid;
          st.push(u);
        }
      }
    }
    if (size > bestSize) {
      bestSize = size;
      best = cid;
    }
    cid++;
  }
  const keep: number[] = [];
  const remap = new Int32Array(jl.length).fill(-1);
  jl.forEach((id, i) => {
    if (comp[i] === best) {
      remap[i] = keep.length;
      keep.push(id);
    }
  });
  // encode: coordinates quantised to 1/20000 degree (~5 m), delta-coded
  const scale = 2e4;
  const q = (v: number) => Math.round(v * scale);
  const Nn: number[] = [];
  let px = 0, py = 0;
  for (const id of keep) {
    const [la, lo] = nodes.get(id)!;
    const x = q(lo - W), y = q(la - S);
    Nn.push(x - px, y - py);
    px = x;
    py = y;
  }
  const Ee: number[][] = [];
  let pa = 0;
  for (const e of edges) {
    if (comp[e.a] !== best) continue;
    const a = remap[e.a], b = remap[e.b];
    const [la, lo] = nodes.get(keep[a])!;
    let lx = q(lo - W), ly = q(la - S);
    const r = [a - pa, b - a, e.c];
    pa = a;
    for (const [pla, plo] of e.p) {
      const x = q(plo - W), y = q(pla - S);
      if (x === lx && y === ly) continue;
      r.push(x - lx, y - ly);
      lx = x;
      ly = y;
    }
    Ee.push(r);
  }
  return { o: [S, W], s: scale, n: Nn, e: Ee };
}
