#!/usr/bin/env node
// Fills the shared street cache for a list of cities, so the first real user in each gets an instant load.
// Run it after deploying (and after setting AREA_BUILD_TOKEN on the site):
//   node scripts/prewarm.mjs --site https://your-site.netlify.app [--cities scripts/cities.json] [--wait 180]
// Cells are built one at a time (about 30 s each) to stay inside Overpass's fair-use limits.
import { readFileSync } from 'node:fs';
import { areaCell } from '../src/lib/areaKey.ts';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
if (!args.site) { console.error('Pass --site https://your-site.netlify.app'); process.exit(1); }
const site = args.site.replace(/\/$/, '');
const maxWaitS = Number(args.wait || 180);
const cities = JSON.parse(readFileSync(args.cities || new URL('./cities.json', import.meta.url), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ok = 0;
for (const c of cities) {
  const cell = areaCell(c.lat, c.lon);
  const url = `${site}/api/area?lat=${cell.lat}&lon=${cell.lon}`;
  const t0 = Date.now();
  let result = 'timed out';
  while ((Date.now() - t0) / 1000 < maxWaitS) {
    const res = await fetch(url);
    if (res.status === 200 && (res.headers.get('content-type') || '').includes('gzip')) { result = `ready (${Math.round((await res.arrayBuffer()).byteLength / 1024)} KB)`; ok++; break; }
    if (res.status === 202) { await sleep(3000); continue; }
    result = `failed: ${res.status} ${(await res.text()).slice(0, 120)}`;
    break;
  }
  console.log(`${c.name.padEnd(26)} cell ${cell.key.padEnd(11)} ${result} after ${Math.round((Date.now() - t0) / 1000)} s`);
}
console.log(`${ok}/${cities.length} areas ready`);
process.exit(ok === cities.length ? 0 : 1);
