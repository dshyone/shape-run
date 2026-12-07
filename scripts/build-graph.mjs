#!/usr/bin/env node
// Builds a compact walking graph for one area from OpenStreetMap (Overpass API).
// Same filtering, simplification and encoding the prototype's Manchester graph was built with.
//
// Usage:
//   node scripts/build-graph.mjs --bbox 53.455,-2.275,53.495,-2.205 --out data/manchester-graph.json.gz
//   node scripts/build-graph.mjs --center 53.479,-2.237 --radius 3 --out data/area.json.gz
//
// Output (gzipped JSON), see HANDOFF.md "Graph format":
//   { o:[lat0,lon0], s:20000, n:[dx,dy,...], e:[[da,db,class,dx,dy,...], ...] }
import { gzipSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
// One implementation for the app and this script (Node runs the TypeScript directly; needs Node 22.18+).
import { buildGraph } from '../src/lib/buildGraph.ts';
import { OVERPASS_ENDPOINTS, overpassQuery } from '../src/lib/overpass.ts';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
let S, W, N, E;
if (args.bbox) [S, W, N, E] = args.bbox.split(',').map(Number);
else if (args.center) {
  const [lat, lon] = args.center.split(',').map(Number), r = Number(args.radius || 3);
  const dLat = r / 111.32, dLon = r / (111.32 * Math.cos(lat * Math.PI / 180));
  [S, W, N, E] = [lat - dLat, lon - dLon, lat + dLat, lon + dLon];
} else { console.error('Pass --bbox S,W,N,E or --center lat,lon [--radius km]'); process.exit(1); }
const out = args.out || 'data/graph.json.gz';
const endpoint = args.endpoint || OVERPASS_ENDPOINTS[0];

// overpass-api.de answered 406 to a POST without browser headers; a GET with the query in the URL worked.
const q = overpassQuery([S, W, N, E]);
console.error('Fetching OSM ways…');
const res = await fetch(`${endpoint}?data=${encodeURIComponent(q)}`, { headers: { 'User-Agent': 'shape-run-graph-builder', Accept: 'application/json' } });
if (!res.ok) { console.error('Overpass error', res.status, (await res.text()).slice(0, 300)); process.exit(1); }
const j = await res.json();

const g = buildGraph(j, S, W);
const json = JSON.stringify(g);
mkdirSync(dirname(out), { recursive: true });
const gz = gzipSync(json, { level: 9 });
writeFileSync(out, gz);
console.error(`nodes ${g.n.length / 2}, edges ${g.e.length}, json ${json.length} B, gz ${gz.length} B -> ${out}`);
