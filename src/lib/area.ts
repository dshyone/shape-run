import { buildGraph, type OsmResponse } from './buildGraph';
import { getCachedGraph, putCachedGraph, coversPoint } from './graphCache';
import { decodeGraph, type Graph, type RawGraph } from './graph';
import { fetchCachedArea } from './areaApi';
import { areaCell, cellBbox } from './areaKey';
import { fetchOsm, type BBox } from './overpass';

/** Bounding box of the bundled central-Manchester graph. */
export const MANCHESTER_BBOX: BBox = [53.455, -2.275, 53.495, -2.205];

/** The shape needs streets all around it: a point must sit this far inside an area to use it. */
export const EDGE_MARGIN_M = 1000;
/**
 * Download radius. Overpass time grows with area (measured on Bristol: about 46 s at 3 km and
 * 29 s at 2 km before the server-side filtering), and 2 km still holds an 8 km shape with room to
 * spare. Larger targets (about 12 km and up) can outgrow it.
 */
export const AREA_RADIUS_KM = 2;
/** Fewer junctions than this means OpenStreetMap has no usable street network here. */
const MIN_NODES = 200;

export type AreaSource = 'bundled' | 'cache' | 'server' | 'download';

/**
 * Where in getting an area's streets we are, so the app can tell the user what is happening:
 * `device` checking this device's saved areas, `server` asking the shared cache, `server-building` the cache is
 * building a new area, `download` downloading straight from the public map server, `build` turning the download
 * into a street graph.
 */
export type AreaPhase = 'device' | 'server' | 'server-building' | 'download' | 'build';

export interface Area {
  graph: Graph;
  source: AreaSource;
  bbox: BBox;
}

export class NoStreetsError extends Error {
  constructor() {
    super('No street data found near this point');
    this.name = 'NoStreetsError';
  }
}

export interface AreaOptions {
  /** the already-loaded bundled Manchester graph */
  home: Graph | null;
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
  radiusKm?: number;
  /** our shared cache (Netlify function); returns null when it can't help */
  serverImpl?: (lat: number, lon: number, o: { signal?: AbortSignal; onBuilding?: () => void }) => Promise<RawGraph | null>;
  /** called as the work moves from one phase to the next */
  onPhase?: (phase: AreaPhase) => void;
  fetchOsmImpl?: (bbox: BBox, o: { signal?: AbortSignal }) => Promise<OsmResponse>;
}

/**
 * Street graph for a point: the bundled Manchester one if it covers the point, else a cached
 * download, else a fresh download from Overpass (about 3 km around the point), which is cached.
 */
export async function graphForLocation(lat: number, lon: number, o: AreaOptions): Promise<Area> {
  if (o.home && coversPoint(MANCHESTER_BBOX, lat, lon, EDGE_MARGIN_M)) return { graph: o.home, source: 'bundled', bbox: MANCHESTER_BBOX };

  const aborted = () => {
    if (o.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  };
  aborted();
  o.onPhase?.('device');
  const cached = await getCachedGraph(lat, lon, EDGE_MARGIN_M);
  aborted();
  if (cached) return { graph: decodeGraph(cached.raw), source: 'cache', bbox: cached.bbox };

  // Everyone in the same ~1 km grid cell shares one graph, so a download here also helps the next person
  const cell = areaCell(lat, lon);
  const bbox = cellBbox(cell, o.radiusKm ?? AREA_RADIUS_KM);
  const first = 'Getting streets for your area…';
  o.onStatus?.(first);
  // public Overpass servers can take 30 s or more: show that it is working, and why it takes a while
  const t0 = Date.now();
  const ticker = setInterval(() => {
    const s = Math.round((Date.now() - t0) / 1000);
    o.onStatus?.(s < 6 ? first : `${first} ${s} s. New areas take a while the first time, then they're saved.`);
  }, 1000);
  let raw: RawGraph;
  let source: AreaSource;
  try {
    o.onPhase?.('server');
    const shared = await (o.serverImpl ?? fetchCachedArea)(lat, lon, { signal: o.signal, onBuilding: () => o.onPhase?.('server-building') });
    if (shared) {
      raw = shared;
      source = 'server';
    } else {
      o.onPhase?.('download');
      const osm = await (o.fetchOsmImpl ?? fetchOsm)(bbox, { signal: o.signal });
      clearInterval(ticker);
      o.onPhase?.('build');
      o.onStatus?.('Building the street map…');
      await new Promise((r) => setTimeout(r, 0)); // let the status paint before the heavy work
      raw = buildGraph(osm, bbox[0], bbox[1]);
      source = 'download';
    }
  } finally {
    clearInterval(ticker);
  }
  aborted();
  if (raw.n.length / 2 < MIN_NODES) throw new NoStreetsError();
  void putCachedGraph(bbox, raw);
  return { graph: decodeGraph(raw), source, bbox };
}
