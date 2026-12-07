import { toLatLon, type Graph } from './graph';
import type { Pt } from './geom';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** GPX 1.1 track (type "running") for a route in local metres. */
export function buildGpx(G: Graph, line: Pt[], shapeName: string, lenMetres: number): string {
  const name = esc(`Shape Run – ${shapeName} ${(lenMetres / 1000).toFixed(1)} km`);
  const pts = line
    .map(([x, y]) => {
      const [lat, lon] = toLatLon(G, x, y);
      return `      <trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"></trkpt>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Shape Run" xmlns="http://www.topografix.com/GPX/1/1">\n  <metadata><name>${name}</name></metadata>\n  <trk>\n    <name>${name}</name>\n    <type>running</type>\n    <trkseg>\n${pts}\n    </trkseg>\n  </trk>\n</gpx>\n`;
}

export const gpxFilename = (shapeId: string, lenMetres: number): string => `shape-run-${shapeId}-${(lenMetres / 1000).toFixed(1)}km.gpx`;

/** Save a .gpx file with a normal Blob download. */
export function downloadGpx(filename: string, xml: string): void {
  const url = URL.createObjectURL(new Blob([xml], { type: 'application/gpx+xml' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
