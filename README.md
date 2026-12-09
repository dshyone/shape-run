# Shape Run

**Live demo: https://shape-run.netlify.app**

Pick a shape (a pizza slice, a cat, a teapot), place it on a map, and get a running route on real streets that
draws that shape on your GPS track. Export it as GPX for Strava, Garmin or Komoot.

GPS art routes are fun and very shareable, but making one by hand takes hours of clicking point by point.
Shape Run does the searching and the maths; you keep the taste calls (which shape, which of three suggested
placements, whether it stays upright).

## Status

This is a working prototype, not a launched product. Being straight about it:

| | |
| --- | --- |
| Built and tested | 12 shapes, snap-to-streets router, shape-match score, auto-fit search, GPX export, real map, "Use my location", start pin, an on-device street-data cache, a shared cache on Netlify Functions |
| Tests | 77 automated tests, including checks that the code matches the original prototype's results exactly |
| Deployed | Live on Netlify. The shared cache has been verified end to end on one real area (Bristol); the 14-city prewarm has not been run |
| Not tested yet | Use on a real phone, GPX import into Strava / Garmin / Komoot, and any testing with other runners |

## Try it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run build      # typecheck and production build
```

Central Manchester works out of the box (its street graph is bundled). "Use my location" downloads streets for
other cities from the public Overpass API, so it needs a network connection and can take around 30 seconds
the first time in a new area. The shared cache (`netlify/functions/`) only runs on Netlify; without it the app
falls back to downloading directly.

## How it works

1. **Shapes** are outlines in a 100 by 100 box. A shape is placed, scaled and rotated onto the map.
2. **Snapping** resamples the outline into waypoints, moves each to its nearest street junction and routes
   between them with an A* search whose cost favours streets near the outline.
3. **Scoring** measures the average gap between route and outline as a percentage of shape size.
4. **Auto-fit** tries hundreds to over a thousand placements and angles, polishes the best few, resizes each to the
   target distance and offers the top three.
5. **Start pin** re-cuts the loop to start where you are, anchors the shape on the pin and limits auto-fit to
   routes that start within 150 m of it.
6. **Street data** comes from the first place that has it: the bundled Manchester graph, then the browser's own
   cache, then the shared cache, then the Overpass API. Only the centre of a roughly 1 km grid cell leaves your
   device, never your exact position.

## Where to read more

- [`PRD.md`](PRD.md): the product plan, goals, risks and success metrics.
- [`HANDOFF.md`](HANDOFF.md): how everything works, every design decision with its evidence, measurements,
  and known gaps. Start here to see what was learned.
- [`prototype/index.html`](prototype/index.html): the original single-file prototype that the app was ported
  from. The ported code is checked against it in `tests/`.
- [`NOTICE.md`](NOTICE.md): data and licence attributions (OpenStreetMap, OpenFreeMap).

## Stack

React, TypeScript and Vite; MapLibre GL with OpenFreeMap tiles; Vitest; Netlify Functions and Blobs for the
shared cache. `scripts/build-graph.mjs` needs Node 22.18 or newer (it runs the TypeScript directly).

## About this repository

Shape Run was designed and directed by Chukwuka and built with Claude Code (Anthropic's coding agent), which
is credited as co-author on the commits. The project was developed as one working folder, and this git
history was organised afterwards into layers (documents, routing core, auto-fit, street data, shared cache,
interface) so it reads in a sensible order. The commit dates are therefore the date the history was written,
not when each piece was first built.

No licence has been chosen yet, so all rights are reserved for now.
