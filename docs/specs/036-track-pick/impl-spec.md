# 036 · Track pick: how

Slice A: the week's job, the night, the server, the phone. Slice B (the web) is planned after the person has tried A.
What ships, by the check (`ml/research/tracks2/LOG.md`): `count_mean`, with the fan's last 20 albums (For you, Your taste) or the
seed's vector (Like this); for a radio most bought, and the second method beside it.

## The shape

One file a week, `picks.db`, and one route, `POST /picks`, asked once as a list is drawn. No list's own answer changes, so a
device older than the server sees nothing new, and a list never waits.

### picks.db (written by `ml/jobs/picks.py`, read only by `server/picks.mjs`)

| Table | Row |
| --- | --- |
| `meta(k text primary key, v)` | `built_at` (s), `cg_run`, `release`, `dim` 64, `floor` 2, `fan_b` 2, `fan_k` 3, `fan_sd`, `seed_b` 4, `seed_k` 10, `seed_sd` |
| `vec(id integer primary key, v blob)` | an album's (or minus a stand-alone track's) untimed unit vector, 64 int8, round(127 x) |
| `pick(album integer primary key, v blob)` | the album's tracks with two or more buyers, 80 bytes each, little-endian: int64 track, int32 n, float32 scale, 64 int8 |
| `second(node integer primary key, v blob)` | a radio's second-method picks: int64 album, int64 track pairs; only where the pick differs from most bought |

A track's 64 int8 times `scale` is its buyers' mean vector less the mean over every buyer row of the album (tracks under the floor
included). Records stand in the order ties are settled: n, then featured, then the track's number, then its id.
The score for a unit context c is `ln n + b * n/(n+k) * (d . c) / sd`; the first highest wins. Most bought is the first record.
The evidence is the check's: single-track purchases of a known fan and day, no private-flagged row, no row of the person's.
`fan_sd`, `seed_sd` are the check's `z` deviations for `last20` and `album` (`round2-locked.json`, `z_mean_sd`).

### The jobs

- `picks.py` runs in the weekly `cg` function after `near`, on the T4: every evidence buyer's fan vector, the sums, `second` from the
  kept atlas. Its own pointer, `models/picks.json` (`{run, trained_at, files}`), never `models/cg.json`: an older night refuses a
  name it does not know there and would lose its vectors. A failure is said and costs the week nothing else.
  By hand: `modal run ml/jobs/app.py --job picks`.
- The night brings the file by its pointer (`_picks`, as `_scenes2`: absent is not an error), and publishes the kind `picks` last.

### The server

- `take.mjs`: the kind `picks`, one file of 2 GB at most, its four tables and nothing that runs, meta as above, every blob's length
  checked, no track under two buyers (BP-3, not trusted to the job), not a tenth fewer albums than the one in service. `serve.mjs`: the folder `picks`.
- `POST /picks`, a fan's: `{keys: ["a123", ...], by: "popular" | "taste" | "like" | "second", seeds?: ["a1"], radio?: 12}`. Keys as
  `/taste` (1 to 2,000; a `t` key is accepted and never answered). `like` needs 1 to 10 seeds, `second` an integer radio.
  `{built_at, picks: [["a123", 456], ...]}`: only albums with evidence. 404 `none`: no file, `taste` with no album known, or `like` with no seed that has a vector.
  `taste` is the token's fan: their 20 newest in the index's `owns` with a vector, averaged. Its own in-flight count and day's
  keys, of `/taste`'s size: a list asks for both. The log: how many were asked and answered, and the `by` word.
- `POST /sync/listens`: a row may be 9 long, the ninth `fit | taste | bought | featured | first | close` or null.

### The phone

- `TrackRef.pick: Long = 0` and `how: String = ""`: the picked track beside the featured one, `pick = -1` for First. Both travel in
  the item's address (`?pick=&how=`) and the saved queue, with defaults; the track really served goes in the media item's extras, so the
  address never changes under the player. An address opened again mid-play serves the same track; a new play chooses afresh.
- One place chooses, where the play reads the release: the pick if it streams, else the featured, else the first that streams. The
  title, the heard mark and the listen row are the track really played.
- `feed/Picks.kt`: the map of a list's picks, asked as the list is drawn (026's taste is the pattern), in memory.
- The choice: `Settings`, one key a list (feed, For you, Like this, Owned, Wishlist, fan, artist), and one for all radios. A list never chosen on plays as before.
- The controls: a group "Albums start on" in `RecSheet` and `FeedSheet`, a menu in `ListControls`; "Radio albums start on" in
  Settings. `TasteLine` says "No picks yet. Albums start on their featured track."

## Host page dependencies

None new. The pick is tried against the release the play already reads (`Tracks.read`).

## Data and sync

The choice stays on the device. `picks.db` holds no fan's id and no count under two. An ask is album ids, as `/taste`.

## Permissions

None. The debug build alone may speak plain http to the Mac (`10.0.2.2`, `localhost`) to be tested against a local server.

## Failure modes

| When | Then |
| --- | --- |
| No picks.db, a 404, a timeout, offline | featured; the line where a pick was chosen |
| The pick is gone from the album, or does not stream | featured, then the first that streams |
| The atlas is newer than the file (Sunday) | `second` has no such radio: most bought |
| The week's job fails | last week's file stays |

## Reuse and skips

`/taste`'s body check, limits and night-file opening; the atlas's take; `TasteLine`, `OrderRow`, `SheetHead`. New: one job file, one
server file, one phone file, because nothing holds tracks today. Skipped: a pick inside `/like`, `/recs` and the radio's answer;
a per-fan table; the car's lists (featured, as today); discover; the web (slice B).

## Constitution

BP-1, BP-7: every failure is today's play. BP-3: floor 2, ids only. BP-4: no call to Bandcamp. BP-6: counts and one word. SEC-2: the
fan is the token's. QUAL-3: `tasks.md` names each first test.
