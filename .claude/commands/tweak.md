---
description: Make a small adjustment to a feature and keep its specs in sync.
argument-hint: <what to change> (optionally: NNN-slug)
---
Small change: **$ARGUMENTS**

This is a minor adjustment, not a re-plan. Do not spin up the planning agents.

1. Locate the affected feature folder in `docs/specs/`. Ask if it is unclear which one.
2. Write or adjust the test first, see it fail, then make the smallest code change that achieves it (QUAL-3, DEV-1).
3. **Spec sync, required.** Update the affected feature-spec.md, impl-spec.md and tasks.md so they still describe reality (DEV-2). If the tweak changes behaviour or acceptance criteria, that edit is part of this task and is not optional.
4. **Decision log, if it has a visual result.** If the change diverges from the design, append one entry to `design/decisions.md`, newest at the top, under today's date, with **Design system impact** filled in. If it changes a token value, the change goes in `design/bandpass-brand/` and the generated token file in the same commit. A token value must never exist in two versions (BP-9).
5. Run the suite, lint and typecheck.
6. If it touches `src/host/`, the manifest or a Bandcamp call, run `host-page-reviewer`. If it touches messaging, storage, our server, rendering of fetched data or permissions, run `security-reviewer`.
7. If it moves or restyles a visible control, note it for the next `/usability-test` in `docs/usability/log.md` under "pending".

If this turns out to be a major change (a new surface, a new Bandcamp dependency, a new permission, cross-feature impact), stop and tell me. It should go through `/plan-feature` instead.
