# 031 The scenes atlas, in production, impl spec

Tracks: **Background** (the jobs, `ml/jobs/`) and **Server** (`server/`). No Host page, Side panel or Popup track:
nothing here runs in the extension or on bandcamp.com.

> Revised 2026-12-05 after a project-lead tech review of the first draft (recorded below, under each fix). The
> review's two critical findings were a step-ordering bug (placement would have run before that night's own
> `vectors.db` existed) and a missing `server/serve.mjs` wiring (the atlas could never actually go live). Both are
> fixed here, along with six smaller findings.

## Reuse and skips (the ponytail ladder, one row a new piece)

| Piece | Rung | What it reuses / why it's new |
| --- | --- | --- |
| The fan's cut (AC-1/2/3) | **Already in this codebase** | The existing `scenes` kind, its `FAN_FILE` take rule, and `GET /scenes`'s `fanFile()` route (`server/main.mjs:163`) — unchanged route code, a new shape inside the file, same `take.mjs` kind name with its `#usable` check updated for the new shape. |
| The cut algorithm | **Already in this codebase** | `ml/research/scenes2/cut.py`'s `Tree`, `cut_share`, `assign` — imported, not re-derived. Copied into the jobs' image at `ml/research/scenes2/cut.py` (`ml/jobs/Dockerfile`); the old `ml/research/lead/scenes/` copy stays — `ml/local/recs.py`'s `predict()` still reads it for an unrelated ranker feature (grepped; see the Dockerfile section). |
| Placement's neighbour source | **Already in this codebase** | The candidate model's own weekly `vectors.db` `near` table (spec 025 slice 2), read the same night it is written — no second graph build. *Shortcut: an album the candidate model has not yet scored on its own (too new, falls back to band/label/genre) has no `near` row and stays unplaced a week longer. Upgrade trigger: if that leaves albums waiting for more than a few weeks running, add a direct co-purchase neighbour query from the release's own collection table instead.* |
| Title, artist, art, lead track for the radio | **Already in this codebase, queried live, not denormalised** | **Changed by the tech review.** `server/like.mjs`'s `<data>/like/index.db` already holds a warm, read-only, reopen-on-swap `ent` table with exactly these fields, refreshed every night by the `like` step — fresher than anything the weekly `place()` could bake in, and at zero cost to the atlas file's size. `scenes.mjs` opens its own small second handle to the same file (same inode-reopen pattern as `taste.mjs`'s `Night`, two prepared statements) rather than reaching into `like.mjs`'s internals — a few duplicated lines beats changing a file three other routes already depend on. The atlas's own `radio` table now holds only `(node, rank, album, buyers)`; `place()` never calls `like_index.named()`. |
| Names, sentences, aliases | **Landed during drafting (2026-12-05)** | `ee592b54f0f0.json`, 1,389 entries, read the same way the frozen tree is (see "Getting the frozen files in", below). No fallback-name computation needed: an unnamed node resolves to its nearest named ancestor at query time (see "Names" below) — simpler than the draft's top-artist generator, which this replaces. |
| Getting the frozen files into production | **Already in this codebase's pattern, new one-time data** | **Added by the tech review.** The draft had `night`'s Modal function mount the research volume read-only — this contradicts the feature-spec's own stated principle ("nothing here reads a research-volume path directly from production code") and the pattern every other frozen artifact already uses (`_cg()`/`_pair()` bring a pointer's files in from the `bandpass-work` bucket via `_bring_file`, size+sha256 checked, no volume mount on `night` at all). Fixed: a one-time (and names-update-time) upload of `tree.npz`/`albums.npz`/`names.json` to `bandpass-work` under a new pointer `models/scenes2.json`, and a new `night.py` method `_scenes2()` mirroring `_cg()` exactly. `ml/jobs/app.py` needs no change. |
| A node's shared data (tree, names, radio) | **New, one SQLite file** | No existing kind fits: it is read-only, swapped whole, and has no per-fan row — the same shape as `vectors.db` and `like/index.db`, which the person already decided this server's stores stay (`docs/tech/decisions.md`, 2026-12-02, "sqlite it is"). |
| Search | **New, in-memory scan, no dependency** | ~13,700 nodes is microseconds to scan; FTS5 was considered and rejected (SQL injection surface, SEC-1, for a size that does not need an index at all). |
| The weekly placement run | **A step inside the existing night**, not a new Modal function or run-kind | `cg`'s weekly training is its own Modal function because it needs a GPU and its own schedule *independent* of the night. Placement needs none of that: it wants that same night's own freshly-written `vectors.db` and the same night's own dataset release — both on `$DATA` only once the night's own `vectors` step has finished, which is why both new steps now run *after* it (see "Step order", below). A day-of-week guard (`[ "$(date -u +%u)" = 7 ]`), exactly like `train`'s, makes it weekly inside the one function that already runs nightly. No new `asks/<kind>.json`, no new run-id prefix, no new entry in `State`. |

## Host page dependencies

None. No selector, no Bandcamp endpoint, no page data, no manifest or permission change. Confirmed (host-page-reviewer
pass, 2026-12-05): no built client (extension or Android) calls the server's v1 `GET /scenes` today, so replacing its
shape outright needs no compatibility path.

## Permissions

None added, anywhere.

## Data and sync

### Step order inside the night (fixed — the tech review's critical finding)

The draft put the two new steps where the old `scenes` step used to run: before `like` and `vectors`. That is wrong
for this design specifically, because placement reads *that same night's* `vectors.db`, and `vectors.db` does not
exist at that point — `_empty()` wipes `$DATA` at the start of every run, and the `vectors` step is the only thing
that writes it, last. **Both new steps move to the end of `nightly-server.sh`, after the `vectors` block**, so
placement always has a same-night `vectors.db` to vote from, or (on a night `vectors` itself failed) the one-check
fallback already described under "Failure modes" below. See the exact script in "`ml/service/nightly-server.sh`".

### Getting the frozen files in, and keeping them current

A one-time (and then names-update-time) step, outside the night: download `tree.npz`, `albums.npz` and
`names.json` from the research volume and upload them to the `bandpass-work` bucket under a pointer, the same shape
`models/cg.json` already uses for the candidate model:

```bash
modal volume get bandpass-research scenes2/runs/v23/ee592b54f0f0/tree.npz    /tmp/scenes2/tree.npz
modal volume get bandpass-research scenes2/data/v23/albums.npz              /tmp/scenes2/albums.npz
modal volume get bandpass-research scenes2/names/ee592b54f0f0.json          /tmp/scenes2/names.json
node server/bucket.mjs work put /tmp/scenes2/tree.npz    models/scenes2/v23-ee592b54f0f0/tree.npz
node server/bucket.mjs work put /tmp/scenes2/albums.npz  models/scenes2/v23-ee592b54f0f0/albums.npz
node server/bucket.mjs work put /tmp/scenes2/names.json  models/scenes2/v23-ee592b54f0f0/names.json
node server/bucket.mjs work put-pointer models/scenes2.json '{"version":"v23-ee592b54f0f0","built_at":<ms>,"files":[...]}'
```

(Exact `bucket.mjs` subcommand names to confirm against what already exists for `models/cg.json`; the shape is a
`version` string, `built_at`, and a `files` array of `{name, size, sha256}` — `_bring_file`'s own check shape.)
This writes to a bucket the live server reads: per CLAUDE.md, run it only with the person's go-ahead or hand it to
them as the commands above, not run unasked. It runs again, with a new `version`, only when the lead session's
names file is replaced — the frozen `tree.npz`/`albums.npz` never change under this spec's scope (no retrain).

`night.py` gains `_scenes2(self)`, mirroring `_cg()`/`_pair()` exactly: read `models/scenes2.json` from the `work`
bucket; if absent, do nothing (not every deploy has run the upload yet — `place()`'s first-run bootstrap below
already handles "no source files" by leaving everything unplaced, the same way a fresh server with no `cg` pointer
yet already falls back to the base ranker); if present, bring each of its three files into
`$DATA/scenes2/source/<name>` via `_bring_file` (size+sha256 checked, same as `_cg()`'s). No volume mount is added
to `ml/jobs/app.py` for this — the fix removes the draft's planned volume-mount change entirely, not adds one.

### The atlas: `<data>/scenes2/atlas.db` (new kind `"atlas"`, no fan-keyed table)

Written by the jobs, taken by `take.mjs` like `vectors.db`, read by the server. One file, swapped whole; never a
row that names a fan.

```sql
create table meta(k text primary key, v);     -- built_at (ms), release ('v23'), arm ('ee592b54f0f0'),
                                               -- names_at (ms of the names file last applied, or null)
create table node(id integer primary key, parent integer, level integer, size integer);
                                               -- parent -1 at a root; level 0 at a leaf/sub-leaf, +1 per hop up;
                                               -- size: buyer-weighted population under the node (search tie-break)
create table album(id integer primary key, node integer, buyers integer, frozen integer);
                                               -- id: the album's bandcamp id, or minus a stand-alone track's.
                                               -- node -1: known to the atlas, not yet placed (AC-4 "unplaced").
                                               -- no row at all: never part of the atlas (AC-4 "unknown").
                                               -- frozen: 1 if the original frozen build placed this album itself
                                               -- (tree.npz's own leaf), so later weekly votes only ever count a
                                               -- frozen neighbour (no vote-off-a-guess cascade). Jobs-internal
                                               -- bookkeeping, copied to the server like every other column, but
                                               -- nothing the server reads cares about it.
create table name(node integer primary key, name text, sentence text, aliases text, flags text);
                                               -- aliases, flags: JSON arrays (flags: "blob", "catchall",
                                               -- "not-a-scene" — see "Names" below). Only nodes the names file
                                               -- actually names get a row; everything else resolves at query
                                               -- time by walking node.parent to the nearest row that exists.
create table radio(node integer, rank integer, album integer, buyers integer, primary key (node, rank));
                                               -- top 200 by buyers. Title/artist/art/track are NOT here (see the
                                               -- "Reuse and skips" row above): the server reads them live from
                                               -- like/index.db's own ent table at request time.
```

`node` and `radio` cover every node, not only leaves and sub-leaves: a fan's cut can land on an ancestor
(`cut_share` moves a node down only when *all* of a fan's purchases sit in one child; the reverse — a node staying
put because the fan buys little there — is just as common), so every node must have a radio list ready even where
it has no name row of its own.

### Invariants this implementation relies on (checked against `cut.py` directly, not assumed)

Checked by running `cut_share` itself (`ml/bin/py`, a 7-node toy tree), not just read off `arm.py`:

1. **`album.node` must always be a sub-leaf id when placed** (one of the tree's childless node ids — see
   `_levels()`/`bootstrap()`), never a coarse-leaf or upper node id. `place()`'s first-run bootstrap sets it from
   `tree.npz`'s own `leaf` array (already sub-leaf ids by construction, per the research arm); every later
   placement vote lands on a neighbour's own existing `album.node`, which is already a sub-leaf id by this same
   rule — the invariant is self-maintaining once the bootstrap is right. This one matters for correctness because
   `cut.Tree.totals()` rolls a value up from wherever it is placed: a value placed at the wrong tier would still
   "work" without an error, just roll up through the wrong set of ancestors.
2. **`hist` (the fan's purchase histogram passed into `cut_share`) must be an unweighted bincount** — one count a
   purchase. This is the invariant that actually changes `cut_share`'s output (confirmed empirically: feeding it
   a buyer-weighted-looking array in place of a fan's own counts changes the resulting cut). **`Tree.pop` itself
   (the constructor's second argument) turns out not to matter at all** — `cut_share` and `own_count` never read
   `tree.pop`, only `tree.totals(fan)` and `tree.children`/`tree.parent` (confirmed by the same check: two trees
   built with very different `pop` arrays produce an identical cut for the same fan). The earlier draft's claim
   that `Tree.pop` needs to be buyer-weighted for `cut_share`'s own sake was not quite right; what *does* need to
   be buyer-weighted is `node.size` (this schema's own column, for the search tie-break), which `_radio()` computes
   independently from `album.buyers` sums and never from `Tree.pop` — so there is no shared value to get backward
   between the two.

Task for implementation: the test that found this (`ml/jobs/test_scenes2.py`) stays as the invariant check:
build a tiny tree, assert `cut_share` gives the same cut for two very different `pop` arrays (proving `pop` is
inert here), and a different cut when an unweighted `hist` is swapped for a weighted-looking one (proving `hist`'s
content is what matters) — so a future change that starts reading `tree.pop` for something new is forced to
re-examine this, rather than silently inheriting an assumption nobody checked.

### Placement's hit rate — measured (task 6; was the tech review's finding)

Checked against real data on the research volume, 2026-12-06: the frozen `both-b` build's own tree (sample b,
1,000 leaves, kept at `scenes2/runs/v23/13662176059c`, graph `both-30a` — co-purchase and the older candidate
model's neighbours, standing in for "a month ago") leaves 2,096 albums unplaced for lack of any co-buyer that far
back. Asking, for each of those 2,096, whether its nearest neighbours in *today's* `graph-near-b` (the candidate
model's own file, exactly what `_vote()` reads in production) would have cleared each candidate rule:

| rule | cleared | hit rate |
| --- | --- | --- |
| the draft's: ≥3 of the nearest 20 frozen-placed, majority (>50%) | 920 | 44% |
| 2 of the nearest 5 frozen-placed agree | 1,738 | 83% |
| the single nearest frozen-placed neighbour's sub-leaf | 2,096 | 100% |

Every one of the 2,096 has at least one frozen-placed neighbour in its top 20 (`too_few_frozen_neighbours: 0`): the
draft rule's low hit rate is agreement, not data. 44% is too low to be useful — well over half of a week's
genuinely new albums would sit unplaced for at least another week. **"2 of the nearest 5 agree" is swapped in**:
it still requires real agreement (unlike the single-nearest fallback's 100%, which accepts one neighbour's embedding
alone, a noisier signal for albums with few buyers), and nearly doubles the hit rate. `ml/jobs/scenes2.py`'s
`TOP_N, MIN_AGREE = 5, 2` (was `MIN_NEIGHBOURS, MAJORITY = 3, 0.5`); no schema or interface change, the same "frozen
only" rule, the same `vectors.db` `near` table. Feature-spec's "Weekly placement of new albums" bullet and AC-7
updated to match.

**Hit rate is not accuracy — a second, held-out check on the real production tree, 2026-12-06.** The check above
answers only "does it place at all"; it says nothing about whether the placement is *right*. Holding out 2,000
already-frozen-placed albums from the production tree itself (`scenes2/runs/v23/ee592b54f0f0`, the shipping
`both-b` arm — not the `both-30a` stand-in above), masking each out of the frozen pool, and running today's fixed
`_vote()` over `graph-near-b` to see whether it recovers the album's own true placement:

| rule | cleared (of 2,000) | hit rate | sub-leaf accuracy | coarse-leaf accuracy |
| --- | --- | --- | --- | --- |
| 2 of the nearest 5 frozen-placed agree (shipping) | 1,595 | 79.75% | 84.5% | 89.0% |
| the single nearest frozen-placed neighbour's sub-leaf | 2,000 | 100% | 64.6% | 72.7% |

Both land well above the ~60% floor. The single-nearest fallback's 100% hit rate comes at a real accuracy cost —
roughly 20 points lower on the exact sub-leaf — confirming the earlier call to ship "2 of 5 agree" over it: real
agreement, not one neighbour's embedding alone. This check ran against the fix to `_vote()` itself: the shipped
`neighbours(row[0], limit=TOP_N)` took the nearest 5 neighbours of *any* kind and only then filtered to frozen,
which could silently starve the vote of real frozen neighbours sitting just past the first 5; `_vote()` now scans
outward and keeps the first `TOP_N` that are themselves frozen, and a 2-2 tie goes to the leaf whose own nearest
frozen voter ranks closest (not dict order). No further tuning from this number, per the standing instruction.

### Names (landed 2026-12-05: `ee592b54f0f0.json`, 1,389 entries)

One entry a node id (string key): `{name, sentence, aliases: [...], flags: [...], parent, level, albums, fans}`,
except 51 sub-leaf entries that carry `{same_as: <leaf id>, parent, level, albums, fans}` and no name — a leaf too
small to split, where the sub-leaf and the leaf are the identical set of albums. `place()` writes a `name` row for
every entry that has a `name` (1,338 of the 1,389); the 51 `same_as` ones get none, and need none: a sub-leaf's
parent is always its own leaf (one hop, by construction — `arm.py`'s `subleaves()`), and every leaf is named (all
974 are, by the file's own count), so the ancestor walk resolves them in one step, the same walk that resolves
every other unnamed node. `name.level`/`name.parent` in the JSON are not carried into the schema: `node.level` and
`node.parent`, built from `tree.npz` directly, already say the same thing and are the ones every other part of
this file trusts.

A node whose ancestor walk reaches a root with still no named row (possible in principle — the file names the
nodes validation fans, the person, and every coarse leaf reached, not literally every upper node — though every
leaf being named means this is at most a handful of hops from anywhere) falls back to `"Scene <id>"`, empty
sentence, no aliases: honest, not blank, and should not come up in practice once the file is this complete.

### The fan's cut: `<data>/scenes/<fanId>.json` (kind `"scenes"`, unchanged route and take rule, new shape, `v: 2`)

```json
{ "v": 2, "built_at": 1765000000000, "nodes": [
  { "id": 11724, "name": "Hypnotic groove techno", "sentence": "", "level": 0, "count": 34 }
] }
```

Written fresh every night for every currently listed fan from their collection as of that night's release (AC-1);
`nodes` is `[]`, never missing, for a fan with zero purchases in the release (AC-2, fixed wording). `take.mjs`'s
`#usable` check for this kind now requires `v === 2` and an array `nodes`; the old `{ids, pct}` shape it checked
for is gone with the step that wrote it (nothing reads it: confirmed, host-page-reviewer pass).

### What never leaves the server, and what does (BP-3, BP-6)

- A fan's own cut (their node ids, names and counts) is theirs alone: the fan's token selects the file, and nothing
  in the three shared routes takes a second fan's identifier as an argument (AC-8).
- The batch-membership route sends album and track ids the fan is asking Bandpass to filter — the same category
  BP-3's 2026-12-02 amendment (spec 026) already opened for a list the fan asks to sort. Nothing that authenticates
  as the fan travels with it.
- Nothing is logged but counts and outcomes: never a key, a search word, a scene's name or sentence (AC-11, BP-6).
  A refusal names the field it refused, never the value (the existing convention in `taste.mjs`/`like.mjs`).

## Interfaces

### `server/scenes.mjs` (new; mirrors `server/taste.mjs`'s reopen-on-swap `Night` class)

```js
export class Atlas {
  constructor(file, likeFile) { ... }        // file: <data>/scenes2/atlas.db; likeFile: <data>/like/index.db
  open()                                     // throws Refused(404, "none") when the atlas is missing/bad; reopens on a new inode
  membership(keys, cutSet, { deadline, closed })
  // keys: ["a123","t456",...]; cutSet: Set<number> of the asking fan's own cut node ids (empty if the fan has none yet).
  // -> { built_at, keys: [{ key, status: "placed"|"unplaced"|"unknown", leaf?, cut? }] }
  // leaf: the node everyone sees for this key (node.id the album sits under). cut: leaf walked up node.parent
  // until a node in cutSet is hit, or omitted if none is (JS port of cut.py's `assign`, ~10 lines, no Python call).
  // The only method given {deadline, closed}: the only one that loops over up to 2,000 caller-sized keys.
  search(words)
  // words: already split, lowercased, 1-8 of them, each 1-32 chars (the route does this, never the caller's raw string).
  // -> { built_at, matches: [{ id, name, sentence, level }] }. Only nodes with their own `name` row are candidates
  //    (an unnamed node has no text to match; "not-a-scene" is dropped from candidates entirely): every word
  //    required, ranked by words matched, then an ordinary match before "blob"/"catchall", then node.size; top 20.
  //    No {deadline, closed}: one in-memory scan over ~1,300 named nodes, no loop worth yielding inside.
  radio(nodeId)
  // -> { built_at, id, name, dropped, albums: [{ key, title, artist, art, track }] } (name: nodeId's own, or its
  //    nearest named ancestor's, same walk as `membership`'s `cut` field; dropped: rows whose id has no `ent` row
  //    in like/index.db today, left off the list per AC-6, not shown blank). Looks up each of the top 200 rows'
  //    title/artist/art/track live, from the atlas's radio table joined in-process against like/index.db's own
  //    warm `ent` table (reopened on its own inode-swap, same pattern as taste.mjs's Night) — a second small
  //    read-only handle inside this file, not a change to like.mjs. { ..., albums: [] } for a node id the atlas
  //    does not have. No {deadline, closed}: 200 point lookups is microseconds.
}
```

The search index (every *named* node's name+sentence+aliases, lowercased and split on non-alphanumerics, "blob"
and "catchall" marked for the tie-break, "not-a-scene" left out entirely) and the `node.parent` walk (used by both
`membership`'s `cut` field and `radio`'s `name`) both load once per file-open (the same point `taste.mjs`'s `Night`
constructor already loads `meta`), not per request: node count is small enough (≈13,700, 1,338 of them named) that
this costs nothing and keeps every request a prepared-statement point read or an in-memory scan, never a query
built from a request value.

### Routes (`server/main.mjs`)

`GET /scenes` is unchanged (still `fanFile(ctx, "scenes", fanId, req)`): no new code, new content.

Three new routes, each `auth: "fan"`, `POST` (AC-11: arguments in the body, never a query string), `limit` bounding
the body, a `deadline` of `Date.now() + LIKE_MS` and `closed: () => req.socket.destroyed` passed through exactly as
`/like` and `/taste` already do, and an in-flight cap shared across the three (`SCENES_A_FAN = 2`, matching
`/taste`'s) — **no separate per-minute counter**: `WRITES_A_MINUTE = 60` already rate-limits every fan `POST`,
the draft's `SCENES_A_MINUTE` was redundant with it (the tech review's finding).

- `POST /scenes/album` — body `{ keys: [...] }`, reusing `tasteBody`'s shape (`MAX_KEYS = 2000`, the same
  `/^[at]\d{1,16}$/` check, `new Set` dedupe). The fan's own cut set comes from reading `<data>/scenes/<fanId>.json`
  (the same file `GET /scenes` serves) for this fan's `nodes[].id`; a fan with no file yet gets an empty set, not
  a `404` — the route still answers `leaf`/`status` for every key, just with no `cut` field. `404 none` only when
  the atlas itself is not in service. `note()` logs `keys=<n> placed=<n>` — counts only.
- `POST /scenes/search` — body `{ q: "<= 200 chars" }`; the route splits on `/[^a-z0-9]+/i` after lowercasing,
  keeps 1 to 8 tokens of 1 to 32 characters each (refuses `400 "q"` outside those bounds, the value never echoed).
  `note()` logs `words=<n> matches=<n>`.
- `POST /scenes/radio` — body `{ id: <integer> }` (`400 "id"` for anything else). `note()` logs `albums=<n>
  dropped=<n>`.

### `ml/jobs/scenes2.py` (new)

```
python ml/jobs/scenes2.py place     # weekly (nightly-server.sh, day-of-week guarded): keep + placement + names + radio
python ml/jobs/scenes2.py cuts --fans 1,2   # nightly: every listed fan's cut, from this release
```

`place()`:
1. First run ever: read `$DATA/scenes2/source/albums.npz` and `$DATA/scenes2/source/tree.npz` (brought in by
   `night.py`'s new `_scenes2()`, from the `bandpass-work` bucket — see "Getting the frozen files in", above; not
   a volume mount) into a fresh `/keep/scenes2/atlas.db`; mark every album the frozen build itself placed
   (`tree.npz`'s `leaf >= 0`, already a sub-leaf id — see "Invariants", above) with `album.frozen = 1`, so later
   weeks never vote off a guess. If the source files are not there yet (the upload hasn't run), leave `/keep`
   empty and report `{placed: 0, waiting: 0}`: not an error, just nothing to place yet.
2. Otherwise, open the kept `/keep/scenes2/atlas.db`. For every album in `$DATA/vectors/vectors.db`'s `album`
   table with no row here, or a row with `node = -1`: read its `near` row (up to 100, reuse `taste.mjs`'s decoding
   logic ported to Python — 8-byte little-endian ids, zero-padded, already documented in `server/taste.mjs`'s
   `neighbours()`); keep the first 20; count only the ones with `frozen = 1` and a row here; with at least 3 such
   and more than half agreeing on one node, set this album's `node` to it (a sub-leaf id, inherited from the
   agreeing neighbour's own `node` — never recomputed); otherwise leave `node = -1`.
3. Read `$DATA/dataset/<release>`'s collection table for each touched album's buyer count (`ent.fans` the way
   `like_index.py:index()` computes it) and write/update the `album` row.
4. Recompute, bottom-up, every node's `size` (sum of its albums' buyers, plus its children's) and `radio` (top 200
   by buyers, `(node, rank, album, buyers)` only — no title/artist lookup here; the server reads those live from
   `like/index.db` at request time, see "Reuse and skips" above).
5. Read `$DATA/scenes2/source/names.json` if it exists and is newer than `meta.names_at`; write a `name` row
   for every entry that has a `name` (skip the `same_as` ones — nothing to write, see "Names" above), and update
   `meta.names_at`. Before the file exists at all, the `name` table is simply empty and every node resolves
   through the "Scene `<id>`" terminal fallback (above); once it exists this almost never happens.
6. Write the whole file atomically (`copy_whole`'s pattern from `night.py`, reused) to `/keep/scenes2/atlas.db`,
   and write `$DATA/scenes2/place.json` (`{placed, waiting}`, read by the operator's account — see
   `ml/dataset/night_report.py`, below).

`cuts(fans)`:
1. Copy `/keep/scenes2/atlas.db` to `$DATA/scenes2/atlas.db` so this step has a local file to build a `Tree`
   from — this copy is unconditional (every night, cuts run every night), and is **not** what decides whether the
   server gets a new atlas: that is `after atlas` in the shell script, called only inside the weekly block, right
   after a successful `place()` (fixed from the draft, which conflated the two — see "Step order", above).
2. Build `cut.Tree(parent, pop)` from the atlas's `node`/`album` tables (reusing `ml/research/scenes2/cut.py`
   unmodified: it already takes a plain `parent` array and a per-leaf population, which `node.id`/`node.parent`
   and `album.node`/`album.buyers` give directly — mind the invariants above: `pop` must stay buyer-weighted here).
3. For each fan in `fans`, read their collection from `$DATA/dataset/<release>`'s collection table (the same table
   `ml/research/lead/scenes/scenes.py` and `ml/local/recs.py` already read), build an **unweighted** bincount
   `hist` from it (invariant 2, above), run `cut_share(tree, hist, k=20, share=0.3)`, and write
   `$DATA/scenes/<fan>.json` in the v2 shape above: each node named by walking `parent[]` to the nearest row in
   the `name` table (the same walk `radio` does in JS; here, once a night, in Python), each count from
   `tree.totals(hist)[node]`. Two of a fan's 20 can resolve to the same name (two unnamed sub-leaves under one
   named leaf, say, 268 of 11,724 sub-leaves being individually named): where that happens within one fan's own
   cut, the second and later ones get their own id appended in parentheses, so the list a fan sees never repeats a
   label — cheap, and only ever touches this one small per-fan list, never the shared `name` table.
4. Step timing and outcome are automatic via the existing `step` wrapper; `place()`'s own `{placed, waiting}` and
   the atlas's `meta` fields are reported separately (AC-10 — see `ml/dataset/night_report.py`, below), since this
   step does not run `place()` itself.

### `ml/jobs/night.py`

- `_empty(self)` gains `scenes2` and `scenes2/source` to the directories it recreates, alongside the existing
  `recs/model, scenes, like, vectors, .publish`.
- `KINDS` gains `"atlas"`. `_put_atlas(self)`: `self._files("atlas", [("scenes2/atlas.db", "atlas.db")], [])`.
- New `_scenes2(self)`, mirroring `_cg()`: reads `models/scenes2.json` from the `work` bucket; a no-op if absent;
  otherwise brings `tree.npz`, `albums.npz`, `names.json` into `$DATA/scenes2/source/` via `_bring_file`
  (size+sha256 checked). Called from `_state()`, soft — a missing pointer is not a night failure, it just means
  `place()`'s bootstrap has nothing to bootstrap from yet (see `place()` step 1, above).
- `CARRIED` and its use in `_state()`/`_put_scenes()` are deleted: the old scenes step's warm-start state
  (`gammas.json`, `levels.npz`) has no reader once the step that wrote them is gone. **Caution (the tech review's
  finding, not fully fixable): a night whose `start.json` was written by the pre-deploy code and that restarts
  after this deploy would hit a `CARRIED` lookup that no longer exists.** Deploy this on a day no night is
  mid-flight (the jobs deploy is already an operator-confirmed action under CLAUDE.md; note it in the deploy
  step rather than engineering around a one-time, self-resolving edge case).
- `_put_scenes(self)` is unchanged (`self._fans("scenes", "scenes")`); only the files it finds have the new shape.

### `ml/jobs/app.py`

No change. (The draft had `night`'s `volumes` gain a read-only mount of the research volume; the tech review
found this both unnecessary, once the bucket-pointer bring-in above exists, and a direct violation of this spec's
own stated principle. Dropped entirely.)

### `ml/service/nightly-server.sh`

Both new steps move to the **end** of the script, after the existing `vectors` block (fixed — see "Step order",
above), not at the old `scenes` step's position:

```sh
# ... build, train, predict, follow, after lists, like, after like, vectors (unchanged) ...
if [ "$(date -u +%u)" = 7 ]; then
  if step scenes2_place python ml/jobs/scenes2.py place; then
    after atlas
  else
    echo "the weekly placement failed: the atlas stands"
  fi
fi
step scenes2_cuts python ml/jobs/scenes2.py cuts --fans "$FANS" || echo "the fans' cuts failed: yesterday's stand"
after scenes
echo "$(date -u '+%F %T') nightly done"
```

Both step names join `ml/dataset/night_report.py`'s `SOFT` tuple (`SOFT = ("vectors", "follow", "scenes2_place",
"scenes2_cuts")`), the same two-part pattern `vectors`/`follow` already use: the `if`/`|| echo` guard keeps
`set -eu` from killing the night, and `SOFT` keeps `finish()` from reporting the whole night `"failed"` over a step
whose failure leaves yesterday's answer standing. `after atlas` fires only inside the Sunday block, right after a
*successful* `place()` — so the atlas is only ever republished on the week it actually changed, not every night
(the tech review's finding; the draft's `cuts()` copied-and-republished every night).

### `server/take.mjs`

- `KINDS` gains `atlas: { name: /^atlas\.db$/, max: 100 * MB, fans: false }` (smaller than the draft's 200 MB: with
  title/artist/art no longer denormalised into `radio`, the whole file is a few integers a row times ~13,700
  nodes times 200 radio rows — well under 100 MB).
- `#usable()` gains a branch for `kind === "atlas"`: open read-only, `pragma trusted_schema = off`, refuse unless
  the table list is exactly `{meta, node, album, name, radio}` (plus their indexes/the primary-key ones SQLite
  makes), refuse unless `meta.built_at`, `meta.release`, `meta.arm` are present and whole/non-empty, and — mirroring
  `#vectors`'s 90%-floor check — refuse a file with fewer than 90% of the `album` rows the one in service has.
- `#usable()`'s existing branch for the generic (non-`lists`, non-`like`, non-`vectors`) case must special-case
  `kind === "scenes"` first: refuse unless `j.v === 2` and `Array.isArray(j.nodes)`.

### `server/serve.mjs` (missing from the draft entirely — the tech review's other critical finding)

`FOLDER` (line 9) gains `atlas: "scenes2"`. Without this, `take.mjs`'s generic `#kind()` method calls
`this.links.swap("atlas", r.id)` for a taken atlas run and `Links#at()`/`#own()` have no `scenes2` entry to resolve
— the atlas would be taken and verified but could never actually be swapped into service. This is a one-line
addition to an existing object literal; `migrate()`, `start()` and `swap()` all walk `Object.keys(FOLDER)` already
and need no further change.

### `ml/dataset/night_report.py` (AC-10's wiring — missing from the draft; the tech review's finding)

- `SOFT` gains `"scenes2_place"` and `"scenes2_cuts"` (see the shell script, above).
- A new `scenes2()` function, in the same style as the existing `models()` (which reads `cg/pointer.json`): opens
  `$DATA/scenes2/atlas.db` read-only, reads `meta.built_at`/`release`/`arm`/`names_at`, and reads
  `$DATA/scenes2/place.json` for `{placed, waiting}` if it exists. Added to `finish()`'s `summary` dict as
  `"scenes2": part(scenes2, {})`, alongside the existing `archive`/`release`/`lists`/`accuracy`/`models` entries —
  same one-line pattern, no new mechanism. `sizes` gains `"scenes2_mb": size_mb(os.path.join(DATA, "scenes2"))`.

### `server/ops/app.js`

- `STEP` (line 82) gains `scenes2_place: "Scenes, placement"` and `scenes2_cuts: "Scenes, cuts"`.
- A new `pairs([...])` row (alongside the existing "On the volume and in the release" section) reading
  `l.scenes2`: `["Atlas version", s.release ? \`${s.release}-${s.arm}\` : "none yet"]`, `["Names applied",
  s.names_at ? \`${date(s.names_at)} ${clock(s.names_at)}\` : "none yet"]`, `["Placed / waiting", \`${n(s.placed)}
  / ${n(s.waiting)}\`]`.

### `server/nightly-sh.test.mjs` (task for implementation, not a design change)

The pinned `SCENES` constant and its position (before `LIKE`, `VECTORS`) are replaced by `SCENES2_PLACE` (Sunday
only) and `SCENES2_CUTS`, both after `VECTORS`. The existing test "a step that fails ends the night... " that
fails the old `scenes` step to prove the night stops no longer applies to this family (both new steps are soft);
it is replaced with a test asserting a `scenes2_place`/`scenes2_cuts` failure leaves the night's `code` at `0` and
still reaches `"nightly done"`, mirroring the existing `vectors`-failure test, plus a day-7-only test mirroring the
existing `train` day-gating tests, asserting `after atlas` appears in the published list only on day 7 and only
when `scenes2_place` succeeds.

### `ml/jobs/Dockerfile` (task for implementation, not a design change)

**Correction, found while implementing:** the old scenes step is gone, but `COPY ml/research/lead/scenes/
ml/research/lead/scenes/` must stay — it is not only that step's. `ml/local/recs.py`'s `predict()` (grepped: it
runs every night, unconditionally) still calls `scenes()` (line 153), which imports `ml/research/lead/scenes/
scenes.py` whenever the serving ranker's `eval.json` lists `scene_tree` among its features. That is a ranker
feature-engineering input, unrelated to this spec's user-facing atlas, and out of scope to touch here. Add
`COPY ml/research/scenes2/cut.py ml/research/scenes2/cut.py` alongside it, and an import-check `RUN` line in the
Dockerfile's existing style: `RUN python -c "import sys; sys.path.insert(0, 'ml/jobs'); import scenes2"` (importing
`scenes2.py` exercises its own `cut` import, matching how the file already self-checks its other copied modules).

## Failure modes and edge cases

- **No atlas ever taken.** Every scenes route (`GET /scenes`, and the three new `POST`s) answers `404 none` (AC-3).
  `scenes2.py cuts` with no `/keep/scenes2/atlas.db` yet writes nothing and exits cleanly; the night is not failed
  by it (both new steps are soft — see "Step order", above).
- **The weekly placement run fails.** `cuts` still runs (it only reads `/keep`'s existing atlas, unaffected by a
  failed `place`), so every fan's cut is still refreshed from last week's placements; the night is not failed, and
  `after atlas` is simply not called that night (nothing new to publish).
- **An album that cannot be placed stays `unplaced`, forever if its neighbours never agree.** Not an error anywhere
  it is asked about (AC-4, AC-7); it simply never appears in a radio or a fan's cut. (See also "Placement's hit
  rate is unmeasured", above — this case's actual frequency is the open question there.)
- **Two nodes in one fan's cut resolve to the same name** (two unnamed sub-leaves falling back to the same named
  leaf, most often). `cuts()` disambiguates within that one fan's own 20-node list only (see above), never the
  shared `name` table: the atlas itself is allowed to have an unnamed node share its ancestor's words, since
  nothing reads it that way except a fan whose cut happens to collide.
- **The names file exists but is malformed, truncated, or has a non-string/over-length field in an entry.** Read
  as untrusted data: that one entry is skipped (the node it would have named falls back to its nearest named
  ancestor, same as any node the file never mentions) rather than failing the whole `place()` step.
- **A node id a client asks `radio` about is not in the atlas** (made up, or from a since-rebuilt atlas — ids are
  stable only within one frozen arm, per AC-9/out-of-scope). Answers `{albums: [], dropped: 0}`, not an error.
- **An album in the radio's top 200 has no `ent` row in `like/index.db` today** (de-listed, or the two files are
  momentarily out of step across a swap). Dropped from the answer, counted in `dropped`, never shown with blank
  text (AC-6).
- **A fan is de-listed between nights.** `take.mjs`'s existing `#unlisted()` sweep already removes an unlisted
  fan's `scenes/<run>/<fanId>.json` (the `"scenes"` kind is already in its loop); no change needed there.
- **`vectors.db` is itself missing the night `place()` runs** (the `vectors` step is already a soft failure
  elsewhere in the night, and now runs strictly before `place()` — see "Step order"). `place()` treats "no `near`
  table/row" the same as "no agreement": the album stays unplaced, tried again next week once a `vectors.db`
  exists.
- **The `bandpass-work` upload has never run.** `_scenes2()` is a no-op, `place()`'s bootstrap finds no source
  files and reports `{placed: 0, waiting: 0}`; no crash anywhere, just an atlas that is all-unplaced until the
  one-time upload happens.
- **Cleanup, not urgent:** removing `CARRIED` orphans two files already in the `bandpass-work` bucket under the
  old `state/` prefix (`state/gammas.json`, `state/levels.npz`) that nothing will ever read again. `take.mjs`'s
  `sweep()` does not touch a `state/` prefix, so these are not auto-removed; a one-time manual delete, not part of
  this spec's critical path.

## Constitution check (carried from the feature-spec's gate, held during implementation)

QUAL-1/QUAL-3 are satisfied by tasks.md naming each task's starting test, including the invariant test above.
SEC-1/SEC-2 are satisfied by: no FTS5 (search is a plain in-memory scan over pre-tokenised, server-built strings —
never a query the request shapes), every key checked against a fixed regex before use, every route's fan from the
token alone, and the three shared lookup functions in `scenes.mjs` taking no fan id. BP-3/BP-6 are satisfied by the
logging rule in every new route (counts and outcomes only) and by the batch-membership route staying inside the
category BP-3 already opened (spec 026). DEV-1 is satisfied by the reuse table above — no new dependency, one new
file format, no new Modal function, no new run-kind, and (after this revision) no new volume mount either.
