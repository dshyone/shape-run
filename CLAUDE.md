# Shape Run

A web app that turns a chosen shape (food, animals, objects) into a runnable route on real streets, exported as GPX for Strava, Garmin and Komoot.

- Read `HANDOFF.md` first: how the prototype works, the graph format, the module split, and known gotchas.
- `PRD.md` is the product plan. Work through its "Next: build in Claude Code" section in order.
- `prototype/index.html` is the working reference implementation. When porting, keep its behaviour and numbers (routing costs, resample step, auto-fit search) the same unless asked to change them.
- Stack: Vite + React + TypeScript, MapLibre GL, deployed on Netlify.
- Stop after each numbered step so the result can be checked in the browser.
- **Usability audit is part of "done".** Before finishing any user-facing change (a screen, control, message, loading or error state, layout, copy or behaviour), run the `usability-audit` skill (`.claude/skills/usability-audit/SKILL.md`): audit the change against Nielsen's ten usability heuristics using `docs/USABILITY.md`, fix blockers and majors, log the audit and its findings there, and report the result in your summary. An audit is expert inspection, not user testing, so never claim users will find something easy.
- **Every audit is recorded in the audit trail.** Whenever you do any audit (a usability heuristic audit, a system or deployment check, a performance measurement against a target, a release or privacy check, or anything similar), update the "Shape Run: audit trail" document (a private Claude doc; its link is in the user's project memory, ask the user if you do not have it) in the same turn: add a row to its Audit log, add or update rows in its Findings table, and add a detail entry saying what was checked, how and what was not checked. Update `docs/USABILITY.md` too for usability audits. Do not put the private link in this repo. Say in the entry if it was a self-audit.

