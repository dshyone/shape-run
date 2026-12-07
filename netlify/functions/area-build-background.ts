// Background function (the "-background" suffix gives it up to 15 minutes): downloads one cell from
// Overpass, builds the graph and stores it. Called only by area.ts, which proves itself with a shared token.
import { getStore } from '@netlify/blobs';
import type { Context } from '@netlify/functions';
import { areaCell, validPoint } from '../../src/lib/areaKey.ts';
import { fetchOsm } from '../../src/lib/overpass.ts';
import { buildArea } from '../../src/server/areaService.ts';

export default async (req: Request, _context: Context): Promise<void> => {
  const token = process.env.AREA_BUILD_TOKEN;
  if (!token || req.headers.get('x-area-build-token') !== token) return;
  const body = (await req.json().catch(() => null)) as { lat?: number; lon?: number } | null;
  if (!body || !validPoint(Number(body.lat), Number(body.lon))) return;
  // rebuild the cell from the point rather than trusting a key from the caller
  const cell = areaCell(Number(body.lat), Number(body.lon));
  // Overpass asks automated clients to identify themselves: say who we are and how to reach the owner
  const contact = process.env.AREA_CONTACT || process.env.URL || 'shape-run';
  const result = await buildArea(cell, {
    store: getStore('areas'),
    fetchOsm: (bbox) => fetchOsm(bbox, { headers: { 'User-Agent': `shape-run-area-cache (${contact})` }, timeoutMs: 120000 }),
  });
  if (!result.ok) console.error(`area ${cell.key} failed: ${result.error}`);
};
