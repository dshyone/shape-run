# Shape Run

A web app that turns a chosen shape (food, animals, objects) into a runnable route on real streets, exported as GPX for Strava, Garmin and Komoot.

- Read `HANDOFF.md` first: how the prototype works, the graph format, the module split, and known gotchas.
- `PRD.md` is the product plan. Work through its "Next: build in Claude Code" section in order.
- `prototype/index.html` is the working reference implementation. When porting, keep its behaviour and numbers (routing costs, resample step, auto-fit search) the same unless asked to change them.
- Stack: Vite + React + TypeScript, MapLibre GL, deployed on Netlify.
- Stop after each numbered step so the result can be checked in the browser.
