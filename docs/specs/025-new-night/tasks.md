# 025 tasks

Each task starts with the test named, seen red for the right reason first (QUAL-3). **[H]** is the person's, by hand.
Slice 3 is switched on only after the ship gate (research r7), an independent read of it, and the person's yes
(given 2026-12-03: "Switch if it passes"; the gate passed and the read found nothing blocking). A task that spends on Modal says so.

## 1 · The weekly model and the vectors (AC-1 to AC-6)

*Built 2026-12-03 on main (commits 8009120 to 9f912cf), each task's test seen red first; 1.8 and 1.13 are the deploy and the
first runs. As built, where it differs from the first plan (the impl-spec says the same):*

- *The production training is the research's own `fit`, called with no validation (`ml/cg/run.py`, `val=None`), not a subclass
  split off it: the whole module moved to `ml/cg` and reaches the benchmark only when a run validates. On one epoch its
  weights equal the measured training's (`test_run.py`), and the mutant with another seed is caught.*
- *The weekly model trains on the round's training bucket of fans only (60% by hash), as every measured model did, so the
  validation and locked fans stay unseen by any model: the ranker's weekly gate and a later test window read fans the
  model never trained on, as the research did.*
- *The week's model is a function of its own on Modal (`cg`, Sundays 13:00 UTC, a T4), not a step inside `train`: the two are
  independent until slice 3. Its run id is made from the day and the release, so a restarted container finds its own
  steps on the volume and skips them.*
- *1.11 has no test of its own: the vectors' tests drove it, and each of their guards was checked by a mutant on a copy.*
- *Tests: `node --test server/take.test.mjs` (65), `python3 ml/jobs/test_night.py` (25), `test_pins.py` (6), and with torch
  `uv run --with torch --with lightning --with pandas --with pyarrow --with safetensors --with scipy python ml/jobs/test_cg.py` (8),
  `ml/cg/test_data.py`, `ml/cg/test_fit.py`.*

**The move**

- [x] **1.1 · `ml/cg/` exists and the research still passes.** `data.py`, `model.py` and their tests moved;
  `ml/research/v2-models/train/run.py` imports them. First: both research test files green from the new paths.
- [x] **1.2 · The catalogue saves and loads.** `ml/cg/test_data.py`: a catalogue saved and loaded gives the same row
  for every album, the same codes, and the three id arrays; `np.load` with `allow_pickle=False` reads it; a
  catalogue built again from a release with more purchases gives *different* rows (the reason it is kept). *(AC-2)*
- [x] **1.3 · A fit without validation, tied to the research's.** `ml/cg/test_fit.py`: on the tiny world, CPU, one
  seed, `ml/cg/fit.py`'s last-step weights equal the research `fit`'s; it imports nothing from `bench`; it writes
  `weights.safetensors` and no checkpoint. *(AC-1, decision 4)*
- [x] **1.4 · `lists` reads safetensors.** Same file: the lists from saved weights and a loaded catalogue equal the
  lists from the in-memory model; a pickle handed as weights is refused. *(AC-3)*

**The weekly chain**

- [x] **1.5 · Modal's own limits, read first.** GPU function memory and timeout, a read-only mount, what a preempted
  function restarts with: read on Modal's documentation and written into the impl-spec where it says "checked".
- [x] **1.6 · `prep`, `check`.** `ml/jobs/test_cg.py`: `prep` on a tiny release writes `catalog.npz` and `fans.npz`
  with their sizes and checksums in `files.json`; `check` refuses a weight that is not a number, reports the
  effective rank and the overlap with last week's lists, and in its first four weeks reports without refusing;
  `models/cg.json` is written only after a pass, and `models/current.json` is byte for byte what it was. *(AC-4)*
- [x] **1.7 · A finished step is skipped.** Same file: the chain started again with `prep`'s files present runs
  `prep` no second time; with one file's checksum wrong it runs it again. *(the impl-spec's restart rule)*
- [x] **1.8 · The images.** *(Built and deployed 2026-12-03; `cg` is a function of its own, see above.)* The night's image imports torch (CPU) and safetensors at build and copies `ml/cg/`;
  `Dockerfile.gpu` builds with every package pinned and its import check. `ml/jobs/app.py`: `train` calls
  `cg_train` and waits; `cg_train` holds no secret. **[Modal: one build, one training, about $1.50.]**

**The night**

- [x] **1.9 · The vectors.** `ml/jobs/test_cg.py`: on a tiny release with a saved model, `vectors.db` has a row for
  every catalogue album, unit length, 256 bytes; a new album of a known band has that band's vector; a new album
  with nothing known has no row; a stand-alone track's id is negative; a listed fan's vector uses a purchase made
  after the model's date; `meta` holds the three values; with no `cg.json` nothing is written. *(AC-5)*
- [x] **1.10 · The step cannot fail the night.** `server/nightly-sh.test.mjs` and `ml/jobs/test_night.py` (both pin
  the step names and go red first): `vectors` is last; with it exiting 1 the night ends 0, the lists and the index
  are published, and the report marks the step failed. `night.py`: `KINDS`, `_put_vectors`, `_empty`'s folder,
  `_state` bringing `cg.json`'s files; a `current.json` with no `cg.json` beside it is a night as before. *(AC-5)*

**The server**

- [x] **1.11 · A kind has a check.** `server/take.test.mjs`: the three existing kinds pass as before through
  `KINDS[kind].check` (no `kind !== "like"` left). *(refactor, red by a test that names the member)*
- [x] **1.12 · The vectors' take.** Same file, with a fixture file: taken when sound; refused for a table outside
  the four, a missing `album`, `fan` or `meta`, a blob of another length, an album count a tenth under the one in
  service, a size over the cap; a fan not in the run's list has no row after the take; the file's bytes are not
  touched again after the rename; `back vectors` returns the earlier run. `server/admin.test.mjs`: the usage line.
  *(AC-6)*
- [x] **1.13 · [H] The first week.** One Sunday's chain and one night on Modal, read on `/night`: the step times, the
  file's size, the volume's free space. The estimates in the feature spec's cost section are replaced by these.
  *Read 2026-12-08 off `/night`: the feature spec's "Measured, the first week" paragraph.*

## 2 · Neighbours (AC-7, AC-8)

*Built 2026-12-03 (commit dc5e2e8): `cg.near` on the week's model after its check, `near.bin` beside the weights, and the
night's `vectors` step copies it into the file's `near` table. Tests: `ml/jobs/test_cg.py`.*

- [x] **2.1 · `near`.** `ml/jobs/test_cg.py`: on a tiny model, each album with an id has its nearest in order,
  itself absent, an untitled album absent from both sides, no score in the file; blocks of 2 and of 1,000 give the
  same file. *(AC-7, AC-8)*
- [x] **2.2 · In the night's file.** The `near` table holds one row an album from the week's `near.bin`, and is
  empty before one exists; the take's check passes both. *(AC-7)*
- [x] **2.3 · [H] The first run's time and size** *(2026-12-03: 113 s on the T4, `near.bin` 665 MB; in the feature spec's cost section.)* on the T4, written into the feature spec. **[Modal.]**

## 3 · The new ranker (AC-9 to AC-17) · held on the ship gate and the person's yes

*Built 2026-12-03 (commits 1a2ef6e to 35ee5cd), each test seen red first. As built, where it differs from the tasks' words
(the impl-spec's "As built, slices 2 to 4" says the same):*

- *The code is `ml/local/recs2.py`, reached from `recs.py`'s commands under `BANDPASS_RECS=2`, and its tests are
  `ml/local/test_recs2.py` (nine, run in the jobs' image: LightGBM and Lightning), not `recs.py`'s self-check. The research's
  `rank.py` imports the moved pieces from it.*
- *A list's top says `served` (`cg` or `base`) and, when the model made it, `cg` (the model's run).*
- *The training is `plan`, a `table` step a cutoff, `train`; each table is put when it is whole, so a stopped training goes
  on from them (`ml/jobs/test_train.py`, class `Recs2`).*
- *The sweep: a run a dated pointer or `models/cg.json` names is never swept; pointers 100 days once their table exists, or
  250; tables 230. The 80 and 125 of 3.7 were too short for five cutoffs 28 days apart.*
- *The setting is at a deploy: `JOBS_RECS=2`, `JOBS_RANKER=base`, `JOBS_TRACKS=1` (`ml/jobs/test_pins.py`).*

- [x] **3.1 · The loader.** `recs.py selfcheck`, red first: a stand-alone track is an album of minus its id in the
  graph, in `cases` and in the labels; its first sale is its first purchase; `genre_id` is read; an album bought
  both as an album and by track is one entity. *(AC-9)*
- [x] **3.2 · The calendar.** `selfcheck` (its `train_cutoffs` assertion changes): five anchors 28 days apart, the
  newest 49 days before the gate, every date a Sunday; no anchor's label window reaches the gate. *(AC-11)*
- [x] **3.3 · The moved pieces.** `extras`, `with_cg`, `graded` and `fit` in `recs.py` with the research's own tests
  moved beside them; `rank.py` imports them back and its tests stay green. *(DEV-1)*
- [x] **3.4 · A table from a kept model.** `selfcheck` on the tiny world: `table <date>` with a saved model gives
  every row a score, the model's 600 and 300 as rows, the fans' list beside it; run again it is not rebuilt.
  *(AC-10)*
- [x] **3.5 · Two rankers, and the gate.** `selfcheck`: `cg` uses the four model features and the doubled niche
  label, `base` neither; the gate's niche recall is over targets of albums with 5 to 49 buyers as of the gate's
  date (a hand-made case where the row mask and the target mask differ); the served ranker is scored on its own
  feature list, and a missing feature refuses the comparison; a new ranker a little worse replaces, one clearly
  worse does not, one that fails the guard does not. `ml/jobs/test_train.py`: `PAIR` with and without
  `ranker-base.txt` is brought; a pair with another name is refused. *(AC-11, AC-12, AC-14)*
- [x] **3.6 · The night's branches.** `selfcheck` and `test_night.py`: `serve: "cg"` with a model lists through it and
  writes `ranker` and `cg` at the file's top; a row with no score from the model is ranked, not dropped; no model,
  or `BANDPASS_RANKER=base`, serves the base ranker and says so; neither ranker, BLEND; the list is 200 with
  stand-alone tracks dropped before the cut. *(AC-13 to AC-16)*
- [x] **3.7 · The report and the sweep.** `ml/dataset/test_night_report.py`: the new fields, each a number, a run
  id or an outcome word; `ml/jobs/test_night.py`: no word of a title in them. `server/take.test.mjs`: the history
  line carries them; the sweep keeps models 80 days and tables 125, and never the model in use. *(AC-17, BP-6)*
- [x] **3.8 · The first training.** *(2026-12-03: six dated models on T4s, all checks passed; then the ranker's training `t-20261203-e1cc9035`, 4 h 32 min, gate **replaced**: recall@100 12.10 against the blend's 5.23 on the gate's fans, niche@300 17.92. Times and spend in the feature spec.)* Six calls, one a date. **[Modal: six GPU runs and six tables, about $12, at the
  person's word.]** Then one ordinary Sunday, read on `/night`.
- [x] **3.9 · [H] The switch.** *(2026-12-04: `JOBS_RECS=2`, `JOBS_TRACKS=1` deployed; the night `n-20261204-b8c932d3` served the new ranker with the candidate model, none fell back, the vectors taken; read live the same night. The way back was not tried, at the person's word: "no need to test the way back, just check the latest recs work".)* After the ship gate's entry, the independent read and the person's yes: the pair is
  put, one night is read, `BANDPASS_RANKER=base` is tried once and put back. Status lines on 006 and 022; an entry
  in `docs/tech/decisions.md`.

## 3b · The album's time in the candidate model (research 3, a-cg `agevel-grid7`)

- [x] **3b.1 · Built 2026-12-09, serving since the gate of 2026-12-13.** FINAL gains `album_age`, `album_vel="grid"`, `vel_cell_days=7` (its own
  line in `ml/jobs/cg.py`, turned on 2026-12-11 with `SRC5`, after stage B). Prep keeps each album's first sale and sales before the cutoff (`times.npz`); the weights carry
  the config that trained them (safetensors metadata) and every loader builds from it, a file without one as the untimed
  FINAL; lists and `/taste`'s album vectors read the album's age and week of sales on the list's day, `near` the parts alone.
  A model's kind (`cg.kind`) is in its dated pointer, each table's account and the ranker's `eval.json`: a ranker is fit on
  its gate model's kind only, the runner sets aside a kept table of another kind, and the night feeds the ranker no other
  kind (the base ranker instead). Tests: `ml/jobs/test_cg.py` (17), `test_train.py` (15), `ml/local/test_recs2.py` (10),
  `ml/cg/test_fit.py`, each new test seen red first. Open: the switch-over (dated models of the new kind for the five
  cutoffs and the gate, their tables, a ranker gated) and its read, the person's call.
- [x] **3b.2 · Built 2026-12-11, serving since the gate of 2026-12-13: five more sources for the ranker (research 3, b-all `cg2+src5`).** `recs2.py`
  `sourced`, `more`, `widen`, `cut` (the research's `rank/more.py` and `train/app.py ar_table`, its walk folded into
  `recs.Graph.walk`'s new edge arguments, `take` moved here from `rank.py`): `wdecay`, `wr180`, `wr365`, `knn` (the 200 nearest
  graph fans by the model's fan vectors, `cg.fan_vectors`, in blocks of 64 asking fans), `cart`; their top 300 join the table
  after the night's candidates and the model's 600 and 300; the added rows get their own `recs.cases` call; the model's rank on
  the old rows stays theirs; `take` at the night's lengths; no re-rank. The ranker gains `wr180 wr365 knn cart` and the five
  `src_*` (the arm as fitted). One switch, `cg.SRC5`: a table's and a ranker's kind gains `+src5` (`cg.ranker_kind`), the
  runner sets aside kept tables without it, and the night feeds a ranker its own kind whatever the switch says. FINAL's three
  keys and `SRC5 = True` are one edit in `ml/jobs/cg.py`, on since 2026-12-11. Tests, each seen red: `test_recs2.py` (the cut at T per
  source; the week and night with the switch), `test_cg.py`, `test_train.py`; the parity test is `rank/test_more.py`.
  Not measured: the night's added time and memory at the real fan count.
  **Done 2026-12-14:** the six dated models and five tables of the new kind made, the ranker `t-20261213-3ebeecb8` gated
  and replaced (recall@100 10.78 against the base's 8.60 at 2026-11-08; `ml/research/v3-2x/LOG.md`, switch). The Sunday
  training on its clock was taken back three times and ended on an old ask with no ranker; since c2247b0 a run that began
  in time goes on after a restart and the training is not preemptible (a table with the sources is 78 to 88 minutes), and
  since 4895766 a candidate model's restart can reload the volume (the training closes `times.npz`). The first night's predict step with the sources,
  read 2026-12-14 (night `n-20261214-ba55745d`, ok): predict 770 s and 16.7 GB at its peak with the sources (about 190 to 240 s before), every list served from the cg ranker `t-20261213-3ebeecb8`.

  **The switch-over, both changes together** (FINAL's keys and the sources; the ranker can only be fit on the new kind's
  tables, so every dated model and table of the old kind is stale at deploy: the six days' models and the five kept tables).
  1. Merge, then `JOBS_RECS=2 JOBS_TRACKS=1 modal deploy ml/jobs/app.py`. Nights until Saturday: unchanged (the plain
     model and the ranker fit on it).
  2. Saturday 08:00 EST, on its clock: the week's model of the new kind and up to two dated ones (the gate's and the newest
     cutoff's); about three T4 hours. `models/cg.json` moves to it, so **Sunday's 04:00 night serves the base ranker** (the
     ranker in service is of the old kind and is not fed it).
  3. When it has ended: `modal run ml/jobs/app.py --job dates`, then `modal run ml/jobs/app.py --job cg --as-of d1,d2,d3,d4`
     with the four older `anchors` it prints (three containers at a time, about an hour each: about two hours).
  4. Sunday 06:30 EST, on its clock: the refit makes all five tables and the gate's again (the old ones are set aside),
     fits on the widened rows (b-all: 116 million rows a fit against 83), and gates against the ranker in service scored on
     the same rows. Estimate, not measured: 6 to 8 hours (the first training was 4 h 32 min for five narrower tables) inside the
     10-hour limit. Read it on `/night` and in `eval.json`: `cg_kind` ends in `+src5`, `features` end in the five `src_*`.
  5. Monday 04:00 EST: the new ranker with the new model, if the gate replaced. If it kept the old one, the base ranker
     serves until a Sunday replaces it.
  Spend, from 2026-12-03's measured $9.40 for seven T4 trainings and a first ranker training: about $10 to $15 in all.
  **The way back:** `JOBS_RANKER=base` at a deploy serves the base ranker at once. To undo both, revert the held-back edit
  and deploy; point `models/cg.json` and `models/current.json` back at the previous week's runs (the sweep keeps both for
  80 days); the next Sunday remakes plain tables. With only the sources turned off (`SRC5 = False`), the ranker in service
  keeps its sources until a Sunday fits one without them.

## 4 · Tracks in the list (AC-18 to AC-20)

- [x] **4.1 · The web takes a track item.** *(Built 2026-12-03 on `claude/recs-web-883f7a`. The red was the worker's: `LocalRecsSchema` dropped the list. The page already drew a track card by its `t<id>` key, so the `wiring.test.ts` case named here was green on arrival and pins that; an item naming neither id still fails the list.)* `src/worker/recommend.test.ts`: a list with one item that has a track and
  no album is kept whole (today it is dropped whole: the red); the item's key is `t<id>`.
  `src/recommend/wiring.test.ts`: it draws as a track card, plays the track, and its More like this, Not for me,
  heard and owned marks use that key. *(AC-18, AC-19)*
- [x] **4.2 · The phone takes a track item.** *(Corrected against the Kotlin, 2026-12-03: there is no `SyncTest`;
  the list's tests are `RecsSyncTest` and `RecsTest`. `RecRow` keeps its columns, so there is no migration: a row
  with no album id is the track sold on its own, and its key, type and id follow from that. The plays were built
  in `MainActivity`, out of a test's reach, so they move to `Recs.refs`.)* `RecsSyncTest`: `Wire.recs` returns the
  page with such an item (today null); two tracks are two rows; an album and a track with the same number are two
  rows; an item with neither id is still no page. `RecsTest`: the row is left out, heard and hidden by its own key
  (`t<id>`), which the Not for me set takes, and `Recs.refs` plays it as a track. *(AC-19)*
- [x] **4.3 · The night emits them behind the setting.** *(Built 2026-12-03: `test_recs2.py` test 5; the words come from the dataset's `singles` part.)* `selfcheck`: with `LIST_TRACKS=1` a ranked stand-alone track
  is an item with `track_id`, its own words and no `album_id`, and `closed()` passes it; without, it is dropped
  before the 200. *(AC-18, AC-20)*
- [ ] **4.4 · [H] Both devices updated, then the setting on;** one scenario added to `docs/usability/023-for-you.md`
  and run; an entry in `design/decisions.md`. *(AC-20, QUAL-4)*
