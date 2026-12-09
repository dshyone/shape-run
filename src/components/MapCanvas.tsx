import { Map as MLMap, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { FeatureCollection } from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { boundsOf, type Pt } from '../lib/geom';
import { toLatLon, toLocal, type Graph } from '../lib/graph';
import { loadMapStyles } from '../lib/mapStyle';
import { cssVar, isDarkTheme, useThemeTick } from './useTheme';

interface Props {
  graph: Graph | null;
  /** target outline in local metres */
  shapePts: Pt[];
  /** shape centre (move handle) in local metres */
  center: Pt;
  route: Pt[] | null;
  /** where we are loading streets for (degrees): the map flies there and shows a pulsing dot while the card is up */
  focus: { lat: number; lon: number } | null;
  /** hide the previous area's shape and route: they mean nothing until the new area is ready */
  loading: boolean;
  /** the loading / error card, drawn over the map */
  children?: ReactNode;
  /** where the user is (from "Use my location"), in local metres */
  pin: Pt | null;
  busy: boolean;
  /** bump to re-centre the map on the shape */
  fitKey: number;
  /** a tap on the map (not a drag): set the start pin, in local metres */
  onSetPin: (x: number, y: number) => void;
  onShapeDrag: (cx: number, cy: number) => void;
  onShapeDragEnd: (cx: number, cy: number) => void;
}

// Bundle MapLibre's worker as its own file; its default lookup breaks under Vite.
setWorkerUrl(workerUrl);

const START_VIEW = { center: [-2.237, 53.479] as [number, number], zoom: 12 };
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

const line = (coords: [number, number][]): FeatureCollection => ({
  type: 'FeatureCollection',
  features: coords.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }] : [],
});

/** Add the overlay sources and layers. Called on every style load, because a style swap wipes them. */
function installOverlays(map: MLMap) {
  for (const id of ['coverage', 'outline', 'route', 'handle']) map.addSource(id, { type: 'geojson', data: EMPTY });
  map.addLayer({ id: 'coverage', type: 'line', source: 'coverage', paint: { 'line-color': cssVar('--muted'), 'line-opacity': 0.5, 'line-width': 1, 'line-dasharray': [4, 6] } });
  map.addLayer({ id: 'route-glow', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': cssVar('--route'), 'line-opacity': 0.22, 'line-width': 14 } });
  map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': cssVar('--route'), 'line-width': 4.5 } });
  map.addLayer({ id: 'outline', type: 'line', source: 'outline', layout: { 'line-join': 'round' }, paint: { 'line-color': cssVar('--ink'), 'line-width': 2, 'line-dasharray': [3.5, 3] } });
  map.addLayer({ id: 'handle', type: 'circle', source: 'handle', paint: { 'circle-radius': 5, 'circle-color': cssVar('--ink'), 'circle-opacity': 0.85 } });
}

/** Real map (MapLibre GL + OpenFreeMap tiles) with the target outline and snapped route as layers on top. */
export function MapCanvas(props: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const pinRef = useRef<Marker | null>(null);
  const focusRef = useRef<Marker | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [hintHidden, setHintHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const theme = useThemeTick();

  /** Push the current outline, route, handle and coverage box into the map sources. */
  const pushData = useCallback(() => {
    const map = mapRef.current;
    if (!map || !map.getSource('route')) return;
    const { graph: G, shapePts, center, route, loading } = propsRef.current;
    for (const id of ['coverage', 'route-glow', 'route', 'outline', 'handle']) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', loading ? 'none' : 'visible');
    }
    const ll = (p: Pt): [number, number] => {
      const [lat, lon] = toLatLon(G!, p[0], p[1]);
      return [lon, lat];
    };
    const set = (id: string, data: FeatureCollection) => (map.getSource(id) as GeoJSONSource).setData(data);
    if (!G) {
      for (const id of ['coverage', 'outline', 'route', 'handle']) set(id, EMPTY);
      markerRef.current?.remove();
      return;
    }
    const b = G.bounds;
    set('coverage', line([ll([b.minx, b.miny]), ll([b.maxx, b.miny]), ll([b.maxx, b.maxy]), ll([b.minx, b.maxy]), ll([b.minx, b.miny])]));
    set('outline', line(shapePts.map(ll)));
    set('route', line(route ? route.map(ll) : []));
    set('handle', { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: ll(center) } }] });
    map.setPaintProperty('outline', 'line-opacity', route ? 0.75 : 1);
    const you = pinRef.current;
    if (you) {
      if (propsRef.current.pin && !loading) you.setLngLat(ll(propsRef.current.pin)).addTo(map);
      else you.remove();
    }
    const marker = markerRef.current;
    if (marker) {
      if (route && !loading) marker.setLngLat(ll(route[0])).addTo(map);
      else marker.remove();
    }
  }, []);

  const fitView = useCallback((animate: boolean) => {
    const map = mapRef.current;
    const { graph: G, shapePts } = propsRef.current;
    if (!map || !G) return;
    const { minx, miny, maxx, maxy } = boundsOf(shapePts);
    const [lat0, lon0] = toLatLon(G, minx, miny);
    const [lat1, lon1] = toLatLon(G, maxx, maxy);
    map.fitBounds([[lon0, lat0], [lon1, lat1]], { padding: { top: 48, left: 48, right: 64, bottom: 80 }, maxZoom: 17, duration: animate ? 400 : 0 });
  }, []);

  // create the map once the style is available
  useEffect(() => {
    let cancelled = false;
    let map: MLMap | null = null;
    loadMapStyles()
      .then(({ light, dark }) => {
        if (cancelled || !boxRef.current) return;
        const m = new MLMap({
          container: boxRef.current,
          style: isDarkTheme() ? dark : light,
          center: START_VIEW.center,
          zoom: START_VIEW.zoom,
          minZoom: 8,
          maxZoom: 19,
          dragRotate: false,
          pitchWithRotate: false,
          // keep the credit expanded: OpenMapTiles asks for it to be visibly shown, and OpenStreetMap's guidelines allow collapsing it
          // only if it started visible, so never collapse it at all
          attributionControl: { compact: false },
        });
        map = m;
        m.touchZoomRotate.disableRotation();
        m.keyboard.disableRotation();
        mapRef.current = m;

        const el = document.createElement('div');
        el.className = 'start-pin';
        el.innerHTML = '<i></i><span>Start</span>';
        markerRef.current = new Marker({ element: el, anchor: 'left', offset: [-8, 0] });
        const you = document.createElement('div');
        you.className = 'you-pin';
        you.setAttribute('aria-label', 'Start pin');
        you.innerHTML = '<i></i>';
        pinRef.current = new Marker({ element: you });
        const here = document.createElement('div');
        here.className = 'focus-pin';
        here.setAttribute('aria-hidden', 'true');
        here.innerHTML = '<i></i>';
        focusRef.current = new Marker({ element: here });

        m.on('style.load', () => {
          installOverlays(m);
          pushData();
        });
        m.doubleClickZoom.disable(); // a tap sets the start pin, so double-tap must not zoom
        m.on('click', (e) => {
          const p = propsRef.current;
          if (!p.graph || p.busy) return;
          const [x, y] = toLocal(p.graph, e.lngLat.lat, e.lngLat.lng);
          p.onSetPin(x, y);
          setHintHidden(true); // they have found tap-to-set-start
        });
        attachShapeDrag(m);
      })
      .catch((e: Error) => setError(e.message));

    /** Dragging inside the outline moves the shape; anywhere else pans the map as usual. */
    function attachShapeDrag(m: MLMap) {
      const box = m.getCanvasContainer();
      box.style.touchAction = 'none';
      let drag: { id: number; start: Pt; c: Pt; last: Pt; moved: boolean } | null = null;
      const local = (e: PointerEvent): Pt | null => {
        const G = propsRef.current.graph;
        if (!G) return null;
        const r = box.getBoundingClientRect();
        const ll = m.unproject([e.clientX - r.left, e.clientY - r.top]);
        return toLocal(G, ll.lat, ll.lng);
      };
      const finish = () => {
        if (!drag) return;
        const d = drag;
        drag = null;
        m.dragPan.enable();
        box.classList.remove('dragging');
        if (d.moved) propsRef.current.onShapeDragEnd(d.last[0], d.last[1]);
      };
      box.addEventListener(
        'pointerdown',
        (e) => {
          if (drag) return finish(); // a second finger: stop moving the shape, let the map pinch
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          const p = propsRef.current;
          const pt = local(e);
          if (!pt || p.busy) return;
          const { minx, miny, maxx, maxy } = boundsOf(p.shapePts);
          if (!(pt[0] > minx && pt[0] < maxx && pt[1] > miny && pt[1] < maxy)) return;
          drag = { id: e.pointerId, start: pt, c: [p.center[0], p.center[1]], last: [p.center[0], p.center[1]], moved: false };
          m.dragPan.disable();
          box.setPointerCapture(e.pointerId);
          box.classList.add('dragging');
          setHintHidden(true); // they have found drag-to-move
        },
        true,
      );
      box.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const pt = local(e);
        if (!pt) return;
        const dx = pt[0] - drag.start[0];
        const dy = pt[1] - drag.start[1];
        if (Math.abs(dx) + Math.abs(dy) > 0) drag.moved = true;
        drag.last = [drag.c[0] + dx, drag.c[1] + dy];
        propsRef.current.onShapeDrag(drag.last[0], drag.last[1]);
      });
      box.addEventListener('pointerup', (e) => drag && e.pointerId === drag.id && finish());
      box.addEventListener('pointercancel', (e) => drag && e.pointerId === drag.id && finish());
    }

    return () => {
      cancelled = true;
      markerRef.current?.remove();
      markerRef.current = null;
      pinRef.current?.remove();
      pinRef.current = null;
      focusRef.current?.remove();
      focusRef.current = null;
      map?.remove();
      mapRef.current = null;
    };
  }, [pushData]);

  // follow the light/dark theme with a matching basemap
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    loadMapStyles().then(({ light, dark }) => {
      if (mapRef.current === map) map.setStyle(isDarkTheme() ? dark : light, { diff: false });
    });
  }, [theme]);

  useEffect(() => {
    pushData();
  }, [props.graph, props.shapePts, props.center, props.route, props.pin, props.loading, pushData]);

  // while a new area loads, fly to where it is and mark the spot so the map itself shows where we are working
  useEffect(() => {
    const map = mapRef.current;
    const marker = focusRef.current;
    if (!map || !marker) return;
    if (props.focus) {
      marker.setLngLat([props.focus.lon, props.focus.lat]).addTo(map);
      // the card covers the lower part of the map, so show the spot above it, not under it
      const lift = Math.round(map.getContainer().clientHeight * 0.35);
      map.flyTo({ center: [props.focus.lon, props.focus.lat], zoom: Math.max(map.getZoom(), 12.5), offset: [0, -lift], duration: 1000, essential: false });
    } else {
      marker.remove();
    }
  }, [props.focus]);

  // re-centre on request (first load, or the centre button)
  useEffect(() => {
    if (props.fitKey) fitView(false);
  }, [props.fitKey, fitView]);

  return (
    <main className="mapwrap" id="mapwrap">
      <div ref={boxRef} id="map" role="application" aria-label="Street map with the shape and snapped route" />
      {error && <div className="hint" style={{ top: 64 }}>Could not load the map: {error}</div>}
      {!hintHidden && (
        <div className="hint">
          <span className="hint-wide">Drag the shape to move it · drag the map to pan · tap to set your start</span>
          <span className="hint-narrow">Tap the map to set your start · drag the shape to move it</span>
        </div>
      )}
      <div className="mapctl">
        <button className="mapbtn" aria-label="Zoom in" onClick={() => mapRef.current?.zoomIn()}>+</button>
        <button className="mapbtn" aria-label="Zoom out" onClick={() => mapRef.current?.zoomOut()}>−</button>
        <button className="mapbtn" aria-label="Centre on shape" style={{ fontSize: 14 }} onClick={() => fitView(true)}>◎</button>
      </div>
      {props.children}
      <div className="legend">
        <span><i className="lg-target" />Target shape</span>
        <span><i className="lg-route" />Snapped route</span>
        {props.pin && <span><i className="lg-pin" />Start pin</span>}
      </div>
    </main>
  );
}
