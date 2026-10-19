# 014 What the research recommends, tasks

Each task names its failing test first (QUAL-3). Every test below was run and seen red before its code (2026-10-19).

## Background

- [x] **L1** The walk at alpha 0.5: `learned.test.ts` "walkFrom at alpha 0.5 divides each step by the square root of the degree". AC-7, AC-8.
- [x] **L2** Fusion: `learned.test.ts` "fuse: 1/(10 + rank) from 012's order and 0.5/(10 + rank) from the walk's…", the research's own self-check numbers (`final/locked.py`). AC-7.
- [x] **L3** The walk lists at serving: `learned.test.ts` "serving: the walk's list (penalty 0.25) and New to me (penalty 0.2, no album of a band the person has bought or wished)…" "labels: no walk lists", and "Seed's Recent window bounds both walk lists" (added after the code review; seen red with the window filter removed). AC-7, AC-8, AC-9.
- [x] **M1** Coin slots: `model.test.ts` "coinSlots: one position a page where 012 and the fused order disagree, a fair coin…" (one slot a page, only where they disagree and 012's album is not listed, both outcomes over 400 seeds, reproducible). AC-2.
- [x] **M2** Track buyers: `model.test.ts` "trackBuyers: per album, its tracks with the fans in the graph who bought them on their own…". AC-10.
- [x] **M3** `generate`: `model.test.ts` "Albums: the fused order with its coin slots, a New to me list…" and "Labels: no New to me list and no slots". AC-2, AC-7, AC-8.
- [x] **X1** Version and origins: `metrics.test.ts` "the version is 014; New to me with Albums has its own origin". AC-6.
- [x] **X2** Build log: `metrics.test.ts` "a Build record keeps time, version, source, the lists and the slots, the newest thirty, under its own metrics key". AC-1, AC-4.
- [x] **X3** Impressions log: `metrics.test.ts` "impressions: key, position, time, origin and Build, refused unless well formed, the newest five thousand". AC-3, AC-4.
- [x] **X4** Report: `metrics.test.ts` "the report counts the cards drawn per origin…"; `Metrics.test.tsx` reads `metrics:imp:`, draws Shown, names New to me. AC-5.
- [x] **B1** Hub: `worker/recommend.test.ts` "014: the result record keeps New to me and each card's track buyers; the Build is logged…; drawn cards from the page land in the impressions log". AC-1, AC-3, AC-4, AC-8, AC-10.

## Host page

- [x] **A1** Adapter: `release.test.ts` "014: keeps an album's featured track id, the fixture's being its track 2; none for a single track, a null one, or none given". AC-10.
- [x] **A2** Cache: `releaseCache.test.ts` "014: keeps the featured track id across a write and a read, at the same projection version". AC-10.
- [x] **U1** New to me's list: `wiring.test.ts` "014 AC-8: with Albums, New to me draws the Build's own walk list…" and "a record from before 014 has no New to me list: the chip filters". AC-6, AC-8.
- [x] **U2** Lead track: `wiring.test.ts` "014 AC-10: an album card plays from its lead track…" and "with no buyers the featured track leads, and the start is said aloud; a featured id not on the album is ignored". AC-10.
- [x] **U3** Impressions: `wiring.test.ts` "014 AC-3: each drawn release card is sent once with its position…". AC-3.

## Review fixes (2026-10-19, the starting session's review)

- [x] **R1** (MUST) A resume of a paused card announced a false start: the announcement is now for a fresh start only, and said from the track the player reports, not the cache's lead. `wiring.test.ts` "014 review: the announcement follows the track the player actually started on, and a resume of a paused card says nothing" (each half seen red alone).
- [x] **R2** Band id 0: the hub no longer builds an item from a buyer list that kept band 0, and `fetchRelease` refuses it before any call. `worker/recommend.test.ts`, `release.test.ts` "014 review: …band id of 0…".
- [x] **R3** Play on a card the 120-release cap left unasked says "Bandpass has asked Bandcamp for as many releases as it will this visit". `wiring.test.ts` "014 review: Play on a card the per-visit release cap…".
- [x] **R4** Impressions: a row already stored for its Build, origin, key and position is dropped (two tabs), and rows past the thirty-day report window go. `metrics.test.ts` "014 review: a row already stored…".

## Docs

- [x] **D1** `feature-spec.md`, `impl-spec.md`, this file, `docs/usability/014-research-rankers.md`, the line in `docs/specs/README.md`.
- [x] **D2** On main (shared state, not edited from the worktree): the design log entry at the end of `impl-spec.md` into `design/decisions.md`; a `docs/tech/decisions.md` entry ("014: the Albums order is RRF(012, RP3 b0.25); New to me is RP3 b0.2 masked; logs under `metrics:builds:` and `metrics:imp:`, one writer"); `CLAUDE.md` status.

## Open after the build

- [ ] **U4** The live pass: `docs/usability/014-research-rankers.md` with the person. QUAL-4.
- Track-buyer coverage on the person's real graph is unmeasured: count how many served albums carry `trackBuyers` in the first Builds' result records. If it is near zero, the lead is "featured, else track 1" in practice and that is fine.
- The research's harm checks read off the options page: early skips for `albums@014` against `albums@012.2`, `newtome@014` against the Albums list, at the horizons in FINAL's table (O3 at about 390 first plays per arm, O4 at 392).
- O2 (two-team draft) and BLEND as a challenger: not built; their own spec when the person wants them.
