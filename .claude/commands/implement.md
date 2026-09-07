---
description: Implement a planned feature from its spec artifacts, test first.
argument-hint: <NNN-slug>
---
Implement the feature in `docs/specs/$ARGUMENTS/`. Read feature-spec.md, impl-spec.md and tasks.md first, and `docs/usability/$ARGUMENTS.md` if it exists.

## Approach
1. Use the `explorer` agent to gather the relevant code context rather than reading broadly in this session. Have it point you at the adapter, its fixture, the reference section, and, for anything visual, the token file and the design-system card.
2. Work tasks.md in order. For each task, the loop is fixed (QUAL-3):
   - Write the test the task names. Run it. **See it fail for the right reason** and say so in one line.
   - Implement the smallest change that makes it pass (DEV-1).
   - Run the suite. Refactor only with it green.
   - Keep the code aligned to the impl-spec. If reality forces a divergence, update the spec in the same step (DEV-2).
   - Mark the task `[~]` then `[x]` in tasks.md as you go.
3. New selector or endpoint? It goes in `src/host/`, with a fixture test against the snapshot in `research/` first (BP-4). If no fixture covers the page, stop and run `/capture-page` before guessing.
4. After each phase, run the full suite, lint and typecheck, and fix failures before moving on.
5. Before declaring done, run in parallel: `code-reviewer` on the full diff; `ux-reviewer` if anything is visible; `host-page-reviewer` if it touches `src/host/`, the manifest, a content script or any Bandcamp call; `security-reviewer` if it touches messaging, storage, our server, rendering of fetched data, or permissions. Resolve or explicitly defer each finding.
6. If the feature has a visual result, build the unpacked extension and run `/usability-test $ARGUMENTS`. Fix CRITICAL and HIGH friction before closing (QUAL-4).

## While you build
- Consume tokens, never retype a value. Brand tokens on Bandpass surfaces, host density inside Bandcamp cards, ochre only on our controls (BP-9).
- Every Bandpass root is shadow DOM, mounted idempotently, and wrapped so its own errors never reach the page (BP-1).
- Nothing important lives in the worker's memory; timers are alarms (BP-8). Writes go local first, sync later (BP-7).
- Fetched text reaches the DOM as text (SEC-1). No `innerHTML` with data in it.
- If the implementation had to diverge from the sketch or the design system, code wins, and the same change appends one entry to `design/decisions.md`, newest at the top, with **Design system impact** filled in. `none` is a valid value; missing is not.
- A manifest change is a spec change: the justification line goes in the impl-spec's Permissions section in the same commit (BP-5).

Stop and ask if the spec is ambiguous or an edge case is not covered. Do not invent product behaviour.

End with: tasks completed, test status, review findings open or deferred, usability findings, and any decision-log entries you added.
