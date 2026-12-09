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
5. Add a row to the [audit log](#audit-log) and list new findings in the findings table.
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
| A-001 | 2026-12-09 | Loading state for "Use my location": a progress card over the map (three steps, what is happening now, elapsed time, a bar), the map flying to your location, Cancel and Esc, and error cards with Try again | 1, 3, 9 improved; 2, 4, 6, 7, 8, 10 checked; new findings F-14 to F-16 | Fixes F-02 and F-03, and F-04 for loading errors. Self-audit, not independent. Checked at 375 x 812, 768 x 1024, 1024 x 768 and 1280 x 800, with Esc and a pointer click, and a denied location. Not checked: a real screen reader, reduced motion in a browser, or any real user. See below |
| A-000 | 2026-12-09 | Baseline audit of the whole app as it stood (v1.4: map, snap, auto-fit, location, start pin, GPX) | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | 13 findings (F-01 to F-13); see below |

## Findings

Status is **Open**, **Fixed** (with the audit that fixed it), or **Untested** (needs real users).

| ID | Heuristic | Severity | Finding and evidence | Status |
| --- | --- | --- | --- | --- |
| F-01 | 1 Visibility | Major | Status and result messages appear in the control rail. On a phone the rail sits below the map, so after a tap the message is off-screen. Seen in the 375 px layout: the rail starts below a 471 px map | Open |
| F-02 | 1 Visibility | Major | A slow load (30 to 60 s in a new area) showed only a small text line in the rail while the map still showed the old area, so nothing on the map said anything was happening | Fixed (A-001) |
| F-03 | 3 Control | Major | No way to cancel a long wait (finding the location, downloading streets, the auto-fit search) | Fixed (A-001) |
| F-04 | 9 Errors | Major | Errors were a line of text with no way to retry from the message | Partly fixed (A-001): loading and location errors now have a card with Try again. Other errors (clipboard blocked, no room to search) are still status text, see F-01 |
| F-05 | 6 Recognition | Major on phones | The "tap to set your start" hint is hidden on phones (the CSS hides it below 760 px), so the start pin can't be discovered there | Open |
| F-06 | 2 Real world | Minor | Jargon and unexplained numbers: "Snap to streets", "Auto-fit nearby", "Shape match %", and "At 5:30/km" (a fixed pace the user can't change or see explained) | Open |
| F-07 | 4 Consistency | Minor | Two different "start" markers (the pink route start and the blue start pin) can sit apart when the route is not on the pin, and "Start" vs "Start pin" is easy to confuse | Open |
| F-08 | 5 Prevention | Minor | A single tap on the map moves the whole shape when the pin is more than 150 m from the route. A slip causes a big jump, with no confirmation and no undo | Open, untested with people |
| F-09 | 3 Control | Minor | No undo for moving the shape, changing the distance (which clears the route) or picking another shape | Open |
| F-10 | 7 Flexibility | Minor | The pin can only be set by tapping or clicking the map, which is not keyboard-accessible; address search (planned) would add a second way | Open |
| F-11 | 8 Minimalism | Minor | A long explanatory note sits at the bottom of the rail and the rail holds many controls at once | Open |
| F-12 | 10 Help | Minor | No in-context help for first-time use: what the pin does, what the score means | Open |
| F-13 | 1 Visibility | Blocker until resolved | A third-party "Powered by Netlify" badge covers part of the required map credit on the live site | Open: needs the Netlify setting changed or the credit moved |

| F-14 | 1 Visibility | Cosmetic | While loading, the same progress is written twice: on the card, and as a small status line in the control rail | Open |
| F-15 | 1, 3 Visibility, control | Untested | The card's behaviour with a real screen reader, and with the reduced-motion setting turned on, has not been checked in a browser; only the markup and CSS were written for them (a hidden live region that updates when the step changes, no animation under reduced motion) | Untested |
| F-16 | 3 Control | Minor | Cancelling while "Find your location" is waiting cannot stop the browser's own permission prompt: a late prompt may still appear, though its answer is ignored | Open |
| F-17 | 1 Visibility | Untested | Whether "New areas take about a minute the first time" reassures people or puts them off, and whether the bar and timer are enough to keep them waiting, has not been tested with real people. The "about a minute" figure is from 33 to 55 second measurements, and slow servers can take longer | Untested |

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
