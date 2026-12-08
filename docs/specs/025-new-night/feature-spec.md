# 025 The new night: the candidate model and the new ranker behind For you, feature spec

Status: drafted and clarified 2026-12-03 (the person's answers, quoted below), reviewed the same day by the project
lead and security, and revised (what changed is at the end). The night touches no Bandcamp page and draws nothing
new on a device, so the host-page and UX reviews had nothing to read. Product-level; no impl-spec yet. It puts the
research's two models (`ml/research/v2-models/`) into the weekly training and the night that 022 moved to Modal,
and makes the one file 026 and 027 read. The plan it comes from is `docs/tech/recs-serving-plan.md`. **Slice 3 does
not ship before the ship gate is read** (`ml/research/v2-models/LOG.md`, r7-confirm: the held-back half, once, then
an independent read, then the person). Slices 1 and 2 do not wait for it.

## Why

The night ranks each listed fan's candidates (a walk over who bought what, EASE, new releases) with a gradient
boosted ranker. Round 2 of the research found two things that move what it finds of a fan's next purchases, on the
benchmark's validation fans (three cutoffs, 81,142 purchases):

- **A candidate model** (a two-layer transformer over a fan's last 256 purchases) that names albums the walk and EASE
  do not reach, and scores any album it knows for any fan.
- **A ranker fed by it:** its first 600 and its first 300 little-bought albums as candidates, its score and rank as
  features, a purchase of a little-bought album counted twice, 12,000 training fans a cutoff in place of 3,000.

Together: recall@100 12.26 against today's 10.32, recall@300 17.53 against 13.93, and on albums with 5 to 49
buyers 16.49 against 12.80 (one seed, the half the choices were made on; the held-back half is the gate). The same
model's vectors are what Sort by your taste (026) and Like this's second engine (027) read.

**Those numbers were measured on purchases the night does not load today.** The research counts a track sold on its
own as an album of one track (the person, 2026-11-27); the night's loader drops such purchases, 11% of all. Both
arms of every comparison had them, so the gain is fair, but it is the gain on that data: the night must load them
to ship what was measured (AC-9).

## Decided by the person

1. The list stays 200 items.
2. Training's cutoffs are fixed dates, each made once, with a gate against the ranker being served; **the ranker is
   refitted every week, as the candidate model is** (2026-12-03: "why not do the ranker weekly like CG? otherwise
   replace unless worse sounds good"), each week's own model kept as that week's cutoff.
3. The ship gate is the held-back half and an independent read; the test window is opened later, on what is live.
4. The candidate model is the round's final (two layers, 40 epochs), listing from its last step, not its best.
5. The ranker keeps the night's settings: the tuning pass and the week-old check are set aside (2026-12-03).
6. The model's list enters the ranker at 600.
7. A little-bought album's purchase counts twice; a new band's does not.
8. The server's stores stay SQLite and files.
9. No personal layer, no longer feed, for now.
10. **The gate replaces unless worse.**
11. **It goes live by a switch with a way back**, not shadow nights.
12. A purchase a fan's page flags private or hidden is used like any other (spec 024, change 6; the dataset build
    and the Like index since 2026-12-03). What this spec makes names albums, never who bought them.
13. **For you lists tracks sold on their own** (2026-12-03: "Yes, list tracks too").

## What

### Slice 1: a weekly candidate model, and the vectors (For you untouched)

- **AC-1 A candidate model as of now, weekly.** Each week's training makes one candidate model from the newest
  release, on a GPU, and keeps its last step. It reads the release, never the archive, and holds no archive key. A
  training that fails or is cut short leaves the model in use where it is, and the report says so.
- **AC-2 A model is kept with the catalogue it was trained on,** and that catalogue is never rebuilt: the same albums
  in the same places, the same bands, labels and genres. (Rebuilt from a later release, every place moves and the
  weights point at other albums.) Kept: the ten newest weeks.
- **AC-3 Nothing carried between runs can be code.** Weights, catalogue, tables and rankers are kept in forms that
  only hold numbers and names; each is named with its size and checksum where the next run reads it first, and a
  file that does not match is refused. The report prints the checksum of the pair in service every night.
- **AC-4 A model is checked before it serves.** A week's model replaces the one in use only if its numbers are whole
  (no value that is not a number), its albums are spread as the last model's were (the round's own health figure,
  within a stated band), and its lists for the listed fans share a stated minimum with last week's. A model that
  fails is kept and reported, and last week's serves on. *This check exists because the ranker's gate (AC-12) only
  sees a model five weeks after it was made.*
- **AC-5 The vectors, every night.** The night makes, from the model in use: a vector for every album and
  stand-alone track the release knows, and one for every listed fan from their purchases up to that night. An album
  first sold since the model was trained gets its vector from its band, label and genre where the model knows
  them, and none where it knows none. One file, with the night it is from. This is what 026 scores with.
- **AC-6 The server takes it as it takes the Like index:** one file named by the run it asked for, opened as data
  (read-only, its tables named on an allow-list), a vector checked for its exact size, its album count not a tenth
  under the one in service, the previous run kept and one command to step back. A fan who is no longer listed has
  no row in any kept file after the next sweep. No route ever returns a vector: only scores, and only from the
  asking token's own row (026).

### Slice 2: neighbours (unblocks 027's second engine)

- **AC-7 Nearby albums, weekly.** With each week's model, for every album with five or more buyers: the hundred
  albums nearest it in the model, in order, with no score. The night puts them in the same file as the vectors.
  It is a lookup: the server reads one row an ask, holds nothing resident, and runs no search. **This settles 027
  AC-20**, and a seed with no row (too few buyers, or newer than the model) is 027's "cannot answer".
- **AC-8 What it names.** Albums with a title, by id. No fan, no count, no title. Five buyers is where the model
  gives an album a vector of its own; under it an album's vector is its band, label and genre, which say nothing
  of who bought it.

### Slice 3: the new ranker behind For you (after the ship gate and the person's yes)

- **AC-9 The night loads what the research measured:** a track sold on its own counts as an album of one track, in
  the walk, EASE, the candidate model and the ranker alike. This changes what today's ranker sees too, and lands
  with the new one. Until slice 4 is on, such a track informs the list and is left out of its 200.
- **AC-10 Every week's model is that week's cutoff, made once.** When the 30 days after a model's date are known,
  its lists for that date's 12,000 training fans and the ranker's table for that date are made, once, and kept with
  the fans they were made for. No candidate model is trained a second time for a date. Kept: seventeen weeks of
  tables. **The first training has no kept weeks** and makes its cutoffs itself from the newest release, once.
- **AC-11 The ranker is fitted every week** on five cutoffs four weeks apart, the newest of them seven weeks before
  the gate's date so that none of its labels reach the gate, with the candidates, features and label of decisions
  5 to 7. (The research's cutoffs were 30 days apart; 28 is the same recipe on a weekly calendar and is not
  measured apart.) Two rankers are fitted on the same tables: the new one, and one that uses no candidate model.
- **AC-12 The gate: replace unless worse.** On validation fans at the newest date whose 30 days are known, with that
  week's own model feeding the table, the newly fitted ranker and the one being served score the same rows, fans
  paired. The new one takes over unless its recall@100 is clearly below the served one's (the interval of the
  difference wholly below zero) or albums with 5 to 49 buyers at 300 fall more than 0.5 below it. A ranker that
  fails is kept and reported, and the served pair stays. The served ranker is a week older in what it trained on,
  which leans the gate toward replacing: that is the rule's intent.
- **AC-13 The night's list.** The candidate model lists for each listed fan (its first 600 and its first 300
  little-bought albums, with its score for every candidate); the ranker orders the walk's 300, EASE's 300, the new
  releases and those; the list is its first 200, with the words the phone draws, as today.
- **AC-14 A night without the model is a night with the other ranker.** If the model, its lists or the pair's new
  files are missing, the night serves the list made by that week's ranker without a candidate model, and says so.
  A pair from before this spec is served the old way, not refused. No night serves nothing because the new part
  failed.
- **AC-15 The switch, and the way back.** The first night after the person's yes serves the new list. One setting
  on the jobs serves the ranker without a candidate model again from the next night, and the server's own step
  back returns last night's files at once. Nothing else is kept running for it.

### Slice 4: tracks sold on their own, in the list

- **AC-18 A list item may be a track.** An item with a track and no album is a track sold on its own, with its own
  band, title, artist and art. Nothing else about an item changes.
- **AC-19 The devices first.** Today the web and the phone each drop a whole list if one item has no album. Each is
  changed to take such an item and draw it as a track: it plays, is marked heard and owned, takes Not for me and
  More like this, as a track anywhere else does.
- **AC-20 Then the night, at the person's word.** One setting on the jobs lets the night's list keep such tracks. It
  is turned on when both of the person's devices run builds with AC-19; a device that does not gets no list that
  night.

### What the person can see

- **AC-16 The list says what made it,** once, at the top of a fan's file: the ranker's run and the candidate model's
  run. No field is added to an item, and plays keep `local@1`: the listen log is read by the date of the switch.
- **AC-17 The night's report**, every night: the run and checksum of the pair in service, the candidate model's age
  in days, whether the night fell back (AC-14); and when a training ran, AC-4's figures and the gate's numbers. Times, sizes, counts, run
  ids and outcome words only: no album, no fan, no title.

## States

- **The training failed, the model failed its check, or the gate refused:** what is in use stays; the report says why.
- **The model is more than fourteen days old:** the report flags it; the night still serves.
- **The night fell back:** AC-14; the file says which ranker.
- **No vectors taken:** 026 and 027's second engine say their own "built overnight" lines; For you is unaffected.

## Switch-off story

Slice 1 and 2: the training's schedule off and the server stepped back one run; 026 and 027 say their own lines.
Slice 3: AC-15. Slice 4: the setting off, and the list is albums again the next night. Slices 1 to 3 change
nothing on a device.

## Out of scope

- The clients beyond slice 4's list item (026, 027); a new origin code for plays. The crawl (024). A personal layer, a longer list, new sources.
- The tuning pass and the week-old check: **what a week-old model costs the ranker is not measured.** Weekly
  training is the plan; training more often is a change to one schedule.
- Reproducing a model bit for bit: a GPU training run twice does not give the same weights, which is one more
  reason a week's model is never trained twice (AC-10). 022's "a run started again gives the result of one that
  ran once" holds for everything upstream of the model and, downstream of it, for a given model's files.
- The test window.

## What it costs (estimates from the research's rates, to be measured in the first runs and written here)

One GPU training a week (about 70 minutes on a T4) with the neighbours after it (minutes on the same GPU), one
table a week of 12,000 fans (about 30 minutes of eight cores), a weekly fit of two rankers, minutes of CPU a night:
about $12 a month on top of today's jobs. The first training's own cutoffs: about $12, once. Kept: about 3.5 GB of
models and 10 GB of tables in the work bucket, and about 2.2 GB on the server's volume for two runs of the vectors
with the neighbours (checked against the volume's free space before slice 2). The month's actual spend is read off Modal's billing page before slice 3 is switched on.

**Measured, 2026-12-03 (the first runs).** The weekly candidate model: 62 minutes of training on a T4 (seven runs:
3,436 to 3,781 s), the catalogue in about a minute, the check in seconds, the neighbours in 113 s; its files are
weights 327 MB, catalogue 111 MB, neighbours 665 MB (`near.bin`, every album with an id). The first ranker training
(release v19, gate 2026-10-25): five tables of 12,000 fans at 44 to 48 minutes each (2,627 to 2,890 s, eight to
sixteen cores), then the gate's table and the two fits in one step of 38 minutes; 4 h 32 min in all, one restart after
Modal took the container back ten minutes in (no table finished then, so ten minutes lost). A week after this one, a
training makes one table, not five. Spend: Modal's metered total for December went from $159.59 before the six dated
models to $169.02 after the ranker's training, about $9.40 for seven GPU trainings and the first ranker training
together (the research's estimate was $12 for the cutoffs and $1.50 a week).

**Measured, the first week (read off `/night` 2026-12-08).** A night: 1,549 to 1,606 s (build 283 to 362, predict 221
to 258, follow 130 to 136, like 532 to 542, vectors 54 to 59, the scenes' cuts 6), every one ok from 12-06 on. The
Sunday ranker refit (`t-20261206-cef3c7c0`): 4,069 s (one table 2,119, the two fits 1,813), the gate replacing,
recall@100 11.42 against the base's 9.56. The Sunday night that also places the scenes atlas: 3,306 s, the placement
1,786 of it. The night's files: dataset 9.4 GB and parts 5.6 GB on Modal, like 1.8 GB, lists 6 MB, the atlas 121 MB.
The server's volume after the leftovers of the shadow and the old night were removed: 17 GB used of 46. Spend: Modal's
metered total for December was $192.09 on 12-08, against $169.02 after the first trainings.

## Constitution gate (2026-12-03, against `docs/constitution/principles.md` read whole)

- **DEV-1** compliant: four slices that ship alone; no second list made for a way back; the one client change is
  the one the person asked for (slice 4), with no new field.
- **DEV-2** compliant: 022's parity and "runs once" lines get the stated limit above; the plan's "2.2 million" is
  corrected to the releases' own counts (v18: 1.75 million albums, 624,461 with five or more buyers; the research's
  v14 with stand-alone tracks: 2.06 million).
- **DEV-3** flagged, justified: torch and a GPU function are new to the jobs. There is no boring tool that trains
  this model; the night itself gains CPU torch only, and the server gains nothing.
- **QUAL-1, QUAL-3** compliant: every AC is testable; the ranker's new arithmetic goes into `recs.py`'s own
  self-check, red first.
- **QUAL-4** slice 4 only: a track card in For you, one scenario added to `docs/usability/023-for-you.md`.
- **SEC-1** compliant: AC-3 and AC-6 (no file is code; the server reads a job's file as data).
- **SEC-2** compliant: nothing new is authorised; the fan is the token's.
- **DATA-1** compliant: the impl-spec states every file's shape before code.
- **BP-1, BP-4, BP-5** not applicable or unchanged: no host page, no adapter, no permission.
- **BP-3** compliant: vectors and neighbours are computed from the archive's copy, held on our server and on job
  runners as BP-3 allows; they name albums and listed fans' own rows; nothing of one fan's page is served to
  another; a flagged purchase is used as the person decided (decision 12) and never shown.
- **BP-6** compliant: AC-17.
- **BP-7, BP-9** not applicable. **BP-8** not applicable.
- **Background work:** none on Bandcamp.

`GATE: PASS` for slices 1, 2 and 4. Slice 3: PASS as a plan, and held on the ship gate and the person's yes.

## What the reviews changed (2026-12-03)

Checked against the code before taking: the night's loader drops stand-alone tracks the research counted (lead:
`bench.py`'s own comment, `recs.py:62`), so AC-9; a catalogue rebuilt later moves every album's place (lead:
`data.py:20-35`), so AC-2; the gate's date would have been a training date (lead: `GATE_GAP`), so the seven weeks;
a ranker fed by the model cannot score without it, so two rankers a week and a fallback that is refitted, not
frozen (lead); a silent bad training would have served for five weeks, so AC-4 (lead and security); three slices,
the vectors first (lead); neighbours as one packed row an album, a hundred each, made on the weekly GPU (lead's
arithmetic: a row a pair is 6 GB); fourteen nights of two lists cut, and `local@2` cut, since both were more than
was asked and the second is a client change (lead); files that cannot be code, with checksums (security); the
server's checks for the new file, a removed fan's row, the report naming the pair nightly (security).

Not taken: dropping flagged purchases before training (security): the person decided the opposite in 024 and the
dataset build follows it since 2026-12-03; the reviewer read 024's older line. A floor of twenty buyers for
neighbours (security): five is where a vector of its own begins, the list carries no score or count, and albums
with 5 to 19 buyers are the niche the round was steered toward; said here so the person can overrule it. The
server recording the pair's checksum itself (security): the report prints it nightly and no file can be code;
revisit if a second writer ever holds the bucket's key. Descoping the vectors to albums the model knows (lead):
kept for new albums through their band, label and genre, because 026's feed is mostly recent releases; it costs
keeping three lists of names with the catalogue. Waiting for kept weeks instead of the first training's own
cutoffs (lead): five cutoffs four weeks apart need half a year of kept weeks.
