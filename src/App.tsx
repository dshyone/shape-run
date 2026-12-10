import { useEffect, useMemo, useRef, useState } from 'react';
import { FitThumb } from './components/FitThumb';
import { MapCanvas } from './components/MapCanvas';
import { LoadingCard } from './components/LoadingCard';
import { RangeField } from './components/RangeField';
import { Snackbar } from './components/Snackbar';
import { Splash } from './components/Splash';
import { splashAlreadySeen } from './lib/splash';
import { autoFit } from './lib/autofit';
import { fitDistance, fitSizeToTarget, type Fit } from './lib/fit';
import { buildGpx, downloadGpx, gpxFilename } from './lib/gpx';
import { abortable, isAbort } from './lib/abort';
import { graphForLocation } from './lib/area';
import { describeLoadError, hidesOldRoute, type LoadState } from './lib/loadProgress';
import { loadGraph, toLocal, type Graph } from './lib/graph';
import { normRot, type Pt } from './lib/geom';
import { centreForAnchor, PIN_MAX_M, startAtPin, type Anchor } from './lib/pin';
import { CATEGORIES, SHAPES, shapeAt, type Category, type Placement, type Shape } from './lib/shapes';

const GRAPH_URL = `${import.meta.env.BASE_URL}data/manchester-graph.json.gz`;
// start near Piccadilly Gardens / Northern Quarter
const START_LATLON: [number, number] = [53.479, -2.237];
const SPLIT_PACE_MIN_PER_KM = 5.5;

const formatTime = (metres: number): string => {
  const mins = Math.round((metres / 1000) * SPLIT_PACE_MIN_PER_KM);
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}` : `${mins} min`;
};

export default function App() {
  const [graph, setGraph] = useState<Graph | null>(null);
  const [cat, setCat] = useState<Category>('food');
  const [shape, setShape] = useState<Shape>(SHAPES[0]);
  const [target, setTarget] = useState(8);
  const [upright, setUpright] = useState(false);
  const [place, setPlace] = useState<Placement>({ cx: 0, cy: 0, rot: 0, size: 1500 });
  const [current, setCurrent] = useState<Fit | null>(null);
  const [fits, setFits] = useState<Fit[]>([]);
  const [busy, setBusy] = useState(false);
  const [snapLabel, setSnapLabel] = useState('Snap to streets');
  const [autoLabel, setAutoLabel] = useState('Auto-fit nearby');
  const [status, setStatus] = useState('Loading Manchester streets…');
  const [fitKey, setFitKey] = useState(0);
  const [pin, setPin] = useState<[number, number] | null>(null);
  const [areaName, setAreaName] = useState('Manchester');
  const [locating, setLocating] = useState(false);
  const [load, setLoad] = useState<LoadState | null>(null);
  const [splash, setSplash] = useState(() => !splashAlreadySeen());
  const [focus, setFocus] = useState<{ lat: number; lon: number } | null>(null);
  const busyRef = useRef(false);
  /** lets Cancel stop a location request, a download or an auto-fit search */
  const abortRef = useRef<AbortController | null>(null);
  const locateBtnRef = useRef<HTMLButtonElement>(null);
  /** the bundled Manchester graph, kept so "Use my location" can reuse it without a download */
  const homeRef = useRef<Graph | null>(null);

  const setBusyBoth = (b: boolean) => {
    busyRef.current = b;
    setBusy(b);
  };

  const shapePts = useMemo(() => shapeAt(shape, place.cx, place.cy, place.rot, place.size), [shape, place]);
  const center = useMemo<[number, number]>(() => [place.cx, place.cy], [place.cx, place.cy]);

  /** The route re-ordered to start at the pin (and the distance from the pin to its start). */
  const pinRoute = useMemo(() => (current && pin ? startAtPin(current.line, pin) : null), [current, pin]);
  const routeLine = pinRoute?.line ?? current?.line ?? null;

  /** A placement with the shape's first outline point on the pin, plus the anchor that keeps it there while resizing. */
  const anchoredPlacement = (sh: Shape, tgt: number, at: Pt, rot: number, size = fitSizeToTarget(sh, tgt)): { place: Placement; anchor: Anchor } => {
    const anchor: Anchor = { uv: sh.pts[0], fixed: at };
    const [cx, cy] = centreForAnchor(anchor.uv, at, rot, size);
    return { place: { cx, cy, rot, size }, anchor };
  };

  const showResult = (r: Fit) => {
    setPlace({ cx: r.cx, cy: r.cy, rot: normRot(r.rot), size: r.size });
    setCurrent(r);
  };

  const clearRoute = () => {
    setCurrent(null);
    setFits([]);
  };

  /** Fit the distance for a placement, then show the route. Waits a beat so "Snapping…" can paint. */
  const runSnap = (p: Placement, sh: Shape, tgt: number, g: Graph | null = graph, anchor?: Anchor): Promise<Fit | null> => {
    if (!g || busyRef.current) return Promise.resolve(null);
    setBusyBoth(true);
    setSnapLabel('Snapping…');
    return new Promise((resolve) => {
      setTimeout(() => {
        const t0 = performance.now();
        const r = fitDistance(g, sh, tgt, p.cx, p.cy, p.rot, p.size, anchor);
        showResult(r);
        setStatus(
          r.match >= 70
            ? `Snapped in ${Math.round(performance.now() - t0)} ms. Looks like a ${sh.name.toLowerCase()}.`
            : 'Shape is getting lost in the streets. Try Auto-fit, or rotate, move or go bigger.',
        );
        setBusyBoth(false);
        setSnapLabel('Snap to streets');
        resolve(r);
      }, 20);
    });
  };

  /**
   * Search nearby placements and show the best. `automatic` is true when it was not the user's click
   * (after "Use my location"), so the status explains what just happened.
   */
  const doAutoFit = async (
    g: Graph,
    sh: Shape,
    tgt: number,
    base: Placement,
    matchNow: number | null,
    automatic = false,
    pinPt: Pt | null = null,
    opts: { signal?: AbortSignal; onProgress?: (label: string, fraction?: number) => void } = {},
  ) => {
    if (busyRef.current) return;
    setBusyBoth(true);
    setSnapLabel('Snap to streets');
    if (automatic) setStatus('Looking for the best spot near you…');
    const result = await autoFit({
      G: g,
      shape: sh,
      targetKm: tgt,
      base,
      upright,
      currentMatch: matchNow,
      pin: pinPt,
      signal: opts.signal,
      onProgress: (label, fraction) => {
        setAutoLabel(label);
        opts.onProgress?.(label, fraction);
      },
    });
    if (result.kind === 'cancelled') {
      setStatus('Stopped the search. Showing the first placement.');
    } else if (result.kind === 'empty') {
      setStatus(
        result.reason === 'pin'
          ? `No placement keeps the route within ${PIN_MAX_M} m of your pin here. Move the pin, or away from the edge of the dashed coverage box.`
          : 'No room to search here. Move the shape further inside the dashed coverage box.',
      );
    } else {
      const { fits: top, before, tried, secs } = result;
      const s = secs.toFixed(1);
      const lead = automatic ? 'Found the best spot near you. ' : pinPt ? `Kept within ${PIN_MAX_M} m of your pin. ` : '';
      if (top[0].match > before) {
        showResult(top[0]);
        // the automatic search can move the shape off-screen from where the map was centred: bring it back
        if (automatic) setFitKey((k) => k + 1);
        setStatus(`${lead}Tried ${tried} placements in ${s} s. Shape match ${before}% → ${top[0].match}%.`);
      } else {
        setStatus(`${lead}Tried ${tried} placements in ${s} s. ${automatic ? 'Where you are' : 'Your placement'} (${before}%) was already the best nearby. Other options below.`);
      }
      setFits(top);
    }
    setBusyBoth(false);
    setAutoLabel('Auto-fit nearby');
  };

  // load the street graph, then place the shape and snap it
  useEffect(() => {
    let cancelled = false;
    loadGraph(GRAPH_URL)
      .then((G) => {
        if (cancelled) return;
        const [cx, cy] = toLocal(G, START_LATLON[0], START_LATLON[1]);
        const p: Placement = { cx, cy, rot: 0, size: fitSizeToTarget(SHAPES[0], 8) };
        homeRef.current = G;
        setGraph(G);
        setPlace(p);
        setFitKey((k) => k + 1);
        // run the first snap directly: the `graph` closure is still null in this render
        setBusyBoth(true);
        setSnapLabel('Snapping…');
        setTimeout(() => {
          const t0 = performance.now();
          const r = fitDistance(G, SHAPES[0], 8, p.cx, p.cy, p.rot, p.size);
          setPlace({ cx: r.cx, cy: r.cy, rot: normRot(r.rot), size: r.size });
          setCurrent(r);
          setStatus(`Snapped in ${Math.round(performance.now() - t0)} ms. Looks like a pizza.`);
          setBusyBoth(false);
          setSnapLabel('Snap to streets');
        }, 20);
      })
      .catch((e: Error) => setStatus('Could not load the street data: ' + e.message));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** On a phone the map is above the controls and may be scrolled out of sight: bring it into view before showing progress on it. */
  const revealMap = () => {
    if (!matchMedia('(max-width: 760px)').matches) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('mapwrap')?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  };

  /** Close the loading card and put focus back where the person started from. */
  const finishLoad = () => {
    setLoad(null);
    setFocus(null);
    abortRef.current = null;
    setFitKey((k) => k + 1); // the map flew to the new place: bring it back to the shape (after a cancel or error, to where you were)
    setTimeout(() => locateBtnRef.current?.focus(), 0);
  };
  /** Cancel stops whatever is running; locate() notices the abort and tidies up. */
  const cancelLoad = () => abortRef.current?.abort();

  /**
   * Centre on the user, load streets for the area, drop a pin and place the shape around it, showing progress on
   * the map the whole way (where we are working, which step, how long) with a Cancel that leaves things as they were.
   */
  const locate = async () => {
    if (busyRef.current) return;
    revealMap();
    if (!('geolocation' in navigator) || !window.isSecureContext) {
      const message = "This browser can't share your location here. You can still use the current map.";
      setStatus(message);
      setLoad({ kind: 'error', title: "Can't use your location here", message, canRetry: false });
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusyBoth(true);
    setLocating(true);
    setStatus('Finding your location…');
    setLoad({ kind: 'working', stage: 'locate', phase: null, startedAt: Date.now(), fit: null, fitLabel: null });
    let next: { area: Awaited<ReturnType<typeof graphForLocation>>; lat: number; lon: number } | null = null;
    try {
      const pos = await abortable(
        new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 }),
        ),
        ctrl.signal,
      );
      const { latitude: lat, longitude: lon } = pos.coords;
      setFocus({ lat, lon }); // the map flies to where you are while the streets load
      setLoad({ kind: 'working', stage: 'streets', phase: null, startedAt: Date.now(), fit: null, fitLabel: null });
      next = {
        area: await graphForLocation(lat, lon, {
          home: homeRef.current,
          signal: ctrl.signal,
          onStatus: setStatus,
          onPhase: (phase) => setLoad((l) => (l && l.kind === 'working' ? { ...l, phase } : l)),
        }),
        lat,
        lon,
      };
    } catch (e) {
      setLocating(false);
      setBusyBoth(false);
      if (ctrl.signal.aborted || isAbort(e)) {
        setStatus('Cancelled. You are still on the previous map.');
        finishLoad();
        return;
      }
      const err = describeLoadError(e);
      setStatus(`${err.title}. ${err.message}`);
      setLoad({ kind: 'error', ...err });
      return;
    }
    setLocating(false);
    setBusyBoth(false);
    const { area, lat, lon } = next;
    const here = toLocal(area.graph, lat, lon);
    // the start pin goes where you are, and the shape is placed with its start on it
    const { place: p, anchor } = anchoredPlacement(shape, target, here, 0);
    setGraph(area.graph);
    setPlace(p);
    setPin(here);
    setAreaName(area.source === 'bundled' ? 'Manchester' : 'Near you');
    clearRoute();
    setFitKey((k) => k + 1);
    setLoad({ kind: 'working', stage: 'fit', phase: null, startedAt: Date.now(), fit: null, fitLabel: 'Placing your shape…' });
    const first = await runSnap(p, shape, target, area.graph, anchor);
    // A new area is streets we have never tried: the first snap is a guess, so search nearby placements for
    // the best one straight away. The built-in Manchester demo is already tuned, so it is left alone.
    if (first && area.source !== 'bundled') {
      await doAutoFit(area.graph, shape, target, { cx: first.cx, cy: first.cy, rot: first.rot, size: first.size }, first.match, true, here, {
        signal: ctrl.signal,
        onProgress: (label, fraction) => setLoad((l) => (l && l.kind === 'working' ? { ...l, fit: fraction ?? l.fit, fitLabel: label } : l)),
      });
    }
    finishLoad();
  };

  const pickShape = (s: Shape) => {
    if (busyRef.current) return;
    setShape(s);
    setFits([]);
    if (pin) {
      // a start pin is the runner's declared start: a new shape begins there too
      const { place: p, anchor } = anchoredPlacement(s, target, pin, place.rot);
      setPlace(p);
      void runSnap(p, s, target, graph, anchor);
      return;
    }
    const p = { ...place, size: fitSizeToTarget(s, target) };
    setPlace(p);
    runSnap(p, s, target);
  };

  /** Tap on the map: set the start pin. The loop is re-cut to start there; a route nowhere near it is moved to it. */
  const setStartPin = (x: number, y: number) => {
    if (!graph || busyRef.current) return;
    const pt: Pt = [x, y];
    setPin(pt);
    setFits([]);
    if (!current) {
      setStatus('Start pin set. Snap or Auto-fit to make a route that starts there.');
      return;
    }
    const d = startAtPin(current.line, pt).startDist;
    if (d <= PIN_MAX_M) {
      setStatus(`Route now starts ${Math.round(d)} m from your pin.`);
      return;
    }
    // the route is nowhere near the pin: move the shape so its start sits on it
    const { place: p, anchor } = anchoredPlacement(shape, target, pt, place.rot, place.size);
    setPlace(p);
    void runSnap(p, shape, target, graph, anchor).then(() => setStatus('Moved the shape to start at your pin. Try Auto-fit for a better fit.'));
  };

  const clearPin = () => {
    setPin(null);
    setFits([]);
    setStatus('Start pin cleared.');
  };

  const onTarget = (t: number) => {
    setTarget(t);
    setPlace((p) => ({ ...p, size: fitSizeToTarget(shape, t) }));
    clearRoute();
    setStatus('Press Snap to streets to update the route.');
  };

  const onRotate = (r: number) => {
    setPlace((p) => ({ ...p, rot: normRot(r) }));
    clearRoute();
    setStatus('Press Snap to streets to update the route.');
  };

  const runAutoFit = () => {
    if (graph) void doAutoFit(graph, shape, target, place, current?.match ?? null, false, pin);
  };

  const onDownload = () => {
    if (!graph || !current) return setStatus('Snap a route first.');
    downloadGpx(gpxFilename(shape.id, current.len), buildGpx(graph, routeLine ?? current.line, shape.name, current.len));
    setStatus('Saved the .gpx file. Import it in Strava, Garmin Connect or Komoot.');
  };

  const onCopy = async () => {
    if (!graph || !current) return setStatus('Snap a route first.');
    try {
      await navigator.clipboard.writeText(buildGpx(graph, routeLine ?? current.line, shape.name, current.len));
      setStatus('GPX copied. Paste it into a text file saved as route.gpx.');
    } catch {
      setStatus('Copy is blocked here. Use Download GPX instead.');
    }
  };

  const matchClass = current ? (current.match >= 70 ? 'match-good' : 'match-warn') : '';

  return (
    <>
    {splash && <Splash ready={current !== null} onDone={() => setSplash(false)} />}
    <div className="app" inert={splash}>
      <Snackbar message={status} suppressed={load !== null} />
      <aside className="rail" aria-label="Route controls">
        <div className="brand">
          <h1>Shape<span>Run</span></h1>
          <span className="tag">v1.2 · {areaName}</span>
        </div>
        <p className="lede">Pick a shape, drag it over the streets, and snap it into a route you can actually run.</p>

        <button ref={locateBtnRef} className="btn btn-ghost btn-locate" disabled={busy || !graph} onClick={locate}>
          {locating ? 'Locating…' : '◎  Use my location'}
        </button>
        {pin && (
          <button className="btn btn-ghost btn-clear-pin" disabled={busy} onClick={clearPin}>
            Clear start pin
          </button>
        )}

        <section>
          <p className="label" id="shapes-label">Shape</p>
          <div className="tabs" role="tablist" aria-labelledby="shapes-label">
            {CATEGORIES.map((c) => (
              <button key={c.id} role="tab" id={`tab-${c.id}`} aria-selected={cat === c.id} onClick={() => setCat(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
          <div className="shapes">
            {SHAPES.filter((s) => s.cat === cat).map((s) => (
              <button key={s.id} type="button" className="shape" aria-pressed={s === shape} onClick={() => pickShape(s)}>
                <svg viewBox="-6 -6 112 112" aria-hidden="true">
                  <polyline points={s.pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')} />
                </svg>
                <span>{s.name}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="field">
          <p className="label">Size and angle</p>
          <RangeField id="dist" label="Target" min={3} max={21} step={0.5} value={target} display={`${target.toFixed(1)} km`}
            onInput={onTarget} onCommit={() => runSnap(place, shape, target)} />
          <RangeField id="rot" label="Rotate" min={-180} max={180} step={5} value={place.rot} display={`${place.rot}°`}
            onInput={onRotate} onCommit={() => runSnap(place, shape, target)} />
        </section>

        <label className="row" htmlFor="upright" style={{ gap: 8, fontSize: 13 }}>
          <input id="upright" type="checkbox" style={{ accentColor: 'var(--route)', margin: 0 }} checked={upright} onChange={(e) => setUpright(e.target.checked)} />
          <span>Auto-fit keeps it roughly upright (within 40°)</span>
        </label>

        <section className="actions">
          <button className="btn btn-primary" disabled={busy || !graph} onClick={() => runSnap(place, shape, target)}>{snapLabel}</button>
          <button className="btn btn-fit" disabled={busy || !graph} onClick={runAutoFit}>{autoLabel}</button>
          <button className="btn btn-ghost" onClick={onDownload}>Download GPX</button>
          <button className="btn btn-ghost" onClick={onCopy}>Copy GPX</button>
        </section>

        <section>
          <div className="stats" aria-live="polite">
            <div className="stat"><small>Distance</small><b>{current ? (current.len / 1000).toFixed(2) + ' km' : '–'}</b></div>
            <div className="stat"><small>Shape match</small><b className={matchClass}>{current ? current.match + '%' : '–'}</b></div>
            <div className="stat"><small>At 5:30/km</small><b>{current ? formatTime(current.len) : '–'}</b></div>
          </div>
          {pinRoute && (
            <p className={`pinline ${pinRoute.startDist > PIN_MAX_M ? 'match-warn' : 'match-good'}`}>
              Starts {Math.round(pinRoute.startDist)} m from your pin
              {!pinRoute.closed ? ' (not a loop, so it starts at one end)' : ''}
              {pinRoute.startDist > PIN_MAX_M ? '. Use Auto-fit to bring it closer.' : ''}
            </p>
          )}
          <p className="status">{status}</p>
        </section>

        {fits.length > 0 && (
          <section>
            <p className="label">Best nearby placements</p>
            <div className="fits">
              {fits.map((f, i) => (
                <FitThumb key={i} fit={f} shape={shape} index={i} pressed={current === f} onPick={() => {
                  if (busyRef.current) return;
                  showResult(f);
                  setStatus(`Showing placement ${i + 1}: ${f.match}% match.`);
                }} />
              ))}
            </div>
          </section>
        )}

        <p className="note">
          Auto-fit tries over a thousand positions and angles around yours, in any direction unless you keep it upright, and keeps the
          three that look most like the shape. Download gives you a .gpx file: import it in Strava (Maps › Import GPX), Garmin Connect
          or Komoot. Street data comes from OpenStreetMap contributors: central Manchester is built in, and anywhere else is downloaded around you the first time you use your location, then kept on your device.
        </p>
      </aside>

      <MapCanvas
        graph={graph}
        shapePts={shapePts}
        center={center}
        route={routeLine}
        busy={busy}
        pin={pin}
        focus={focus}
        loading={hidesOldRoute(load)}
        onSetPin={setStartPin}
        fitKey={fitKey}
        onShapeDrag={(cx, cy) => {
          setPlace((p) => ({ ...p, cx, cy }));
          if (current) clearRoute();
        }}
        onShapeDragEnd={(cx, cy) => runSnap({ ...place, cx, cy }, shape, target)}
      >
        {load && (
          <LoadingCard
            load={load}
            onCancel={cancelLoad}
            onClose={finishLoad}
            onRetry={() => {
              setLoad(null);
              setTimeout(() => void locate(), 0);
            }}
          />
        )}
      </MapCanvas>
    </div>
    </>
  );
}
