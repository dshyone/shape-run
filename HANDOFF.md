# Shape Run: handoff from the prototype

Shape Run turns a picked shape (pizza, cat, rocket…) into a runnable route on real streets that draws the shape on a GPS map, and exports it as GPX for Strava, Garmin or Komoot. This folder holds everything built so far. `PRD.md` has the product plan; its last section, "Next: build in Claude Code", is the build order from here.

- Live prototype and PRD (living doc): hosted as private pages while this was built; the repo holds the same material (`prototype/index.html` and `PRD.md`, an export from 29 Nov 2026)

## What's in this folder

| Path | What it is |
| --- | --- |
| `prototype/index.html` | The whole working prototype in one file: UI, router, snapping, auto-fit, GPX export, with the Manchester street graph embedded as base64 in `<script id="graphdata">`. This is the reference implementation to port. |
| `data/manchester-graph.json.gz` | The same street graph as a standalone file (central Manchester, Salford Quays to Ardwick, bbox 53.455,-2.275 to 53.495,-2.205). 65 KB. |
| `scripts/build-graph.mjs` | Node script that rebuilds a graph for any area from OpenStreetMap's Overpass API. Same filtering and encoding as the embedded graph. Smoke-tested offline on fake data; not yet run against the live API from Node. |
| `PRD.md` | Product requirements, status, and next steps. |
| `CLAUDE.md` | Short project brief for Claude Code. |

To look at the prototype locally: `npx serve prototype` and open the printed URL. Opening the file directly mostly works, but copying to the clipboard needs http(s). "Download GPX" only works inside claude.ai (it uses the host's download API); in the new app, replace it with a normal Blob download of a `.gpx` file, no zip needed.

## How the prototype works

Everything runs in the browser. There is no map tile service and no routing API: the page draws the street graph itself on a canvas and routes on it with its own A*.

### Coordinates

Local flat projection in metres around the graph origin `O = [lat0, lon0]`:
`x = (lon - lon0) * MLON`, `y = (lat - lat0) * MLAT`, with `MLAT = 111320` and `MLON = MLAT * cos(lat0)`. Fine for a few km. GPX export inverts it.

### Graph format (`data/*.json.gz`)

```
{ o: [lat0, lon0],          // origin = south-west corner of the bbox
  s: 20000,                 // coordinates are integers in 1/s degree (~5 m)
  n: [dx, dy, dx, dy, ...], // junction nodes, delta-coded (lon, lat) from the previous node, first from the origin
  e: [[da, db, class, dx, dy, dx, dy, ...], ...] }
```

Each edge: `a = previous edge's a + da`, `b = a + db`, `class` 0 = main road, 1 = street, 2 = footpath/cycleway/track. The remaining pairs are intermediate shape points, delta-coded starting from node `a`. Degree-2 junctions are contracted away, geometry is simplified (Douglas-Peucker, 5 m), and only the largest connected component is kept. Pavement footways (`footway=sidewalk|crossing`) are dropped because they duplicate their road. Manchester: 9,166 nodes, 11,636 edges.

### Pipeline (proposed module per step)

| Module | Prototype function(s) | Notes |
| --- | --- | --- |
| `shapes` | `SHAPES`, `arc`, `norm` | Each shape is an ordered point list in a 0 to 100 box, y down, normalised to fill 96. **The first point is the route's start.** All are closed loops except the snail. |
| `graph` | `loadGraph`, `nearestNode` | Decodes the format above; 80 m spatial hash for nearest-junction lookup. |
| `router` | `route` | A* between two junctions. Edge cost = `length * (MULT[class] + deviation / 35)`, where deviation is the edge midpoint's distance from the straight line between the two waypoints, so routes hug the outline. `MULT = [1.25, 1, 1.05]` (main roads slightly avoided). Capped at 40,000 iterations. |
| `snap` | `snapPts` | Resample outline every `clamp(perimeter / 70, 90 m, 220 m)`, move each waypoint to its nearest junction, route between consecutive junctions, then cancel immediate reversals (out-and-back spurs). Returns `{line, len}`. 10 to 25 ms. |
| `fit` | `fitDistance`, `fitSizeToTarget` | Initial size guess: outline perimeter = target / 1.15. Then up to 9 snaps, bisecting size until route length is within 3% of target; keeps the closest. |
| `score` | `matchScore` | Symmetric mean distance between route and outline (each resampled to ~300 points), as a share of `0.12 * size`, mapped to 0 to 100%. Generous on small features. |
| `autofit` | `autoFit` | Coarse: 24 angles (15° steps) × 7 × 7 offsets (step 0.12 × size) = 1,176 placements at the current size, one snap + score each, penalising length more than 20% off target. "Keep upright": 9 angles within ±40°, step 0.07 × size. Keep 5 diverse picks (≥20° apart or > 2.5 steps apart), polish each with ±7° and ±½ step nudges, then fit distance on each and offer the top 3. ~1,300 snaps, 4 to 5 s. Yields to the UI every 12 candidates. |
| `gpx` | `gpx`, `zip` | GPX 1.1 track, type `running`. The zip wrapper exists only for claude.ai's download filter; drop it. |
| UI | `draw`, pointer handlers, `renderFits`, `thumb` | Canvas renderer, drag shape / pan / pinch / wheel zoom, option thumbnails. Colours come from CSS custom properties with light and dark themes. |

### Measured results (8 km, central Manchester)

All 12 shapes score 71 to 86% with manual placement. Auto-fit lifts them, e.g. fish 82 → 91%, pizza 81 → 89%, cat 78 → 87%, doughnut 75 → 83%.

## Known issues and gotchas

- Start point is fixed by the shape's first traced point; users can't choose it yet (PRD step 4).
- Only one area has data. The prototype also draws a dashed box at the coverage edge and auto-fit skips placements within 150 m of it.
- Overpass: `overpass-api.de` returned **406** to a `POST` sent from a page without browser-like headers; a `GET` with the query in `?data=` worked (about 30 s for the Manchester bbox). Respect its fair-use limits: cache graphs, and consider a small serverless proxy plus a fallback endpoint.
- The match score rewards the overall outline more than details; consider adding a per-feature check (e.g. corners) later.
- GPX import into Strava, Garmin Connect and Komoot has not been tested yet.

## Next steps

Follow PRD.md, "Next: build in Claude Code":

1. Port to Vite + React + TypeScript with the module split above; keep behaviour identical; add unit tests for `fitDistance` (length within 3%) and `matchScore`.
2. Real basemap: MapLibre GL + free OSM vector tiles (e.g. OpenFreeMap); draw outline and route as GeoJSON layers.
3. **Use my location**: `navigator.geolocation.getCurrentPosition` (needs HTTPS or localhost). On success: centre the map, set the start pin, fetch a graph for ~3 km around the point (port `buildGraph` from `scripts/build-graph.mjs` to run in the browser or a serverless function), cache it in IndexedDB, set the projection origin from that graph. On denial: fall back to search or tapping the map, with a one-line message.
4. Start pin: rotate the loop so it starts at the route point nearest the pin; auto-fit keeps only placements whose route passes within ~150 m of it.
5. Address search: Photon or Nominatim (free, rate-limited) or Mapbox (paid).
6. Deploy to Netlify.

## Step 2 notes (real map)

- The canvas renderer is gone. `src/components/MapCanvas.tsx` is a MapLibre GL map on OpenFreeMap's `positron` style, with the coverage box, outline, route and move handle as GeoJSON layers and the start pin as a marker. The street graph is now used only for routing.
- Dark mode: OpenFreeMap has no dark style, so `src/lib/mapStyle.ts` derives one by inverting the lightness of every paint colour in the light style (unit-tested).
- Dragging inside the outline moves the shape; dragging anywhere else pans the map. Local metres convert to lat/lon through the graph origin (`toLatLon` / `toLocal`).
- MapLibre 6 can't find its worker under Vite on its own: the worker file is imported with `?url` and passed to `setWorkerUrl`. Without that the map is blank in both dev and production.
- Moving the shape a few hundred metres then re-snapping can score badly (pizza: 54% at 300 m, 16% at 600 m, 0% at 900 m). The prototype does exactly the same, and Auto-fit recovers it (23% to 85% in testing).

## Step 3 notes (Use my location)

- **Flow** (`locate` in `src/App.tsx`): `navigator.geolocation` (needs HTTPS or localhost; asked once) -> `graphForLocation` (`src/lib/area.ts`) -> new graph, projection origin and placement -> map re-centres, a blue "you" dot is dropped, the shape is placed around it and snapped. Refused permission, a timeout, no streets and a failed download each give a one-line status message and leave the current map alone. Address search and a tappable start pin are steps 4 and 5.
- **Which graph**: the bundled Manchester graph if the point is 1 km or more inside its box (no download), else a cached area, else a fresh download of about 4 x 4 km (2 km radius) from Overpass.
- **One graph builder**: `src/lib/buildGraph.ts` is used by the browser and by `scripts/build-graph.mjs` (Node runs the TypeScript directly, so it needs Node 22.18 or newer). It was checked to give byte-identical output to the old script on synthetic data. Keep it free of enums and parameter properties.
- **Overpass** (`src/lib/overpass.ts`): plain GET with the query in the URL and no custom headers (avoids the 406 and a CORS preflight). The query only asks for the highway types the builder keeps, so graphs are unchanged but downloads are smaller. Tries overpass-api.de, then overpass.kumi.systems. Overpass sometimes answers 200 with a "remark" and no data when it times out; that counts as a failure.
- **Cache** (`src/lib/graphCache.ts`): IndexedDB database `shape-run`, store `graphs`, newest 6 areas, 30 days. Storage errors are ignored.
- **Download speed (measured live, Nov 2026)**: public Overpass is the bottleneck, so the "new area loads in under 5 s" acceptance target is NOT met. Cold requests from the browser to overpass-api.de took 35 s (Bristol, 3 km, first query), 46 s (3 km, `out geom`), 29 s (2 km, `out geom`) and 33 s (Cardiff, 2 km, current query). Time follows how much data the server selects and sends, plus its load; the query format hardly matters. The fallback overpass.kumi.systems was far slower (103 s for the same 3 km box), and curl gets a 406 from overpass-api.de (it wants a real browser). Building the graph in the browser takes about 0.3 s for 10k junctions.
- What was done about it: radius cut from 3 km to 2 km, the query filters out on the server only what `buildGraph` would drop anyway (pavements/crossings, areas, indoor ways), the per-server timeout is 100 s, and the status line counts elapsed seconds. Real fix for under 5 s: our own cache, e.g. a Netlify function plus blob storage keyed by area tile, or precomputed graphs for popular cities. Not built.
- Targets above about 8 to 12 km can outgrow a 2 km radius area (the shape is about 2 km wide at 8 km); Auto-fit then reports "No room to search here". Raise `AREA_RADIUS_KM` in `src/lib/area.ts` if that matters more than download time.
- A fresh city can start badly: Cardiff centre (split by the river and rail) scored 0% on the first snap and 68% after Auto-fit. Consider running Auto-fit automatically after "Use my location".
- `buildGraph` runs on the main thread; move it to a Web Worker if a very dense city freezes the page.
- Testing without the network: tests use a synthetic street grid (`tests/fixtures.ts`). In the browser, mock `navigator.geolocation.getCurrentPosition` and `window.fetch` for `/api/interpreter`.

## Auto-fit after locating, and the shared area cache

- **Auto-fit after "Use my location"**: for any area other than the built-in Manchester demo, the app snaps once, then runs Auto-fit straight away and shows the best of the options it finds (status line says so). Reason: a fresh city's first snap is a guess (Cardiff centre scored 0%, 68% after Auto-fit); this is the PRD's "Make it near me" idea. Known tension: Auto-fit can move the shape up to about 0.7 km from where you stand; step 4 (start pin, route must pass within about 150 m of it) will tighten that. The search runs on the main thread, so the first run in a new city can take well over the usual 3 to 5 s while map tiles load (19 s once). A Web Worker is the fix.
- **Cells**: `src/lib/areaKey.ts` snaps any point to a grid cell about 1.1 km tall; everyone in a cell shares one 4 x 4 km street graph (2 km radius around the cell centre), and a user is always at least 1.2 km inside it (tested at several latitudes). The browser's direct Overpass download uses the same cell box, so the IndexedDB cache is shared too.
- **Shared cache**: `netlify/functions/area.ts` (GET `/api/area`) returns the stored gzip graph (200), starts a build and answers 202 so the app polls, or errors (the app then falls back to its own Overpass download). `netlify/functions/area-build-background.ts` does the 30 s download and build (background functions can run 15 min) and stores it in Netlify Blobs (store `areas`: `graph/<cell>.json.gz`, `meta/<cell>`, `job/<cell>`). Logic lives in `src/server/areaService.ts` with injected storage and is fully unit-tested; the two function files are thin wrappers.
- **Guard rails**: coordinates are validated; one build per cell at a time (a stuck one is restarted after 5 min); a failed build is reported for 2 min before retrying; at most 12 builds in flight (429 above that); the background function only accepts calls carrying `AREA_BUILD_TOKEN`; graphs expire after 90 days. A rare race can start two builds for one cell; harmless.
- **Privacy**: the app sends our server only the cell centre (about 1 km precision), never the exact position.
- **Not yet deployed or run against real Netlify Blobs.** To switch it on: deploy, set `AREA_BUILD_TOKEN` (any long random string) and optionally `AREA_CONTACT` in the Netlify site settings, then run `node scripts/prewarm.mjs --site https://<site>` to fill 14 cities (about 30 s each, one at a time). Without the token the function answers 503 and everything works as before via direct Overpass.
- Server-side requests to Overpass identify themselves with a descriptive User-Agent (`shape-run-area-cache (<contact>)`), as its fair-use policy asks. Whether overpass-api.de accepts that from Netlify's servers has not been tested; if it answers 406, the prewarm run will show it.

## Step 4: start pin

- **What it does**: tap the map to set a start pin (a blue dot; "Use my location" sets it at your position). The route is re-ordered to start and finish at the pin, the shape is placed with a point of its outline on the pin, and auto-fit only offers placements whose route starts within 150 m of it. `Clear start pin` removes it. The GPX opens and closes at the pin.
- **The gap it fixes**: before, "Use my location" centred the shape on you, so the route started wherever the outline's first point landed: median 679 m, up to 1,046 m from the pin across the 12 shapes (Manchester, 8 km). After: 4 to 19 m for every shape with the plain anchored snap, and 4 to 34 m for the best auto-fit option, at 80 to 90% shape match (PRD target: within 50 m). Measured at one location only.
- **Pieces** (`src/lib/pin.ts`): `startAtPin` cuts a loop at the point of the route nearest the pin (adds a vertex there if needed), keeping direction, length and shape; a route that is not a loop (the snail) cannot be re-cut, so it starts from whichever end is nearer, reversed if needed. `centreForAnchor` places a shape with one outline point on a given world point; `fitDistance(..., anchor)` resizes about that point so it stays on the pin. `startDistance` is what auto-fit checks.
- **Pin-aware auto-fit** (`src/lib/autofit.ts`): with a pin, the search slides 24 points of the outline (48 with "keep upright") onto the pin at each angle instead of searching a grid around the shape, drops any placement whose route would start more than `PIN_MAX_M` (150 m) from the pin, subtracts 0.05 score points per metre of start distance, and resizes about the outline vertex nearest the pin. About 540 to 700 placements, 1 to 2.5 s (the old unpinned grid is 1,306). Without a pin the search is exactly as before (parity tests unchanged).
- **Behaviour choices**: picking a new shape re-anchors it at the pin; tapping a pin more than 150 m from the current route moves the shape so it starts there ("Moved the shape to start at your pin"), otherwise only the loop is re-cut; dragging, rotating or resizing the shape never moves it back (the runner is overriding), but the line "Starts N m from your pin" turns amber past 150 m and suggests Auto-fit. A tap sets the pin; double-tap zoom is turned off so it cannot fight the tap; long-press is not handled separately.
- **Not done / unverified**: tested with a mouse click in a desktop browser, not on a real touchscreen (does a tap fight panning and pinch?); one pin location; address search (step 5) still to build so a pin can be set away from the current map.

## Deployment (first live deploy)

- **Site**: https://shape-run.netlify.app, connected to the GitHub repo (`main` deploys automatically). `netlify.toml` pins `NODE_VERSION = "22"`; the first Netlify build passed with it. Site settings (Netlify UI, not in the repo): `AREA_BUILD_TOKEN` (secret) and `AREA_CONTACT` (the repo URL, sent to Overpass in the User-Agent). The plan does not allow choosing variable scopes, so they have the default Builds, Functions and Runtime scopes, which includes the one that matters (Functions). Both use the same value for all deploy contexts.
- **Verified live**: the page and bundled graph are served correctly over HTTPS; MapLibre's worker file loads; `/api/area` answered 503 before the token was set and 400 for bad coordinates after; the app runs end to end.
- **Cache test (Bristol city-centre cell `5145:-161`)**: cold request returned "building" for about 55 s, then 200 with a 45 KB compressed graph (6,152 junctions, 7,832 edges: 827 main roads, 3,820 streets, 3,185 paths). Repeat requests took 1.7 to 2.7 s (the CDN also caches them for an hour). The live app with a faked Bristol position fetched the cell in 531 ms, made no Overpass request, and finished locate plus auto-fit in about 3 s (match 54% to 85%, route starting 35 m from the pin).
- **So Overpass accepted the server's request** with its descriptive User-Agent. Which of the two Overpass servers answered was not checked (function logs would show it).
- **First-visitor cost**: the server path took about 55 s cold, against about 33 s for the direct browser download measured earlier. Everyone after the first person in a cell gets it in under a second or two; the first person waits longer than before. Consider letting the browser download directly when the server reports "building" for a long time, or prewarm popular areas.
- **A test mistake, for the record**: my first cache test sent empty coordinates (a shell quoting bug), which the function read as latitude 0, longitude 0 (open ocean). It cost one real Overpass request, ended in "no usable street network here", and left a harmless failed-job record for that cell.
- **Not yet done**: the 14-city prewarm (`node scripts/prewarm.mjs --site https://shape-run.netlify.app`), phone tests, and GPX import into Strava, Garmin and Komoot. A "Powered by Netlify" badge shows bottom-right (a Netlify site setting, not in the code).
- **A layout bug found on the live site (fixed)**: on any window shorter than the control rail (about 930 px, so most laptops) the map pane was taller than the window, pushing the legend and the map attribution off-screen with no way to scroll. Cause: the React mount point `#root` had no height, so `.app { height: 100% }` grew with its content (in the original single-file prototype `.app` sat directly in `<body>`). Fix: `#root { height: 100% }` plus `grid-template-rows: minmax(0, 1fr)`; also the legend now sits above the attribution when the map is narrow, because it was covering part of the required credit. Checked at 375 x 812, 768 x 1024, 1024 x 768 and 1280 x 800. It had been there since the port; every earlier screenshot was taken at sizes that hid it.
- **Also fixed**: after "Use my location" the automatic auto-fit could move the shape out of the part of the map that had been centred; the map now re-centres after it.
- **Prewarm: deliberately skipped for now** (decision, Dec 2026). Why it could help: a cold area costs the first visitor about 55 s (Bristol), and a demo is the worst moment for that. Weaknesses: it covers one ~1 km cell per city (a point a few km away is another cell and still waits); the 14 cities in `scripts/cities.json` are a guess, not based on real users, and two are redundant (Manchester is bundled, Bristol was built in testing); it makes about 14 real Overpass requests, one at a time, around 13 minutes in total. Why it can wait: no real users yet, nothing breaks without it (areas build on first use and are then saved; the app falls back to direct download if the cache is unavailable). Revisit before a demo: prewarm only the places that will be shown (add them to `scripts/cities.json` or pass a file with `--cities`).

## Loading state and the usability framework

- **Usability framework**: every user-facing change is audited against Nielsen's ten heuristics and logged. The canonical content is `docs/USABILITY.md` (questions tailored to this app, severity scale, audit log, findings table, with a baseline audit A-000); `.claude/skills/usability-audit/` runs the procedure in Claude Code; `CLAUDE.md` makes it part of "done"; `.github/pull_request_template.md` carries the checklist. An audit is expert inspection, not user testing.
- **Loading card** (`src/components/LoadingCard.tsx`, wording and timing rules in `src/lib/loadProgress.ts`): after "Use my location" a card over the map shows three steps (find your location, get the streets, place your shape), what is happening now, a timer after 3 s, and a bar. The bar is indeterminate while streets load (no honest percentage exists) and shows the real search percentage during auto-fit. After 5 s it says new areas take about a minute the first time (measured 33 to 55 s); after 90 s it says the wait is unusual. The map flies to the location and shows a pulsing dot while the card is up, and hides the previous area's shape and route until the new area is ready.
- **Cancel** (button or Esc) aborts whatever is running (`AbortController`: the location wait, the shared-cache polling, the Overpass download, the auto-fit search) and restores the previous map. **Errors** (blocked or timed-out location, no streets, busy server) show a card with a plain explanation and Try again where retrying can help.
- **Plumbing**: `graphForLocation` reports `onPhase` (device, server, server-building, download, build) and accepts a `signal`; `fetchCachedArea` has `onBuilding` and abortable polling; `autoFit` has a real progress fraction and `signal` (resolves `{ kind: 'cancelled' }`); `src/lib/abort.ts` has the helpers.
- **Verified in the browser** with a simulated slow shared cache (mock `/api/area` returning "building" for a while), a mocked location, Esc and click on Cancel, a denied location then Try again, and at 375 x 812, 768 x 1024, 1024 x 768 and 1280 x 800. Fixed during the audit: the map staying over the new city after a cancel, a timer wrapping onto two lines, the card hiding the pulsing dot, and (on phones) the card covering a zoom button.
- **Not verified**: a real screen reader, the reduced-motion setting in a browser, a real slow network, and any real user (findings F-15 to F-17).

## Phone fixes (audit A-002) and the audit trail

- **Status bar** (`src/components/Snackbar.tsx`, timing in `src/lib/messages.ts`): every status message also shows in a bar fixed to the bottom of a phone screen (<= 760 px), so it is seen wherever you are scrolled to. It fades after 5 to 10 s (longer for longer messages), can be dismissed, stays closed while the loading card is up, and the same text stays in the side panel. On wider screens it is visually hidden but still a polite live region, so screen readers announce each message (the panel's status line never was). Starting a load on a phone scrolls the map into view first.
- **Hint**: a short "Tap the map to set your start" hint now shows on phones (the wide version still shows on laptops). It no longer disappears on the first touch: it goes only when you tap to set a start or drag the shape.
- **Netlify badge**: switched off in Netlify's site settings; verified gone on the live site (F-13 fixed).
- **New findings** F-18 to F-22 are in `docs/USABILITY.md`. The main one: on phones MapLibre collapses the map credit to an "i" button after the first interaction (F-18); whether that meets the data providers' attribution terms is unchecked.
- **Audit trail**: all audits (usability, system, performance, release) are also kept in a private Claude doc, "Shape Run: audit trail"; updating it is part of every audit (rule in `CLAUDE.md`).

## Map credit (audit A-007)

- The map credit is now always shown in full (`attributionControl: { compact: false }` in `src/components/MapCanvas.tsx`) instead of collapsing to an "i" button after the first interaction on phones. OpenStreetMap's attribution guidelines allow collapsing after interaction; the OpenMapTiles licence asks for its credit to be "visibly" shown and says nothing about collapsing, so the safer choice was to never collapse it. Checked at 375, 320 and 1280 px.
- F-18 is fixed (and was over-rated at Major: re-rated Minor). F-23 (the credit text is small, contrast unmeasured) is open. This is my reading of published terms, not legal advice.


## Splash screen (audit A-009, 2026-12-10)

- `src/components/Splash.tsx` + `src/lib/splash.ts`, wired in `src/App.tsx`. A full-screen welcome on landing: wordmark, a pizza outline drawing itself, "Clock the km. / Make it fun. / Make shapes.", and a status line.
- It leaves when the first route has snapped (`current !== null`), never before 1.5 s and never after 8 s; Skip and Esc leave at once; shown once per tab session (`sessionStorage`). The `.app` is `inert` while it shows. Reduced motion: finished drawing, no animation.
- Open (minor): it does not wait for map tiles (F-25) and has a fixed 1.5 s minimum (F-26). Not checked: light theme on screen, slow network, a real phone, a screen reader.
