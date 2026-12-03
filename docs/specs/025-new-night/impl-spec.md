# 025 The new night, implementation spec

Four slices, each a deploy of the jobs and at most one of the server or the clients. The gate is in the feature
spec: PASS for slices 1, 2 and 4; slice 3 is planned here and held on the ship gate and the person's yes. Lines
cited were read on 2026-12-03. Figures marked *estimate* are replaced by the first run's own. Reviewed by the
project lead the same day; what that changed is at the end.

## Where the code lives

- **`ml/cg/`**, new: `data.py` and `model.py` moved from `ml/research/v2-models/train/` with their tests, and
  `fit.py`: the model's training step and loss, `lists`, and a `fit` with no validation. Nothing in `lists`, in the
  model's construction, or in the serving and training examples reads the benchmark; only the validation hook and
  `fit`'s scoring tail do (`run.py:207-217`, `:325-334`), and they stay in the research's `run.py`, which becomes a
  subclass over `ml/cg`. The measured run never stopped early (its patience was 100,000 checks), so a fit that runs
  40 epochs and keeps the last step is the same training. **One test holds the two together:** on a tiny world on
  CPU with one seed, the production fit's last-step weights equal the research fit's.
- **`ml/local/recs.py`** gains `extras`, `with_cg` and `graded` from the research's `rank.py`, and `rank.fit`
  (`rank.py:159-172`: a list of tables, a feature list, a grade and its gain), which `recs.train` becomes a caller
  of. `rank.py` then imports them back. `take` is not moved: a table built at the chosen widths needs no cut.
- **`ml/jobs/cg.py`**, new: the commands below. `ml/jobs/Dockerfile` copies `ml/cg/` (it copies named folders only).

## Files, and why none of them is code (AC-2, AC-3)

| File | Form | Made | Read by |
| --- | --- | --- | --- |
| `weights.safetensors` | the parameters only: the embedding tables, the encoder, the temperature (about 285 MB; the catalogue's tensors are not in a state dict, and the optimiser's moments, which triple a checkpoint, are not kept) | weekly | night, later weeks |
| `catalog.npz` | `allow_pickle=False`: `albums`, `count`, `id_of`, `band_of`, `label_of`, `genre_of`, the three arrays of ids those codes index (`band_ids`, `label_ids`, `genre_ids`, which `pd.factorize` returns and `data.py:33-34` drops today), `T`, `min_buyers` | weekly | night, later weeks |
| `fans.npz` | the training fans' purchases as the arrays `data.Fans` holds | weekly, CPU step | the GPU step |
| `health.json` | AC-4's figures | weekly | the report |
| `near.bin` | for each album with an id of its own, its key and 100 int64 keys in order | weekly | night |
| `tables/<date>.parquet`, `<date>.fans.json` | a cutoff's ranker table and the fans it was made for | weekly | later weeks |
| `ranker.txt`, `ranker-base.txt`, `eval.json` | LightGBM's text form, twice | weekly | night |
| `vectors.db` | SQLite, integer keys (an album's id; minus a stand-alone track's): `album(id integer primary key, v blob)`, `fan(id integer primary key, v blob)`, `near(id integer primary key, v blob)`, `meta(k text primary key, v)` | night | server |

Each file carried between runs is listed with its size and SHA-256 in a manifest the next run reads first, and is
brought with `_bring_file`, which refuses a mismatch (`night.py:157`). `lists` loads weights with `torch.load(...,
weights_only=False)` today (`run.py:242`): the moved one reads safetensors into a model built from the image's code.

**Two pointers, two writers, no merge.** `models/current.json` stays the ranker pair's and is written whole by the
training's last step, as now (`train.py:36`). The candidate model in use is `models/cg.json` (`{ run, trained_at,
files }`), written only by the weekly check when a model passes. `_state` brings both; neither writer touches the
other's file.

## Slice 1: the weekly model and the vectors

**One weekly chain, under the training's run.** `ml/jobs/app.py`'s `train` (Sundays 11:30, the run id the server
asked for at 08:50) runs the steps in order and is the only scheduled function; the GPU step is a second function
it calls and waits for, so nothing races and everything is under `models/<t-run>/`:

1. `cg.py prep` (CPU): the newest whole release → `catalog.npz` (`T` the release's last purchase plus one) and
   `fans.npz`. Not on the GPU: building them in pandas while a T4 idles is paid for nothing.
2. `cg_train` (function, `gpu="T4"`, memory `(16_384, 65_536)` as the research's GPU function, `Dockerfile.gpu`:
   the night's pins plus CUDA torch and lightning, every package pinned, an import check at build): `fit` for 40
   epochs with the round's final settings held as constants → `weights.safetensors`. It mounts the run's folder and
   holds no bucket key; the chain publishes.
3. `cg.py check` (AC-4): no non-finite parameter; `model.effective_rank` of the item vectors within 20% of the
   model's in use; for the listed fans, the mean share of a first 100 also in last week's at least 0.3. *Both bands
   are estimates set from the first four weeks' own numbers; until then the check reports and does not refuse.* A
   model that passes is put and `models/cg.json` written last.
4. (slice 2) `near`. 5. (slice 3) the ranker's steps.

**A step is not run twice (new work, not the runner's today).** `nightly-server.sh` reruns every step on a restart.
The weekly chain gets its own guard: a step whose outputs are in `models/<t-run>/files.json` with matching
checksums is skipped. Modal restarts a preempted function from the top; R5b paid for that twice (2026-12-03).

**The night.** One step, **last, after `like`**, and written so that its failure is reported and costs nothing
above it (`nightly-server.sh` runs under `set -eu`, and its own comment at the index's step says why last):
`step vectors python ml/jobs/cg.py vectors || true`, then `after vectors`. It loads the model in use and its
catalogue; `data.stale(C, cat, T_night)` gives the catalogue with the night's date and the purchases of albums it
knows, so a listed fan's vector is from their purchases up to tonight; every catalogue album's vector is four
table lookups and a sum; an album or stand-alone track the release has and the catalogue lacks is appended with id
0 and its band, label and genre codes where their ids are in the kept arrays (code 0, the zero vector, where not),
and **gets no row if all three are unknown**. Vectors are normalised; `meta` holds `built_at`, `cg_run`, `dim`.
With no `cg.json` the step writes nothing. Two new albums of one band with no other known part have the same
vector; 026 breaks ties by the list's order. `night.py`: `KINDS` (`:17`) gains `vectors`, `_put_vectors` uses
`_files`, `_empty` (`:141`) makes the folder, `_state` brings `cg.json`'s files into `<data>/cg/` with their
`trained_at`.

**Server.** `server/take.mjs`: each entry of `KINDS` (`:15`) gains a `check` (the per-fan JSON check, the index's,
the vectors'), which replaces the three places that branch on `kind !== "like"`. The vectors' check, in the shape
of `#index` (`:165-181`): read-only, `trusted_schema` off; no table or index outside `album`, `fan`, `near`,
`meta`, and the first, second and fourth present; `meta.built_at` and `cg_run` there; ten sampled `album.v` are 256
bytes; `album`'s count not a tenth under the one in service. Before the folder's rename (`:126`), once: `delete
from fan where id not in (the run's listed fans)`; a kept older run loses its rows when it is swept (two runs,
about a day). `KINDS.vectors.max` is 2 GB. `server/serve.mjs`' `FOLDER`, `server/admin.mjs`' usage line and its
test gain the kind. **Size:** about 0.55 GB a run with albums alone, about 1.1 GB with `near`, two runs kept:
2.2 GB of the volume, checked against `/night`'s own `free_mb` before slice 2 is switched on.

## Slice 2: neighbours

`cg.py near`, on the GPU function after `check`: the id-bearing albums' vectors against themselves in blocks, the
top 101 of each, itself dropped; an album with no title in the release's words is dropped from both sides. About
625,000 albums (v18's count with five or more buyers) times 100 int64 keys: 500 MB. The night copies it into
`vectors.db`'s `near`, one blob a row; before a `near.bin` exists the table is empty. *Estimate: 15 to 30 minutes
on the T4, measured on the first run; past 45, the block size and the count are the two knobs.*

## Slice 3: the new ranker

**The loader (AC-9).** `recs.load` (`recs.py:60-63`) reads `item_type`, `item_id` and `genre_id` too, stops dropping
rows with no album, and keeps a stand-alone track as an album whose id is minus the track's, as `bench.purchases`
does (`bench.py:40-49`). `cases` takes an album's first sale from `albums.parquet` (`recs.py:166`), which has no row
for such an id: for ids it lacks, the first sale is the first purchase in `C`, as the research computed it for
every album (`rank.table`). `shortcut:` `C["ent"]` already uses negative numbers for a band's subscription
(`recs.py:66`); the two never meet (scenes alone read `ent`), and they get separate columns if anything else does.

**The calendar (AC-10, AC-11).** `N_CUTOFFS, CUTOFF_STEP, GATE_GAP = 5, 28, 49`; `pick_gate` snaps its newest date
back to a Sunday and steps seven days (`recs.py:279-281`), so every date is a kept model's.

**The weekly steps, after `near`,** in a function with the research's sizes (`cpu=8`, memory `(32_768, 131_072)`:
the training's 32 GB cap today is under a table of 16 million rows and a fit of 70 million; the first run's peak
is measured and pinned):

1. `recs.py table <anchor>` for the one new anchor (the gate's date minus 49 days), with that week's kept model:
   `lists` for the date's 12,000 training fans gives each fan's 600 and 300; `cases(..., extra=extras(L))` builds
   the rows; `lists` again, with `want` the table's own rows, scores every row; `with_cg` joins them; labels;
   `tables/<date>.parquet` and the fans' list. *Estimate: 35 minutes.*
2. `recs.py table <gate>`: the same for the gate's 3,000 validation fans with the gate week's model (the nearest
   earlier week's if that Sunday was missed, said in the report). Not kept past the fit.
3. `recs.py train`: two rankers through `rank.fit` over the five anchors' tables: `cg`, every row, `FEATURES + ["cg",
   "cg_rank", "src_cg", "src_thin"]` (the four the gate's arm was measured with), a purchase of an album with
   under 50 buyers at twice the gain; `base`, the rows the walk, EASE or the new releases named, `FEATURES`, the
   plain label.
4. **The gate (AC-12).** The served ranker scores the gate table on the feature list in its own `eval.json`
   (`recs.py:351`, `:388`); if the table lacks one of them the comparison is refused and the served pair stays.
   `labels` (`recs.py:248`) returns the future purchases themselves, not only their count, so the gate has both
   denominators: all, and those of albums with 5 to 49 buyers as of the gate's date. `recall_at` takes a mask. The
   paired bootstrap inside `train` (`:344-347`) moves to module level. `eval.json`'s `serve` is `"cg"`, `"base"`,
   or `"blend"`, with the gate's numbers; `night_report.accuracy()` reads the new domain.
5. `put`: `ranker.txt`, `ranker-base.txt`, `eval.json`, `current.json` last. `PAIR` (`night.py:16`) gains
   `ranker-base.txt` as optional: the check at `:176` becomes "no name outside `PAIR`, the two there today
   present", so a pair from before this spec is brought, not refused (AC-14).

**The first training** has no kept weeks. `modal run … cg --as-of <date>` is one call a date (prep, train, no
check), six calls: the five anchors and the gate's week. Not one function: six trainings are seven hours against a
six-hour limit. From the second week on, step 1 finds its model among the kept.

**The night (AC-13, AC-14).** `predict` (`recs.py:379`): with `serve: "cg"` and a model in `<data>/cg/`, `cg.py lists`
gives each listed fan's 600 and 300, `cases` takes them as `extra`, a second `lists` scores the rows, `with_cg(...,
missing=True)` joins them, `ranker.txt` scores. Otherwise `ranker-base.txt` over today's rows; with neither,
BLEND. `BANDPASS_RANKER=base` on the jobs forces the second branch (AC-15). The file's top level gains `ranker` and
`cg` (run ids). **A known skew, named:** the serving model is up to seven days old, so an album first sold since
has no score from it (`cg` and `cg_rank` empty), which the training tables almost never show the ranker. It is what
the week-old check would have measured and was set aside; LightGBM treats the empty value as its own branch.

**Stand-alone tracks in the 200.** Until slice 4's setting is on, `_predict_one` drops them after scoring and
**before** `head(200)` (`recs.py:425`), so the list stays 200.

**The report (AC-17).** `night_report.py`'s finish gains: the two run ids in use and the SHA-256 of `ranker.txt`,
`cg_age_days` (from `cg.json`'s `trained_at`), `fell_back`, and on a training night the check's and the gate's
numbers. `take.mjs`' whitelist for `history.jsonl` (`:87-88`) gains the names. One new assertion in
`ml/jobs/test_night.py` that no word of a title reaches the new fields (the test at `:232` covers the runner, not
a new step).

**Retention.** The sweep (`take.mjs:203-213`) deletes `models/<run>/` past 60 days but for the newest two, and
only sees names that are run ids. Three changes: models are kept 80 days; `tables/<date>.*` is a prefix it learns,
kept 125 days; `models/cg.json`'s run is never swept.

## Slice 4: stand-alone tracks in the list (the person, 2026-12-03: "Yes, list tracks too")

**The form, with no new key:** an item with `track_id` and no `album_id` is a track sold on its own; its `band_id`,
`title`, `artist` and `art_id` are its own. `ITEM_KEYS` is unchanged.

**Devices first, because both drop a whole list over one such item today.** Web: `LocalRecsSchema`
(`src/worker/recommend.ts:39`) requires a positive `album_id`, and a list that fails is dropped whole (`:195`); it
takes either id, and the card is the track's (key `t<id>`, plays the track, More like this and Not for me by that
key, the heard and owned marks by it). Phone: `Sync.recs` (`sync/Sync.kt:176-191`) returns no page when an item
has no album id; it takes either, and `RecRow` and its `distinctBy` key on the item's key. Then the night:
`LIST_TRACKS=1` on the jobs lets `_predict_one` keep them, with `words()` reading a single's words from the
track's own page rows. The person turns it on when both of their devices run the new builds; a device that does
not gets no list that night, which is why the setting is theirs.

## Host page dependencies

None. No bandcamp.com page, selector, endpoint or page-data key is read or changed.

## Data and sync

- **Work bucket:** `models/<run>/` (ten weeks; about 0.35 GB a week), `models/cg.json`, `models/current.json`,
  `tables/` (seventeen weeks, about 0.6 GB a week, *estimate*).
- **Server volume:** `taken/vectors/<run>/vectors.db`, two runs.
- **Devices:** slice 4 changes what a list item may be; nothing new is stored or sent.
- **Never leaves the jobs and the server:** a vector. 026 returns a score, from the asking token's own row.
- **A fan removed from the list:** no row in the next night's file; the kept run loses it when swept. The kept
  weekly models were trained on every crawled fan's public purchases and are not retrained; ten weeks is the bound.

## Permissions

None in the extension. Modal: one GPU function called by `train`, with no secret of its own.

## Failure modes and edge cases

- **No T4 on Sunday:** the GPU step fails after its queue time; the chain stops before `check`; last week's model
  and ranker serve; the report shows the model's age.
- **The chain is restarted:** finished steps are skipped (above).
- **The vectors step fails:** the night's lists, scenes and index are already made; 026 says its own line.
- **A band's id the catalogue never saw:** code 0; the vector is from what is left.
- **The gate's table lacks a feature the served ranker needs:** no comparison; the served pair stays; reported.
- **GPU nondeterminism:** a week's model is never made twice, so nothing downstream is asked to reproduce it.

## Reuse and skips

| Piece | Rung | |
| --- | --- | --- |
| The model, its lists | in the codebase | The research's, moved. |
| Fitting on kept tables | in the codebase | The research's `rank.fit`, moved; `recs.train` calls it. |
| Carrying files between runs | in the codebase | `_bring_file`, the step runner, the report. |
| The gate's arithmetic | in the codebase | `recall_at`, the bootstrap lifted out of `train`. |
| The vectors' kind | in the codebase | The Like index's take, check, link and step back. |
| Skipping a finished step | new code | A manifest check in the weekly chain. |
| Weights on disk | new dependency | `safetensors`, pinned: the format exists so a weights file cannot run code. |
| Neighbours | new code | A blocked matrix product and a top-k; no index library. |
| The GPU image | new | A second Dockerfile; the night's stays CPU. |

**Left out:** a vector index or extension on the server; a second list for a way back; a new play origin; a new
item key; the server pinning the pair's checksum (`shortcut:` the report prints it; pin it when a second writer
holds the bucket's key); the share of lists unchanged since last night (the take would have to read list contents
for the first time, on the path that puts lists in service: a follow-up if AC-4's weekly check proves too slow a
signal); validation inside the production fit; tuning; retraining a week.

## As built, slice 1 (2026-12-03)

Three things differ from the plan above, and the plan's text is superseded by them:

- **`ml/cg/run.py` is the research's training module moved whole**, not `fit.py` with a subclass left behind. `fit(..., val=None)`
  is the night's: no validation fans, no early stopping, no checkpoint, the last step saved as safetensors. The
  benchmark is imported only when a run validates. The plan's worry (production code the measured numbers never ran
  through) is answered more strongly this way: it is the same code, and a test holds the weights equal.
- **The weekly model is its own Modal function, `cg`** (a T4, Sundays 13:00 UTC), with a run id made from the day and
  the release (`t-<day>-<hash>`), not a step of `train` under the server's ask. Slice 3 decides how the ranker's steps
  wait for it. A GPU function cannot be made non-preemptible on Modal (its documentation, read 2026-12-03); a
  replaced container starts `weekly` again and it skips the steps whose files are on the volume.
- **It trains on the training bucket's fans** (60% by hash, `recs.bucket`), as every measured model did. The validation
  and locked fans are never trained on, so the weekly gate (AC-12) and a later test window score fans the model has
  not seen, which is what the research's numbers mean.

Modal, read on its documentation the same day: functions are preemptible by default and restart with the same
input; `nonpreemptible=True` exists for CPU functions only, at three times the price; a timeout may be up to 24
hours; memory is `(request, limit)` in MiB; a volume is mounted read-only with `with_mount_options(read_only=True)`.

## As built, slices 2 to 4 (2026-12-03)

Where this differs from the plan above, the plan's text is superseded:

- **The week's model is trained on Saturdays** (`cg`, 13:00 UTC), not Sundays, so the ranker's Sunday training finds it.
  The same function then trains a model as of each of the two days the ranker will newly ask for and no kept week
  covers (`cg.dates`): three trainings at most a week. `--job cg --as-of d1,d2` makes dated models by hand, three
  containers at a time. Each dated model has a pointer, `models/dated/<day>.json` (`{run, T, release, files}`).
- **The new ranker's code is `ml/local/recs2.py`**, not new branches inside `recs.py`: `recs.py`'s `plan`, `table`, `train`
  and `predict` commands go to it when `BANDPASS_RECS=2`, and it falls back to `recs.predict` by itself when no pair
  of the new kind is in service. The research's `rank.py` imports `extras`, `with_cg`, `graded` and `fit` from it,
  so the measured numbers and the night run the same functions.
- **The setting is at a deploy**, as a schedule's being off is: `JOBS_RECS=2 modal deploy ml/jobs/app.py` puts
  `BANDPASS_RECS=2` in the night's and the training's image; `JOBS_RANKER=base` with it is the way back (AC-15);
  `JOBS_TRACKS=1` with it lets a lone track into a list (AC-20). Under it the training has the research's size
  (8 to 16 cores, 32 to 128 GB, ten hours).
- **The training is steps: `plan`, a `table` a cutoff that has none, `train`.** The runner brings what the plan names
  between them (the pair in service, each cutoff's kept table or its day's model, the gate's model) and puts each
  table as it is made (`tables/<day>.parquet`, `.fans.json`, and `<day>.json` naming them last). A training that
  stops, by a failed fit or a container taken back, goes on from the tables it has. A day's model or table is the
  one made within three days of it.
- **A cutoff with no day of its own takes a kept table within fourteen days**, each table serving one cutoff
  (`recs2.assign`, mirrored by the runner). The gate moves a week at a time and the cutoffs with it, while kept tables
  are four weeks apart on the calendar of the week that made them: with the three-day rule alone, three trainings
  in four would have found fewer than three cutoffs and made no ranker until sixteen weeks of tables existed. The
  newest cutoff is always its own day's (Saturday trains its model); the older four are 21 to 35 days apart instead
  of exactly 28 for those weeks.
- **The pair is three files** (`ranker.txt`, `eval.json`, `ranker-base.txt`); `eval.json`'s `gate.replace` decides. When
  the gate keeps the served ranker the new pair is still put under its run, `current.json` is not written, and the
  run's report says `gate: "kept"`.
- **The sweep's numbers** (`server/take.mjs`): a run a dated pointer or `models/cg.json` names is never swept, whatever
  its id's date (a model as of an old day carries that day in its id); a dated pointer goes once its table exists and
  its day is past 100 days, or past 250; a table goes past 230 days (five cutoffs 28 days apart, the newest 49 days
  before the gate, is 161 days back, plus slack). The plan's 80 and 125 were too short for that calendar.
- **A lone track's words** come from the dataset's `singles` part (by track id), read by `recs.words(part="singles",
  key="track_id")`; `ITEM_KEYS` is unchanged.
- **The report** has a `models` part (the ranker's checksum, the candidate model's run and age in days, how many lists
  each ranker made, how many fell back), and the server's history line carries `serve`, `niche300`, `gate`
  (`replaced` or `kept`), `cg_run`, `cg_age_days` and `fell_back`: words, runs and numbers.

## Open decisions this leans on

None at the bottom of `docs/tech/decisions.md`. It leans on the ship gate (research r7) for slice 3, on Modal's
limits for a GPU function's memory and a read-only mount, which are checked against Modal's own documentation in
slice 1's first task and not assumed, and on the month's spend, read off the billing page before slice 3 goes on.

## What the lead's review changed (2026-12-03)

Taken, each checked against the code first: a pointer of its own for the candidate model, since the training
writes `current.json` whole; the vectors step last and unable to fail the night; one weekly chain under the
training's run, with the catalogue built off the GPU; the skip of finished steps named as new work; the four
features the gate's arm had, not two; the niche recall from targets, not a row mask; the two `lists` calls around
`cases`; the missing score at serving named as a skew; the loader's three other changes for stand-alone tracks;
the fan sweep at take time, not each minute; `PAIR`'s optional member; the subset allow-list; `rank.fit` moved and
`take` not; the job's memory; six calls for the first training; the sweep's three changes; integer keys; tracks
dropped before the 200, not after; a test tying the production fit to the research's.

Not taken: "the phone's parser is not in this repo" (it is: `android/app/src/main/java/dev/bandpass/sync/Sync.kt`).
