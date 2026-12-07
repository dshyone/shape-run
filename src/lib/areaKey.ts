// Shared by the browser, the Netlify functions and the prewarm script: no imports that need a bundler.
import type { BBox } from './overpass.ts';

/** Cell height in degrees of latitude: about 1.1 km. Cells are about the same size in metres everywhere. */
export const CELL_DEG = 0.01;
/** Radius of the graph built for a cell. */
export const CELL_RADIUS_KM = 2;

export interface AreaCell {
  /** stable id, e.g. "5145:-25" */
  key: string;
  /** centre of the cell, degrees */
  lat: number;
  lon: number;
}

/** Longitude width of a cell at a given latitude, so cells stay roughly square. */
const lonStep = (cellLat: number): number => CELL_DEG / Math.cos((cellLat * Math.PI) / 180);

/**
 * The grid cell a point falls in. Everyone in the same cell shares one cached street graph, so a
 * user is never more than about 0.8 km from the centre of the box built for them.
 */
export function areaCell(lat: number, lon: number): AreaCell {
  const latIdx = Math.round(lat / CELL_DEG);
  const cLat = latIdx * CELL_DEG;
  const step = lonStep(cLat);
  const lonIdx = Math.round(lon / step);
  return { key: `${latIdx}:${lonIdx}`, lat: +cLat.toFixed(6), lon: +(lonIdx * step).toFixed(6) };
}

/** The download box for a cell: `CELL_RADIUS_KM` around its centre. */
export function cellBbox(cell: AreaCell, radiusKm = CELL_RADIUS_KM): BBox {
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.cos((cell.lat * Math.PI) / 180));
  return [cell.lat - dLat, cell.lon - dLon, cell.lat + dLat, cell.lon + dLon];
}

/** True for coordinates the cache will build an area for (rejects NaN, the poles and out-of-range values). */
export const validPoint = (lat: number, lon: number): boolean =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 80 && Math.abs(lon) <= 180;
