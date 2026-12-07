// GET /api/area?lat=..&lon=.. -> the street graph for the cell around a point.
//   200  gzip-compressed graph JSON (same format as data/manchester-graph.json.gz)
//   202  being built in the background, poll again after `retryAfterMs`
//   4xx/5xx  { error }, the app then falls back to downloading from Overpass itself
import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { handleAreaRequest } from '../../src/server/areaService.ts';

export default async (req: Request, _context: Context): Promise<Response> => {
  const token = process.env.AREA_BUILD_TOKEN;
  if (!token) return Response.json({ error: 'Area cache is not configured (AREA_BUILD_TOKEN is not set)' }, { status: 503 });
  const url = new URL(req.url);
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  const store = getStore('areas');
  const res = await handleAreaRequest(lat, lon, {
    store,
    startBuild: async (cell) => {
      const r = await fetch(new URL('/.netlify/functions/area-build-background', url), {
        method: 'POST',
        headers: { 'x-area-build-token': token, 'content-type': 'application/json' },
        body: JSON.stringify(cell),
      });
      if (!r.ok) throw new Error(`background function answered ${r.status}`);
    },
  });
  if (res.status === 200) {
    return new Response(res.body, { status: 200, headers: { 'content-type': 'application/gzip', 'cache-control': 'public, max-age=3600' } });
  }
  return Response.json(res.json, { status: res.status, headers: { 'cache-control': 'no-store' } });
};

export const config: Config = { path: '/api/area' };
