# Notices

## Map and street data

Street data is © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the
[Open Database Licence (ODbL)](https://opendatacommons.org/licenses/odbl/).

- `data/manchester-graph.json.gz` (and its copy in `public/data/`) is a derived database: a simplified walking
  graph of central Manchester built from OpenStreetMap.
- Street graphs the app downloads and caches for other areas are derived from OpenStreetMap in the same way,
  via the public [Overpass API](https://overpass-api.de/).
- The basemap tiles come from [OpenFreeMap](https://openfreemap.org/), using
  [OpenMapTiles](https://openmaptiles.org/) schema and data from OpenStreetMap. The in-app map attribution
  must stay visible.

## Software

Built with React, Vite, MapLibre GL JS, Netlify Functions and Netlify Blobs, and Vitest for tests, each under
its own licence.
