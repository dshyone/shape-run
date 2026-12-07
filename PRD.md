# Shape Run — PRD

Exported 29 Nov 2026 from the living doc (a private page) · Chukwuka

## Overview

Shape Run (working name) turns a picked shape, like a pizza slice, a cat or a teapot, into a real running route on real streets that draws that shape on your GPS map. You pick a shape, place it on a map, and get a GPX file to follow in Strava, Garmin or Komoot.

**The problem.** GPS art routes are fun and very shareable, but making one today means hours of manual fiddling in a route builder, clicking point by point and hoping the streets cooperate. Most runners never try.

**Who it's for.** Runners and cyclists who already use Strava and want variety, a talking point, or a reason to explore new streets. Club and run-crew organisers looking for themed group runs are a second audience.

**Release shape.** v1 is a weekend-sized prototype that proves shapes still read once snapped to roads. Later phases add smart auto-fitting, a Strava connection, post-run scoring and sharing on top of the same core.

## Status: v1 prototype built

The v1 prototype works end to end for central Manchester, plus a first version of Phase 2's auto-fit (the prototype is in `prototype/index.html`). It was built as a single hosted page, which forced some changes from the planned stack.

**What it does today**

- 12 shapes in 3 categories; drag, rotate and target distance (3 to 21 km)
- Snaps to streets and footpaths in about 10 to 25 ms, then resizes until the route is within 3% of the target distance
- Shape match score: average gap between route and outline, relative to shape size
- Auto-fit: tries about 1,300 positions and angles (any angle, or within 40° if "keep upright" is ticked), fine-tunes the best five and offers the top three; takes 4 to 5 s
- GPX 1.1 export (zipped download, or copy to clipboard)
- Works on desktop and phone, light and dark

**Changes from the planned stack**

| Planned | Built instead | Why |
| --- | --- | --- |
| MapLibre with map tiles | Map drawn from the street data on a canvas | Hosted pages can't load map tiles |
| openrouteservice or GraphHopper API | Own A\* router in the page, biased to stay near the outline | Hosted pages can't call outside APIs |
| Live street data | Pre-built street graph for one area (Salford Quays to Ardwick), about 65 KB compressed | Pulled once from OpenStreetMap's Overpass API |

**Test results (8 km, central Manchester)**

| Shape | Manual placement | After auto-fit |
| --- | --- | --- |
| Fish | 82% | 91% |
| Pizza | 81% | 89% |
| Rocket | 83% | 88% |
| Cat | 78% | 87% |
| Snail | 77% | 86% |
| Doughnut | 75% | 83% |

All 12 shapes scored 71% or higher before auto-fit, so the "8 of 12 recognisable" bar is met on the score. Small details (cat ears, rocket fins, the doughnut's hole) still blur unless the shape is big. GPX import into Strava, Garmin and Komoot is not yet tested.

**Known gaps**

- The start point is the first point of each traced shape; you can't choose it
- No place names on the map, and no search
- Only one area of Manchester; another city needs a new data pull
- The snail is the only shape that is not a loop

## Goals and non-goals

v1 succeeds if a runner can go from "I want a pizza" to a downloaded GPX in under two minutes, and the shape is still recognisable on the map.

**Goals**

- Let users pick a shape from categories (food, animals, objects)
- Let users place, scale and rotate it on a map, with a target distance
- Snap the shape to runnable streets and paths
- Show live distance and a preview of the route
- Export a GPX file that loads into Strava, Garmin and Komoot

**Non-goals for v1**

- Strava login or any Strava API calls
- Automatic best-placement search (manual placement only)
- User accounts, saved routes or a backend database
- Turn-by-turn navigation or a native mobile app
- Elevation, safety or surface scoring

## Key constraint: Strava can't receive routes

Strava's public API (v3) can read, list and export routes but has no endpoint to create one, so the app generates routes itself and hands over a GPX file ([Strava API reference](https://developers.strava.com/docs/reference/)).

| Strava capability | Available via API | How we use it |
| --- | --- | --- |
| Create a route | No | User imports our GPX into Strava or a watch app |
| Read and export athlete routes | Yes | Not needed for v1 |
| Upload a finished activity (GPX, FIT, TCX) | Yes | Not needed |
| Read athlete activities and GPS streams | Yes (OAuth) | Phase 3: overlay a finished run on the target shape and score it |

Open question: confirm current Strava API terms and rate limits before Phase 3, including rules on displaying athlete data.

## v1: weekend prototype

v1 is a single-page web app with no login: pick a shape, place it, snap it, download it. Default map centre is Manchester, with search to move anywhere.

**User flow**

1. Open the app and see a map plus a shape picker with three category tabs.
2. Pick a shape. Its outline appears on the map, centred on the current view.
3. Drag to move, use handles to scale and rotate, or type a target distance (e.g. 10 km) to auto-scale.
4. Press "Snap to streets". The outline is turned into a road-following route and drawn over the shape.
5. Compare the two, adjust and re-snap as needed.
6. Name the route and download it as GPX.

**Features**

| Feature | Detail |
| --- | --- |
| Shape library | 12 starter shapes: 4 food (pizza slice, doughnut, banana, ice cream), 4 animals (cat, fish, snail, bird), 4 objects (heart, star, teapot, rocket) |
| Placement | Drag, scale, rotate; target-distance input; location search |
| Snapping | Shape points resampled, then routed segment by segment on foot-friendly paths |
| Preview | Target outline and snapped route overlaid; live route distance in km |
| Export | GPX 1.1 track, named after the shape and distance |
| Start/finish | Route is a closed loop starting at the shape's first point |

**Acceptance criteria**

- [ ] A 5 to 15 km route snaps in under 10 seconds
- [ ] Snapped distance shown within 2% of the GPX file's distance
- [ ] GPX imports cleanly into Strava's route import, Garmin Connect and Komoot
- [ ] At least 8 of the 12 starter shapes are recognisable when snapped in central Manchester at 8 to 12 km
- [ ] Works on desktop and mobile browsers

## Technical approach for v1

v1 runs entirely in the browser plus one third-party routing API, so there's no backend to build or host. (Superseded in the prototype; see "Changes from the planned stack" above.)

**Stack**

| Layer | Choice | Why |
| --- | --- | --- |
| App | Vite + React + TypeScript | Fast setup, easy for Claude Code to scaffold |
| Map | MapLibre GL with OpenStreetMap-based tiles | Free, open, good styling control |
| Geometry | Turf.js | Scale, rotate, translate, resample and measure in geo coordinates |
| Routing | openrouteservice or GraphHopper, foot profile | Hosted APIs with free tiers; no server to run |
| Export | Hand-built GPX 1.1 string | Tiny, no dependency needed |
| Hosting | Netlify static site | One-command deploy |

**Shape format.** Each shape is an SVG path drawn in a 100 × 100 box, stored as JSON with an id, name, category and path. At load, the path is flattened into an ordered list of points. This keeps adding shapes a design job: draw in Figma, export the path, drop it in.

**Snapping pipeline**

1. Normalise the shape to a unit box and centre it.
2. Apply scale, rotation and position to get lat/lng points.
3. Resample to evenly spaced waypoints, roughly one every 150 to 250 m.
4. Send waypoints to the routing API in order and stitch the returned legs into one line.
5. Measure the result and draw it over the target outline.
6. Serialise to GPX on download.

**Key risk to test first.** Routing APIs cap waypoints per request, so long or detailed shapes may need batching into several requests. Spike this on day one.

## Later phases: the polished version

Each phase ships on its own and reuses the v1 snapping core. Time estimates are rough side-project guesses.

Roadmap: 1 Prototype (a weekend) → 2 Smart fit (~1 to 2 weeks) → 3 Strava (~1 to 2 weeks) → 4 Library and sharing (ongoing) → 5 Freehand (~1 week).

**Phase 2: Smart fit.** The app searches nearby positions, sizes and rotations and keeps the one that best matches the shape. A first version (position and angle search, top 3 options) is already in the prototype; still to do are size search and the road penalties below.

- Score each candidate by how closely the snapped route follows the outline (e.g. average deviation in metres)
- Penalise doubling back, busy roads and dead ends
- Show the top 3 options as thumbnails to pick from
- "Make it near me" button: fit the shape within a set radius of the user's start point

**Phase 3: Strava connect and scoring.** Users log in with Strava and get their finished runs matched to the planned shape.

- Strava OAuth, reading activities and GPS streams
- Auto-detect which completed run matches a saved shape route
- Overlay run vs target and give a likeness score ("87% pizza")
- Saved routes and run history, which brings in accounts and a small backend (e.g. Supabase)

**Phase 4: Shape library and sharing.** The fun, viral layer.

- Grow to 100+ shapes, plus seasonal packs (pumpkin in October, tree in December)
- Shareable result card: shape, route, score, distance, styled for Instagram stories
- Public route pages so others can run the same pizza
- Community favourites by city

**Phase 5: Freehand.** The original run-shape art planner idea folded in.

- Draw any shape with a finger or mouse and route it
- "You'd need to run X km to draw this" estimate
- Optional finisher medal or badge design per shape

## Risks and open questions

The biggest risk is that shapes stop looking like shapes once snapped to real streets; v1 exists to test that cheaply.

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Shapes unrecognisable after snapping | Core value fails | Favour bold, simple outlines; test 12 shapes in Manchester before adding more |
| Router picks long detours between waypoints | Distance balloons, shape distorts | Denser waypoints; flag legs over 2× straight-line distance |
| Routing API waypoint or rate limits | Long routes fail | Batch requests; cache results; self-host OSRM later if needed |
| Routes through unsafe or unpleasant roads | Bad runs, bad reviews | Foot profile only; Phase 2 penalises major roads |
| Strava API terms change | Phase 3 blocked | GPX export keeps the core working with or without Strava |

**Open questions**

- [ ] Final product name (Shape Run is a placeholder)
- [ ] openrouteservice vs GraphHopper: which handles more waypoints per request on the free tier?
- [ ] Should routes be loops only, or allow A-to-B shapes?
- [ ] Running only, or cycling too (bigger shapes, different road rules)?

## Success metrics

For v1 the only metric that matters is whether you actually go and run one of the routes and it shows up on Strava as a recognisable shape.

| Stage | Metric | Target |
| --- | --- | --- |
| v1 | Shapes recognisable after snapping (Manchester, 8 to 12 km) | 8 of 12 |
| v1 | Routes run in real life | At least 3 different shapes |
| Phase 2 | Users who pick an auto-fit option over manual placement | Over 70% |
| Phase 3 | Average likeness score on completed runs | Tracked; aim to rise as fit improves |
| Phase 4 | Result cards shared per completed run | Over 25% |

## Next: build in Claude Code

The next build moves the prototype into a real web app, then adds "use my location", a start pin and address search. Phases 3 to 5 above (Strava, library, freehand) follow unchanged.

**1. Port the prototype**

- Vite + React + TypeScript; split the single file into modules: shapes, graph loading, router, snapping, auto-fit, scoring, GPX
- Keep the current A\* router and auto-fit; add unit tests for snapping distance and the match score
- Deploy to Netlify, so the site runs on HTTPS (location needs it)

**2. Real map**

- MapLibre GL with free OpenStreetMap vector tiles (e.g. OpenFreeMap), with the outline and route drawn as layers on top
- Keeps place names and landmarks visible, which the prototype lacks

**3. Use my location**

- "Use my location" button using the browser's location feature; asks permission once
- Centres the map, drops the start pin there and places the chosen shape around it
- Downloads the street graph for about 3 km around that point from the Overpass API, using the same filtering and compression as the prototype, and caches it in the browser
- Any city works, not just Manchester
- If permission is refused, fall back to search or a dropped pin with a one-line message

**4. Start pin**

- Tap or long-press the map to set the start
- The loop is reordered so it starts and finishes at the point nearest the pin
- Auto-fit only keeps placements whose route passes within about 150 m of the pin

**5. Address search**

- Search box backed by a geocoding service: Photon or Nominatim (free, OpenStreetMap-based, with usage limits) or Mapbox (paid, better results)
- Picking a result works like "use my location": move the map, set the pin, load streets

**Acceptance criteria**

- [ ] "Use my location" works in Safari on iPhone and Chrome on Android
- [ ] Street data for a new 6 × 6 km area loads in under 5 seconds
- [ ] Route starts within 50 m of the pin on every loop shape
- [ ] GPX imports cleanly into Strava, Garmin Connect and Komoot

**Suggested first prompt for Claude Code:** "Read PRD.md and HANDOFF.md. Port prototype/index.html into a Vite + React + TypeScript app following the module split in HANDOFF.md, keeping behaviour identical. Stop after the port so I can check it in the browser, then we'll add the real map and Use my location."
