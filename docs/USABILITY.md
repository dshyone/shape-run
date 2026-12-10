# Usability framework

Every user-facing change to Shape Run is audited against Jakob Nielsen's ten usability heuristics before it counts
as done, and the result is recorded in the [audit log](#audit-log) below.

The heuristics are by Jakob Nielsen (Nielsen Norman Group), from
<https://www.nngroup.com/articles/ten-usability-heuristics/> (first published 1994, reviewed 2024). The wording
below is this project's own paraphrase, written as questions to ask of a change. Read the original for the full
explanations and examples.

**What an audit is, and is not.** It is an expert inspection: someone walks through the change with the ten
questions in hand and finds problems a person would likely hit. It is cheap and catches a lot. It is **not**
user testing, so a clean audit never means "users will find this easy". Findings that need real users are marked
as untested.

## How to run an audit

1. Name the change and the user task it affects (for example "a runner in a new city waits for streets to load").
2. Look at the real thing in the running app, not just the code: at a phone size (about 375 px wide) and a laptop
   size (about 1280 by 800), with the keyboard, and with reduced motion on if anything animates.
3. Go through the ten questions below. For each, write down a finding or "no issue", with the evidence.
4. Give each finding a severity (scale below). Fix **blockers and majors** before calling the change done.
   Log minors and cosmetics as open findings.
5. Add a row to the [audit log](#audit-log) and list new findings in the findings table. Then mirror the audit in the
   project's audit trail document (a private Claude doc that also records system, performance and release audits).
6. For a large change, ask someone who didn't write it (a colleague, or a fresh reviewer) to repeat the audit and compare. Record in the log whether an audit was independent.
7. Say in the summary what was checked and what was not (especially anything needing real users).

In Claude Code, the `usability-audit` skill (`.claude/skills/usability-audit/`) runs this procedure.

## Severity scale

| Level | Meaning |
| --- | --- |
| Blocker | Stops people completing the main task, or hides something the project must show (such as the map credit). Fix before shipping |
| Major | Many people will hit it and it costs them real effort or trust. Fix before calling the change done |
| Minor | A real annoyance with a workaround, or it affects few people. Log it and schedule it |
| Cosmetic | Polish only |

## The ten questions, for Shape Run

| # | Heuristic | Ask of every change | Things to watch in this app |
| --- | --- | --- | --- |
| 1 | Visibility of system status | After any action, does the person see within a moment that something is happening, what, and roughly how long it will take? Can they tell when it has finished? | Waits of 30 to 60 seconds for a new area; auto-fit searches; messages that appear off-screen on a phone |
| 2 | Match between the system and the real world | Are words, icons and numbers the ones a runner would use, in an order that makes sense? | "Snap to streets", "Auto-fit", "Shape match %", pace shown as "5:30/km", kilometres vs miles |
| 3 | User control and freedom | Is there a clear way out or back from every state? Can a slip be undone? | Cancelling a long load; clearing the start pin; undoing a moved shape or changed distance |
| 4 | Consistency and standards | Does the same thing always look and read the same, and does it follow conventions people know from maps and fitness apps? | Two kinds of "start" (route start and start pin); button labels; map gestures (pan, pinch, tap) |
| 5 | Error prevention | Does the design stop likely mistakes before they happen, or confirm before anything costly? | Taps that move the shape; targets too large for the downloaded area; leaving while loading |
| 6 | Recognition rather than recall | Is everything needed visible or hinted at the moment it is needed, without remembering earlier screens? | Hints that tap-to-set-pin exists (hidden on phones today); what each score means |
| 7 | Flexibility and efficiency of use | Is there a quick path for experts and a gentle one for newcomers, and more than one way to do key things? | Keyboard access (the map is a canvas); search as an alternative to tapping the map; defaults |
| 8 | Aesthetic and minimalist design | Does every element earn its place, and is the main task clear at a glance? | Number of controls in the rail; long explanatory text; overlays on the map |
| 9 | Help users recognise, diagnose and recover from errors | Does the message say in plain words what went wrong, and offer a next step the person can act on (a button, not just text)? | Location blocked or timed out; no streets in an area; a busy server; failed downloads |
| 10 | Help and documentation | If someone needs explaining, is it short, in the right place and task-focused? | First-time use; what the pin does; what the score means |

**Also check, because they decide whether the heuristics reach everyone:** keyboard use and visible focus; screen
reader announcements (do not announce the same thing twice); colour contrast in light and dark; reduced-motion
preference; touch targets on a phone; and that the required map credit stays fully visible.

## Audit log

Newest first. Finding IDs (F-nn) link to the findings table.

| ID | Date | Change | Heuristics that raised findings | Outcome |
| --- | --- | --- | --- | --- |
| A-009 | 2026-12-10 | New splash screen shown when the page opens (copy: "Clock the km. Make it fun. Make shapes.") | 1, 3, 7 and 8 checked; 2 improved | Full-screen welcome with the app name, a pizza outline drawing itself, the three lines and a status line. Leaves by itself once the first route has snapped (never before 1.5 s, never later than 8 s); Skip button and Esc leave at once; shown once per tab session; page behind is inert while it shows. Two findings, F-25 and F-26. Self-audit. Checked on desktop and at 375 px (dark theme), Skip, and the once-a-session rule. Not checked: light theme on screen, a slow connection, a real phone, a screen reader, whether the copy lands with real users |
| A-008 | 2026-12-09 | The shape's centre dot on the map (reported by the owner while testing on a phone) | 1 and 4 improved; 8 checked | The dark dot in the middle of the shape was a leftover move handle from the prototype; dragging works from anywhere inside the outline, so it was removed. F-24 fixed. Self-audit. Checked on desktop: dot gone, drag still moves and re-snaps the route. Not checked: a real phone, touch dragging |
| A-007 | 2026-12-09 | The map credit on phones (F-18): what the data providers require, and whether the credit stays visible (a release and usability audit) | 1 improved; 8 checked | Read the OpenStreetMap Foundation's guidelines, OpenFreeMap's terms and the OpenMapTiles licence. OpenStreetMap allows the credit to collapse and OpenMapTiles is silent, so the credit is now never collapsed. F-18 fixed and re-rated Minor; one new finding, F-23. Self-audit. Checked at 375, 320 and 1280 px. Not checked: a real phone, contrast measured numerically, any legal review |
| A-002 | 2026-12-09 | Phone fixes: a status bar fixed to the bottom of the screen so messages are seen wherever you are scrolled to; the map scrolls into view when a load starts; and a short "tap to set your start" hint on phones that stays until you use it. Also verified the Netlify badge was switched off | 1, 6 improved; 3, 9 raised new findings; 2, 4, 5, 7, 8, 10 checked | Fixes F-01 and F-05, confirms F-13 resolved. Five new findings (F-18 to F-22). Self-audit, not independent. Checked at 375 x 812 and 1280 x 800 with pointer events (not a real touchscreen). Not checked: a real phone, a real screen reader, keyboard tabbing to the dismiss button |
| A-001 | 2026-12-09 | Loading state for "Use my location": a progress card over the map (three steps, what is happening now, elapsed time, a bar), the map flying to your location, Cancel and Esc, and error cards with Try again | 1, 3, 9 improved; 2, 4, 6, 7, 8, 10 checked; new findings F-14 to F-16 | Fixes F-02 and F-03, and F-04 for loading errors. Self-audit, not independent. Checked at 375 x 812, 768 x 1024, 1024 x 768 and 1280 x 800, with Esc and a pointer click, and a denied location. Not checked: a real screen reader, reduced motion in a browser, or any real user. See below |
| A-000 | 2026-12-09 | Baseline audit of the whole app as it stood (v1.4: map, snap, auto-fit, location, start pin, GPX) | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | 13 findings (F-01 to F-13); see below |

## Findings

Status is **Open**, **Fixed** (with the audit that fixed it), or **Untested** (needs real users).

| ID | Heuristic | Severity | Finding and evidence | Status |
| --- | --- | --- | --- | --- |
| F-01 | 1 Visibility | Major | Status and result messages appear in the control rail. On a phone the rail sits below the map, so after a tap the message is off-screen. Seen in the 375 px layout: the rail starts below a 471 px map | Fixed (A-002): a status bar fixed to the bottom of a phone screen shows each message wherever you are scrolled to |
| F-02 | 1 Visibility | Major | A slow load (30 to 60 s in a new area) showed only a small text line in the rail while the map still showed the old area, so nothing on the map said anything was happening | Fixed (A-001) |
| F-03 | 3 Control | Major | No way to cancel a long wait (finding the location, downloading streets, the auto-fit search) | Fixed (A-001) |
| F-04 | 9 Errors | Major | Errors were a line of text with no way to retry from the message | Partly fixed (A-001): loading and location errors now have a card with Try again. Other errors (clipboard blocked, no room to search) are still status text, see F-01 |
| F-05 | 6 Recognition | Major on phones | The "tap to set your start" hint is hidden on phones (the CSS hides it below 760 px), so the start pin can't be discovered there | Fixed (A-002): a short hint shows on phones and stays until you tap to set a start or drag the shape |
| F-06 | 2 Real world | Minor | Jargon and unexplained numbers: "Snap to streets", "Auto-fit nearby", "Shape match %", and "At 5:30/km" (a fixed pace the user can't change or see explained) | Open |
| F-07 | 4 Consistency | Minor | Two different "start" markers (the pink route start and the blue start pin) can sit apart when the route is not on the pin, and "Start" vs "Start pin" is easy to confuse | Open |
| F-08 | 5 Prevention | Minor | A single tap on the map moves the whole shape when the pin is more than 150 m from the route. A slip causes a big jump, with no confirmation and no undo | Open, untested with people |
| F-09 | 3 Control | Minor | No undo for moving the shape, changing the distance (which clears the route) or picking another shape | Open |
| F-10 | 7 Flexibility | Minor | The pin can only be set by tapping or clicking the map, which is not keyboard-accessible; address search (planned) would add a second way | Open |
| F-11 | 8 Minimalism | Minor | A long explanatory note sits at the bottom of the rail and the rail holds many controls at once | Open |
| F-12 | 10 Help | Minor | No in-context help for first-time use: what the pin does, what the score means | Open |
| F-13 | 1 Visibility | Blocker until resolved | A third-party "Powered by Netlify" badge covers part of the required map credit on the live site | Fixed (A-002): the badge was switched off in Netlify's settings; verified on the live site (no badge, credit fully visible) |

| F-14 | 1 Visibility | Cosmetic | While loading, the same progress is written twice: on the card, and as a small status line in the control rail | Open |
| F-15 | 1, 3 Visibility, control | Untested | The card's behaviour with a real screen reader, and with the reduced-motion setting turned on, has not been checked in a browser; only the markup and CSS were written for them (a hidden live region that updates when the step changes, no animation under reduced motion) | Untested |
| F-16 | 3 Control | Minor | Cancelling while "Find your location" is waiting cannot stop the browser's own permission prompt: a late prompt may still appear, though its answer is ignored | Open |
| F-17 | 1 Visibility | Untested | Whether "New areas take about a minute the first time" reassures people or puts them off, and whether the bar and timer are enough to keep them waiting, has not been tested with real people. The "about a minute" figure is from 33 to 55 second measurements, and slow servers can take longer | Untested |
| F-18 | 1 Visibility | Minor (re-rated from Major) | On phones the map credit collapsed to an "i" button after the first interaction. OpenStreetMap's guidelines allow that, but OpenMapTiles asks for its credit to be visibly shown and is silent on collapsing, so the credit is now never collapsed | Fixed (A-007) |
| F-19 | 3 Control | Minor | Status messages in the new bar fade after 5 to 10 seconds. A slow reader, or someone using zoom, can miss one. The same text stays in the control panel, and the bar can be dismissed, but not paused | Open |
| F-20 | 8 Minimalism | Cosmetic | On laptops the hint pill stays at the top of the map until you drag the shape or tap to set a start (before, it vanished on the first touch), which is a little clutter for someone who never needs it | Open |
| F-21 | 7, 1 Flexibility, visibility | Untested | The new bar and hint have not been tried on a real touchscreen (tap versus pan and pinch), with a real screen reader, or by tabbing to the dismiss button | Untested |
| F-22 | 9 Errors | Minor | Messages that need action ("No room to search here", clipboard blocked) now appear in a bar that fades, instead of staying put. They remain in the control panel, but on a phone that is below the map | Open |
| F-23 | 1 Visibility | Minor | The map credit text is small (11 px) on a pale translucent strip. It reads clearly in screenshots on phone and laptop, but its contrast has not been measured against an accessibility standard | Open |
| F-24 | 4 Consistency | Minor | A dark dot sat in the middle of the shape and looked like a handle or a start marker, but did nothing (dragging works from anywhere inside the outline). With the start pin and the route's Start marker it made three dots close together | Fixed (A-008) |
| F-25 | 1 Visibility | Minor | The splash leaves when the first route has snapped, not when the map tiles have drawn, so on a slow connection someone could see the splash end and then a blank map for a moment | Open (untested on a slow connection) |
| F-26 | 7 Efficiency | Minor | The splash always stays at least 1.5 s, even when the app is ready sooner, so a first-time visitor on a fast connection waits a little for nothing. Skip and Esc are the way out, and it shows once per tab session | Open |

**What the baseline found working well:** buttons change label while working ("Snapping…", "Searching… 42%");
the shape-match score makes quality visible and a poor result is called out in plain words; the pin can be cleared;
errors are written in plain language; the legend names every line on the map; and the map credit is visible on
laptops and phones (apart from F-13).

## A-001: loading state for "Use my location" (2026-12-09)

**Change and task.** A runner in a new city taps "Use my location" and waits 30 to 60 seconds. Before, the only sign was a
small text line in the rail. Now a card on the map shows three steps (find your location, get the streets, place your
shape), what is happening right now, a timer once the wait passes 3 seconds, and a bar; the map flies to where you are
with a pulsing dot; Cancel (and Esc) stops everything and brings the map back to the shape; failures show a card with a
plain explanation and Try again.

**Self-audit, not independent.** Checked in the running app with a simulated slow server, a denied location, Esc and a
pointer click on Cancel, and at four window sizes.

| # | Heuristic | Result |
| --- | --- | --- |
| 1 | Visibility of system status | **Improved.** The wait is now visible on the map itself: which step, what it is doing (checking this device, asking the shared cache, building the area, downloading), how long it has been, and the real percentage during the shape search. The download has no honest percentage, so the bar is indeterminate and no fake figure is shown. After 5 seconds it sets expectations; after 90 seconds it admits the wait is unusual. F-14 (duplicate text) and F-17 (untested reassurance) logged |
| 2 | Match with the real world | No issue found in the new copy: plain words, no codes ("Get the streets", "This area has not been built yet"). Earlier jargon findings (F-06) remain |
| 3 | User control and freedom | **Improved.** Cancel and Esc work at every step and leave the previous map and route untouched, and the map returns to the shape. Found and fixed during this audit: after a cancel the map had stayed over the new city while the route was elsewhere. F-16 logged (the browser's permission prompt cannot be cancelled) |
| 4 | Consistency and standards | No issue found. Cancel and Close use the same ghost button as the rest of the app and Try again the primary style; the pulsing blue dot matches the blue start pin |
| 5 | Error prevention | No new issue. The Locate button is disabled while a load runs, so it cannot be started twice |
| 6 | Recognition rather than recall | No issue found. The steps, the current one and what is being waited for are all visible, so nothing has to be remembered |
| 7 | Flexibility and efficiency | Esc cancels; the card moves keyboard focus to its main button and returns it to "Use my location" afterwards. Reduced-motion styles exist but are unchecked (F-15) |
| 8 | Aesthetic and minimalist design | Found and fixed during this audit: on a phone the card was 296 px tall on a 471 px map and hid the pulsing dot and a zoom button; it is now compact (237 px) and clear of the dot, zoom buttons, legend and map credit. Only the active step shows detail |
| 9 | Recognise, diagnose, recover from errors | **Improved.** A denied location, a timeout, no streets and a busy server each get a title, a plain explanation and a next step; retryable ones have a Try again button, focused so it can be pressed from the keyboard. Found and fixed: the timer used to break across two lines |
| 10 | Help and documentation | No issue found. The card explains itself in context at the moment it is needed (the permission prompt tip appears after 5 seconds) |

**Not checked:** a real screen reader, reduced motion in a browser, a real slow network and server (the wait was simulated), a
real phone, and any real user.

## A-002: phone fixes and the Netlify badge (2026-12-09)

**Change and task.** A runner on a phone taps something and needs to see what happened. The map sits above the controls, so
a message written in the controls was often off-screen (F-01), and the hint that tells people they can tap to set a start
was hidden on phones (F-05). Now: each status message also appears in a bar fixed to the bottom of the screen (phones only;
elsewhere it is hidden but still read out by screen readers); starting a load scrolls the map into view; and phones get a
short hint that stays until you tap to set a start or drag the shape. The Netlify badge was switched off in Netlify's
settings and checked on the live site.

**Self-audit, not independent.** Checked at 375 x 812 and 1280 x 800 with pointer events, a real timer, a simulated slow load,
and a screenshot at each state.

| # | Heuristic | Result |
| --- | --- | --- |
| 1 | Visibility of system status | **Improved.** With the map scrolled out of sight, pressing Snap showed "Snapped in 23 ms..." at the bottom of the screen; a map tap showed "Route now starts 124 m from your pin." with the map on screen. The bar stays closed while the loading card is up (it says the same thing better) and shows the final result when the card closes. Starting a load from a scrolled-down position brought the map to the top. F-18 (the collapsed map credit) was found on the way |
| 2 | Match with the real world | No issue found. "Tap the map to set your start" is how people already talk about maps |
| 3 | User control and freedom | The bar has a dismiss button, and the message is kept in the control panel. It cannot be paused, so F-19 is logged |
| 4 | Consistency and standards | No issue found. The bar uses the same panel colour, border and button style as the rest of the app. Load errors use a card and other messages a bar: two patterns, which F-22 queries |
| 5 | Error prevention | No change. A single tap can still move the shape (F-08) |
| 6 | Recognition rather than recall | **Improved.** The pin hint is now visible on phones from the first screen, stayed after a pan, and disappeared after a real tap, so it teaches the thing it names and no more |
| 7 | Flexibility and efficiency | No issue found in what was checked. Tabbing to the dismiss button and real touch gestures were not tried (F-21) |
| 8 | Aesthetic and minimalist design | The bar is transient and phone-only; the hint takes two lines at the top-left of the map and leaves the zoom buttons clear. On laptops the hint now lingers, which is F-20 |
| 9 | Recognise, diagnose, recover from errors | Messages that need action now fade, which is a step back for them. They stay in the panel, but F-22 is logged |
| 10 | Help and documentation | The hint now gives in-context help on phones. F-12 (nothing explains the score or the pin) stays open |

**Not checked:** a real phone and real touch, a real screen reader, keyboard tabbing to the dismiss button, and any real user.

## A-007: the map credit (2026-12-09)

**Why.** Audit A-002 found that on phones the map credit shrinks to a small "i" button after the first interaction (F-18),
and it had been rated Major without checking what the data providers actually require. This audit checks that, and fixes
what it should.

**What the providers say** (read on 2026-12-09; this is a reading of their published text, not legal advice, and the
providers were not asked):

- **OpenStreetMap Foundation attribution guidelines (adopted 2021-06-25).** For an interactive map the credit should be in a
  corner, and it may fade or collapse after a map interaction, a dismiss or five seconds, provided it was visible to start with
  and the licence information can still be found, for example behind an "(i)" button. The text must name OpenStreetMap and link
  to openstreetmap.org/copyright.
- **OpenMapTiles licence.** Maps built on its schema need to visibly credit OpenMapTiles, in the corner of the map for a
  browsable map. It says nothing about collapsing.
- **OpenFreeMap terms of service (updated 24 November 2026).** They state no attribution format. Their own demo map shows
  "OpenFreeMap (c) OpenMapTiles Data from OpenStreetMap".

**Finding.** The old behaviour was allowed by OpenStreetMap's guidelines, so F-18 was over-rated and is re-rated Minor. The
OpenMapTiles licence leaves a small doubt about collapsing, and removing it costs one setting (`compact: false`).

**Change.** The credit is now always shown in full, including after zooming and panning.

**How it was checked.** In the running app at 375, 320 and 1280 px wide, before and after zooming in and out: the text stays
expanded, sits on one line, is inside the screen and the map, has no toggle button, and does not overlap the legend. The three
links point to openfreemap.org, openmaptiles.org and openstreetmap.org/copyright.

| # | Heuristic | Result |
| --- | --- | --- |
| 1 | Visibility of system status | **Improved.** The credit no longer needs a tap to be seen. F-23 logged: the text is small |
| 2 | Match with the real world | No issue found; plain text |
| 3 | User control and freedom | No issue found; there is no toggle left to manage |
| 4 | Consistency and standards | No issue found; a credit in the bottom corner of the map is the convention |
| 5 | Error prevention | Not affected |
| 6 | Recognition rather than recall | No issue found; the links lead to the licences |
| 7 | Flexibility and efficiency | Not affected |
| 8 | Aesthetic and minimalist design | Costs a 20 px strip along the bottom of the map on phones, accepted because the credit is required |
| 9 | Recognise, diagnose, recover from errors | Not affected |
| 10 | Help and documentation | The links give the origin and licence of the data |

**Not checked:** a real phone, the credit's contrast measured numerically (F-23), and any independent or legal review.

## A-008: the shape's centre dot (2026-12-09)

**Why.** The owner, testing on an Android phone, asked why a dot always sits in the middle of the shape, and why there are two
dots once "Use my location" has placed the pin. The dot was the move handle from the first prototype. In the app you drag the
shape from anywhere inside its outline, so the dot had no job.

**Change.** The handle layer was removed from `src/components/MapCanvas.tsx`. Dragging is untouched, since it never depended on
the dot.

**How it was checked.** On desktop: the dot is gone; dragging the shape moves it and the route re-snaps (8.19 km, 73%); the Start
marker and the legend and credit are still shown. Typecheck, 103 tests and the build pass.

| # | Heuristic | Result |
| --- | --- | --- |
| 1 | Visibility of system status | Improved: fewer markers, so the start is easier to find |
| 2 | Match with the real world | No issue found |
| 3 | User control and freedom | Not affected; the hint still says "drag the shape to move it" |
| 4 | Consistency and standards | **Improved.** A mark that looked interactive but was not is gone (F-24). F-07 (route Start vs start pin) is unchanged |
| 5 | Error prevention | Not affected |
| 6 | Recognition rather than recall | No issue found |
| 7 | Flexibility and efficiency | Not affected |
| 8 | Aesthetic and minimalist design | Improved: one less decorative mark |
| 9 | Recognise, diagnose, recover from errors | Not affected |
| 10 | Help and documentation | The drag hint is the only cue; it stays |

**Not checked.** A real phone and touch dragging. Without the dot there is no visible cue for where the shape's centre is.

## A-009: the splash screen (2026-12-10)

**Why.** The owner asked for a splash or loading screen on landing, with the line "Clocking miles. Make it fun. Make shapes". The
page opens straight onto a map and a control rail while the street data is still loading, so the first seconds show a half-ready
app.

**Change.** New `src/components/Splash.tsx` and `src/lib/splash.ts`, wired in `src/App.tsx`. A full-screen overlay with the
wordmark, a pizza outline that draws itself in the route colour, three short lines and a status line ("Loading the streets…",
then "Still loading the streets…" after 4 s). It leaves by fading out when the first route has snapped, after at least 1.5 s; at
8 s it leaves anyway so a failed load cannot trap anyone; Skip and Esc leave at once. It shows once per tab session. While it is
up, the app behind it is `inert` and focus sits on Skip. The copy was changed from "Clocking miles" to "Clock the km." because the
app shows kilometres everywhere. Reduced-motion users get the finished drawing with no animation.

**How it was checked.** In the browser at desktop and 375 px, dark theme: the splash shows with the drawing starting, leaves by
itself, does not come back after a reload in the same tab, Skip works and had focus, the Skip button is 44 px tall, the page behind
is no longer inert afterwards. Typecheck and 107 tests pass (4 new, for the timing rules).

| # | Heuristic | Result |
| --- | --- | --- |
| 1 | Visibility of system status | Pass: a status line says what is happening; after 4 s it says it is still working. F-25: it does not wait for the map tiles |
| 2 | Match with the real world | Improved: the copy says what the app does in plain words; kilometres match the rest of the app |
| 3 | User control and freedom | Pass: Skip and Esc leave at any time, and the 8 s cap means it cannot trap anyone |
| 4 | Consistency and standards | Pass: same fonts, colours and wordmark as the app, in light and dark tokens |
| 5 | Error prevention | Not affected |
| 6 | Recognition rather than recall | Not affected |
| 7 | Flexibility and efficiency | F-26: a fixed 1.5 s minimum. Mitigated by Skip and once-per-session |
| 8 | Aesthetic and minimalist design | Pass: one drawing, one name, three lines, one status line |
| 9 | Recognise, diagnose, recover from errors | If the street data fails to load, the splash leaves at 8 s and the existing error message shows behind it |
| 10 | Help and documentation | Not affected |

**Not checked.** The light theme on screen (the preview stayed in dark), a slow or offline connection, a real phone, a screen
reader, and whether people understand or like the copy. Self-audit, not user testing.
