import type { OsmResponse } from '../src/lib/buildGraph';

/**
 * A synthetic Overpass reply: a square street grid (residential ways, one main road, one footpath
 * per direction) centred on (lat, lon), plus some ways the builder must ignore.
 */
export function makeCity(lat: number, lon: number, halfKm = 3, stepM = 120): OsmResponse {
  const dLat = stepM / 111320;
  const dLon = stepM / (111320 * Math.cos((lat * Math.PI) / 180));
  const n = Math.floor((halfKm * 1000) / stepM);
  const els: OsmResponse['elements'] = [];
  let id = 1;
  const nid: Record<string, number> = {};
  for (let i = -n; i <= n; i++)
    for (let j = -n; j <= n; j++) {
      nid[`${i},${j}`] = id;
      els.push({ type: 'node', id: id++, lat: lat + i * dLat, lon: lon + j * dLon } as never);
    }
  let wid = 1e7;
  const highway = (k: number) => (k % 11 === 0 ? 'primary' : k % 7 === 0 ? 'footway' : 'residential');
  for (let i = -n; i <= n; i++)
    els.push({ type: 'way', id: wid++, nodes: Array.from({ length: 2 * n + 1 }, (_, c) => nid[`${i},${c - n}`]), tags: { highway: highway(i + n) } } as never);
  for (let j = -n; j <= n; j++)
    els.push({ type: 'way', id: wid++, nodes: Array.from({ length: 2 * n + 1 }, (_, c) => nid[`${c - n},${j}`]), tags: { highway: highway(j + n) } } as never);
  // things the builder must skip
  els.push({ type: 'way', id: wid++, nodes: [nid['0,0'], nid['0,1']], tags: { highway: 'service' } } as never);
  els.push({ type: 'way', id: wid++, nodes: [nid['1,0'], nid['1,1']], tags: { highway: 'footway', footway: 'sidewalk' } } as never);
  els.push({ type: 'way', id: wid++, nodes: [nid['2,0'], nid['2,1']], tags: { highway: 'residential', access: 'private' } } as never);
  return { elements: els };
}
