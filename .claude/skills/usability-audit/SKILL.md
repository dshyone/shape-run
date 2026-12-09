---
name: usability-audit
description: Audit a user-facing Shape Run change against Jakob Nielsen's ten usability heuristics before calling it done, and record the result. Use whenever you add or change anything a person sees or does in the app (a screen, control, message, loading or error state, layout, copy, or behaviour), and when asked to review usability or run a heuristic evaluation.
---

# Usability audit (Nielsen's 10 heuristics)

The project rule: **no user-facing change is finished until it has been audited and the audit is logged.**
The canonical content (the ten questions tailored to Shape Run, the severity scale, the audit log and the
findings table) lives in `docs/USABILITY.md`. Read it first; do not restate it from memory.

Source of the heuristics: Jakob Nielsen, Nielsen Norman Group,
https://www.nngroup.com/articles/ten-usability-heuristics/ . Always keep that credit when quoting or summarising
them, and paraphrase in your own words rather than copying their text.

## Procedure

1. **Name the change and the task.** One line: what changed, and which user task it affects.
2. **Look at the real thing.** Run the app (`shape-run-app` in `.claude/launch.json`, or the live site) and check it
   at about 375 px wide (phone) and about 1280 by 800 (laptop). Use the keyboard. Turn on reduced motion if
   anything animates. Do not audit from the code alone.
3. **Walk the ten heuristics** using the questions in `docs/USABILITY.md`. For each, write a finding with its
   evidence, or "no issue". Also run the "also check" list (keyboard, screen reader, contrast, reduced motion, touch
   targets, map credit visible).
4. **Rate each finding** with the severity scale. Fix blockers and majors before saying the change is done.
   Log minors and cosmetics as open findings with the next ID (F-nn).
5. **Record it in two places.** (a) Add a row to the audit log (next ID A-nnn) and add or update rows in the findings
   table in `docs/USABILITY.md`; if a finding from an earlier audit is now fixed, mark it Fixed with this audit's ID.
   (b) Update the project's audit trail document, the private Claude doc "Shape Run: audit trail" (its link is in the
   user's project memory; ask the user if you do not have it): add the same row to its Audit log, update its Findings
   table, and add a detail entry (change and task, how it was checked, the ten-row result, what was not checked). Never
   put that private link in this repo.
6. **For a large or risky change, offer fresh eyes.** An author auditing their own work is biased. Tell the user the
   audit was a self-audit and offer an independent one (a separate reviewer who sees only the change, screenshots or
   URLs and `docs/USABILITY.md`, not your conclusions). Do not start another agent unless the user agrees. Record in
   the log whether the audit was independent.
7. **Report it.** In the summary to the user, include a compact ten-row result (heuristic, finding or "no issue",
   fixed or logged), and say plainly what was not checked.

## Honesty rules

- An audit is an expert inspection, not user testing. Never write "users find this easy" or "usability is
  validated". Anything that needs real people goes in as **Untested**.
- Do not mark a heuristic "no issue" without having looked at the running app for it.
- Do not hide a finding because fixing it is inconvenient: log it, with its severity.
- If a change makes an existing finding worse, say so.

## Other audits go in the same trail

The audit trail also records non-usability audits (system and deployment checks, performance measurements against a
target, release and privacy checks). This skill covers usability, but any audit you do on this project must be added
to the audit trail document in the same way: a log row, findings, and a detail entry that says what was and was not
checked.

## Keep the case study and README in step

When an audit is significant (a new pattern, a major fix, or a surprising finding), add it to the case study's
usability section and the decision log. Keep wording honest about evidence versus assumption.
