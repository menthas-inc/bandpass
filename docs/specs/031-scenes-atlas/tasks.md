# 031 The scenes atlas, in production, tasks

No usability scenarios: this spec has no visual result (judged not applicable in `/plan-feature` phase 7). Tasks are
split by track; within a track, do them in order — most are a layer the next one is built on. Every code task is
test-first (QUAL-3): write the named test, watch it fail for the right reason, then make it pass.

## Background (`ml/jobs/`, `ml/dataset/`, `ml/service/`)

1. **Bring the frozen atlas into the `bandpass-work` bucket.** A deploy-time, production-adjacent action
   (CLAUDE.md): run the four commands under "Getting the frozen files in" in `impl-spec.md`, after the person's
   go-ahead or handed to them to run. Not a code task, no test; it is the input every later Background task needs
   to exercise against something real (or a local fixture pointer/files standing in for it in tests).
   **Done 2026-12-06:** `uvx modal run ml/research/scenes2/app.py::publish_atlas` (v23-ee592b54f0f0), each file read back before the pointer.

2. **`ml/dataset/night_report.py`: `SOFT` and the `scenes2()` report.** Starting test: a new
   `test_night_report.py` (or extend whatever covers this file today — grep first) asserting `SOFT` contains
   `"scenes2_place"` and `"scenes2_cuts"`, and that `finish()`'s `summary["scenes2"]` reads a fixture
   `scenes2/place.json` and a fixture `scenes2/atlas.db`'s `meta` table into `{release, arm, names_at, placed,
   waiting}`, defaulting to `{}` (via the existing `part()` wrapper) when either is absent. Satisfies AC-10.

3. **`ml/jobs/night.py`: `_scenes2()`, `KINDS`, `_empty()`, `CARRIED` removal.** Starting test (in
   `ml/jobs/test_night.py`, mirroring `test_the_candidate_model_in_use_is_brought_and_its_vectors_are_published_last`):
   a fixture `models/scenes2.json` pointer in the fake `work` bucket, asserting `_scenes2()` brings all three named
   files into `$DATA/scenes2/source/` with a size+sha256 check, is a no-op when the pointer is absent, and that
   `_put_atlas` publishes `scenes2/atlas.db` as kind `"atlas"`. A second test asserts `CARRIED`/`_put_scenes` no
   longer reference `state/gammas.json`/`state/levels.npz` (grep-based assertion is enough — this is a deletion).
   Satisfies DEV-1 (reuse table), and removes the research-volume-mount design the tech review flagged.

4. **`ml/research/scenes2/cut.py`'s invariants, pinned.** Starting test: a new small test (in
   `ml/jobs/test_scenes2.py`, the file task 5 below also uses) building a tiny tree (two leaves under one root,
   known populations) and a known fan history, asserting `cut_share`'s exact output — written specifically so that
   swapping `hist` to buyer-weighted or `pop` to unweighted changes the result, catching the impl-spec's stated
   invariants by construction, not just exercising the function. No production code yet; this test alone is the
   deliverable, since `cut.py` itself is reused unmodified.

5. **`ml/jobs/scenes2.py place()`, first-run bootstrap.** Starting test: given fixture `$DATA/scenes2/source/`
   `tree.npz`/`albums.npz` (small, hand-built), running `place()` on an empty `/keep` produces `album.node` equal
   to `tree.npz`'s own `leaf` array (sub-leaf ids, never a coarse-leaf id — the invariant from task 4) and
   `album.frozen = 1` for every one of them. Satisfies the feature-spec's "every album the frozen build itself
   placed" requirement and AC-7's baseline.

6. **`ml/jobs/scenes2.py place()`, weekly placement vote.** Starting test: a fixture `/keep/scenes2/atlas.db`
   with some albums `frozen = 1`, some `node = -1`, and a fixture `$DATA/vectors/vectors.db` `near` table;
   asserting an album with 2 of its nearest 5 frozen neighbours agreeing on one node gets placed there, one whose
   nearest 5 never agree stays `node = -1`, and one with no `near` row at all stays `node = -1` (not an error).
   Satisfies AC-7.
   **Done, 2026-12-06**: the offline hit-rate check (`impl-spec.md`, "Placement's hit rate — measured") ran
   against real data on the research volume; the draft's ≥3-neighbours/majority rule measured 44%, too low to be
   useful (well over half of genuinely new albums would sit unplaced another week with data in hand to place
   them). "2 of the nearest 5 agree" measured 83% on the same data and is what `place()` implements — the
   starting test above already describes the swapped-in rule, not the draft's. A held-out accuracy check against
   the real production tree followed (`impl-spec.md`, "Hit rate is not accuracy"): 79.75% hit rate, 84.5% sub-leaf
   accuracy, 89.0% coarse-leaf accuracy — hit rate alone had not said whether a placement was the *right* one. That
   check also caught `_vote()` taking the nearest 5 neighbours of any kind and only then filtering to frozen,
   rather than the nearest 5 frozen as the starting test and the docstring both describe; fixed, with an explicit
   nearest-wins tie-break for a 2-2 vote.

7. **`ml/jobs/scenes2.py place()`, radio and names.** Starting test: given a fixture atlas with buyer counts,
   asserts `radio` holds `(node, rank, album, buyers)` only (no title/artist columns) for the top 200 by buyers per
   node, including an ancestor node with no album of its own (buyers rolled up from children). A second test,
   given a fixture `names.json` with one `same_as` entry and one malformed entry (a non-string `name`), asserts
   `same_as` writes no row, the malformed entry is skipped (not fatal), and `meta.names_at` updates. Satisfies
   AC-5's data source and the "malformed names file" failure mode.

8. **`ml/jobs/scenes2.py cuts()`.** Starting test: a fixture fan collection against a fixture atlas, asserting the
   written `<fan>.json` is `v: 2` with `nodes` built from `cut_share` (using the task-4 pinned invariants: an
   **unweighted** `hist`), named by the ancestor walk, and that a fan with zero purchases gets `nodes: []` (AC-2,
   as corrected). A second test gives a fan a cut landing on two unnamed sub-leaves under one named leaf, asserting
   the second gets its node id appended in parentheses so the written list never repeats a label.

9. **`ml/service/nightly-server.sh` and `server/nightly-sh.test.mjs`.** Starting test: extend the existing suite —
   replace the `SCENES` constant/position with `SCENES2_PLACE` (day-7 gated) and `SCENES2_CUTS`, both after
   `VECTORS` in the asserted step order (fixes the tech review's step-ordering finding directly: a failing test
   today would show the old position). Add a test mirroring
   `"the vectors are last, published only when they were made, and their failure costs the night nothing"`: a
   `scenes2_place` failure does not stop the night and does not publish `atlas`; a day that is not day 7 never
   runs `scenes2_place` and never publishes `atlas`, but always runs `scenes2_cuts` and publishes `scenes`.

10. **`ml/jobs/Dockerfile`.** Starting check: the existing import-check `RUN` line pattern. Grep (not a test) for
    other readers of `ml/research/lead/scenes/` before touching its `COPY` line — `ml/local/recs.py`'s `predict()`
    still reads it for an unrelated ranker feature, so it stays. Add `COPY ml/research/scenes2/cut.py
    ml/research/scenes2/cut.py` and an import-check `RUN` line for `scenes2.py`.

## Server (`server/`)

11. **`server/scenes.mjs`: the `Atlas` class, `membership()`.** Starting test: `server/scenes.test.mjs` (new),
    given a fixture `atlas.db`, asserts the JS port of `cut.py`'s `assign()` resolves a leaf to its nearest
    ancestor in a given `cutSet`, to the leaf itself when the leaf is in `cutSet`, and to `undefined`/omitted when
    no ancestor is in `cutSet` — three cases, matching `assign()`'s own three return paths. Then `membership()`'s
    `status` field: `"placed"`, `"unplaced"` (`album.node === -1`), `"unknown"` (no `album` row at all). Satisfies
    AC-4, AC-8 (no fan id in the function signature).

12. **`server/scenes.mjs`: `search()`.** Starting test: given a fixture `name` table with one plain match, one
    `"blob"`-flagged match, and one `"not-a-scene"`-flagged node sharing the same alias word, asserts the plain
    match ranks first, the `blob` one is included but ranked below it, and the `not-a-scene` one never appears —
    then a two-word query where the words appear in reverse order in the alias list still matches (AC-5's "any
    order"). No `{deadline, closed}` on this method (the tech review's finding — confirm the signature omits it).

13. **`server/scenes.mjs`: `radio()`, live-querying `like/index.db`.** Starting test: given a fixture `atlas.db`
    `radio` table and a fixture `like/index.db` `ent` table, asserts the answer's `albums` carry title/artist/
    art/track looked up live (change the `ent` fixture between two calls and see the second call's answer change,
    proving it is not cached from the atlas), that an id with no `ent` row is dropped and counted in `dropped`,
    and that an unknown node id answers `{albums: [], dropped: 0}`. Opens its own second read-only handle inside
    this file (not a change to `like.mjs`) — a unit test for the reopen-on-inode-swap behavior, mirroring
    `taste.mjs`'s existing `Night` test, is part of this task too.

14. **`server/main.mjs`: the three new routes.** Starting test: **correction, found while implementing** — `/taste`
    and `/like` have no route tests in `server/main.test.mjs`; each lives beside its own reader class instead
    (`taste.test.mjs`, `like.test.mjs`), grepped and confirmed. The three new routes' tests follow that same shape,
    appended to `server/scenes.test.mjs` (beside the `Atlas` class they call), not into `main.test.mjs` — `POST
    /scenes/album` with >2,000 keys refuses `400`;
    `POST /scenes/search` with 9 words or a 33-character word refuses `400 "q"`; `POST /scenes/radio` with a
    non-integer `id` refuses `400 "id"`; all three answer `404 none` before any atlas is taken, `GET /scenes`'s
    existing tests are unchanged; a happy-path test per route; a log-line assertion that `note()` never contains a
    key, a search word, or a scene name (AC-11, BP-6) — grep the logged line against the fixture's own key/word/
    name values to make the assertion meaningful, not just absence of a specific string. Confirms `WRITES_A_MINUTE`
    alone (no new per-minute counter) still refuses a fan's 61st write in a minute across these routes combined
    with `/like`/`/taste` — one shared-counter test, not three separate ones.

15. **`server/take.mjs`: the `atlas` kind, the `scenes` v2 check.** Starting test: extend `server/take.test.mjs` —
    a fixture `atlas.db` missing the `meta.arm` key is refused; one with fewer than 90% of the in-service file's
    `album` rows is refused (mirroring the existing `#vectors` 90%-floor test); a `scenes` file with the old
    `{ids, pct}` shape is refused, `v: 2` with `nodes: []` is accepted.

16. **`server/serve.mjs`: `FOLDER` gains `atlas`.** Starting test: extend `server/serve.test.mjs` — a `swap("atlas",
    run)` followed by `current("atlas")` round-trips, and `migrate()` creates `scenes2.own` the same way it
    creates `vectors.own` today. This is the task that fixes the tech review's other critical finding; without it,
    task 15's "taken" atlas can never go live, so this task should land before any live-service verification.

17. **`server/ops/app.js`: `STEP` labels and the atlas `pairs()` row.** No test file exists for this page today
    (checked — none of its siblings have one either); this is declarative, not a branch or loop, so ponytail's
    "trivial changes need none" applies. Verify instead by pointing a local `/ops` build at a fixture `/night`
    JSON carrying a `scenes2` key and confirming the row renders.

## After both tracks: live verification

18. **Deploy the jobs** (`modal deploy ml/jobs/app.py`) from a clean copy if another agent/session has uncommitted
    files elsewhere (the task's explicit constraint) — handed to the person or confirmed first (CLAUDE.md:
    production-server commands). Watch Modal spend against the $300/December line (≈$182 before this work) and
    stop to ask before crossing it.
    **Done 2026-12-06:** deployed from main 47257f5 after the night of 12-06 ended (the first try failed: `.dockerignore` left `cut.py` out; fixed with a test).
19. **Deploy the server** (`server/`, to Railway). *Added: tasks 18 and 19 (old numbering) covered only the jobs
    and the first night's verify — the three new routes and `GET /scenes`'s new `v: 2` shape live in
    `server/main.mjs`/`take.mjs`/`serve.mjs`, which only exist in production once the Railway service itself
    redeploys; without this task the next step would read the old server and wrongly call the feature live.*
    Handed to the person or confirmed first, same as task 18 (CLAUDE.md: production-server commands) — confirm
    how this project deploys the server (push to the branch Railway tracks, or `railway up`; not yet written down
    anywhere in this repo) before running anything. In order: task 1 (the bucket upload), task 18 (the jobs), this
    task (the server), then task 20 below (the first night).
    **Done 2026-12-06:** `railway up` from main 47257f5; the three routes answer 401 without a token, an unknown path 404.
20. **Verify the first night's rows**, read back from the live server: `GET /night` (or `/ops`) shows a
    `scenes2_place`/`scenes2_cuts` step and the new `pairs()` row with real numbers; a real fan's token against
    `GET /scenes` returns `v: 2` content; the three new routes answer for a real key/word/node id. This is the
    task's own stated "done" criterion — do not report the feature done without this step having actually run
    against the live service, not just local tests.
    **Done 2026-12-08:** `n-20261207-7352827a` placed (`scenes2_place` 1,786 s, `scenes2_cuts` 6 s) and the server
    took its atlas; the nights of 12-07 and 12-08 cut against it (`scenes2_cuts` 6 to 7 s), and the phone's scene
    filter reads `/scenes/album` live. Next to watch: the first weekly placement under this code, Sunday 12-13.
21. **Write the short API note** for the later radio (Android) and scene-filter (feed/fan pages/Like this) specs
    to build on: the three routes' request/response shapes (already fully specified in `impl-spec.md`'s
    "Interfaces"), the token/auth model, and the one thing a client must handle that no test above exercises for
    them — a key in `AC-4`'s batch answer with `status: "unplaced"` or `"unknown"` is not a bug to retry, it is a
    real, stable answer. **Done, 2026-12-06**: `api-note.md`, written before this task was renumbered from 20.
