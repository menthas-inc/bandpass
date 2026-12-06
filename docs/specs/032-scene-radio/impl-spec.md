# 032 Scene radio on the phone, impl spec

Two tracks: **Server** (one new read, one field added to an existing answer) and **Phone** (the Android app). No
extension track: the web's radio is out of scope.

## Host page dependencies

None. The radio reads our server only; nothing on bandcamp.com is read or changed. Plays go through the phone's
existing player and its existing stream resolver (`play/Resolver`), which fetches a fresh stream URL per play as every
other list does today.

| Field | What |
| --- | --- |
| Pages | none |
| Selectors | none |
| Endpoints | none new; a play resolves its stream through the existing resolver, on the person's press |
| Page data | none |
| Rate | none added on Bandcamp |
| When it breaks | not applicable |

## Data and sync

- **Server, read only.** Nothing of an ask is stored; the log line holds counts (BP-6).
  - `GET /scenes/names` (new; fan token; metered read, `READS_A_MINUTE`): the atlas's search index whole,
    `{ built_at, scenes: [{ id, name, sentence, aliases: [..], tier: 0|1, size }] }`, built from `AtlasNight.index`
    (named, not flagged not-a-scene; tier 1 = blob or catch-all). `ETag: "<built_at>"`, `304` on `If-None-Match`.
    `404 none` with no atlas. About 1,340 entries, under 500 KB.
  - `POST /scenes/radio` (031, unchanged but for one field): each album gains `band` (from `like/index.db`'s `ent.band`),
    which the phone needs to draw and play a row.
  - `GET /scenes` (031, unchanged): the fan's own scenes, `{ v: 2, built_at, nodes: [{ id, name, sentence: "", level, count }] }`.
- **Phone, memory only.** `Radio` (a holder object beside `Like`) keeps the names index with its ETag, the fan's own
  scenes, and the last scene list opened. All go with the process (switch-off story). Nothing is written to Room;
  nothing syncs.
- **What the server learns:** that this fan opened Radio (two reads), and which scene ids they played or opened. It
  never sees what was typed: search runs on the phone over the index (AC-10). This is within BP-3 (ids of a list the
  person asks Bandpass to work on).
- **Unreachable server:** whatever is shown stays, with one line and Retry (AC-9). Plays already started keep playing.

## Permissions

None added. The app already holds `INTERNET` and talks to the same server origin.

## Server track

- `server/scenes.mjs`: `Atlas.names()` returns `{ built_at, scenes }` from the open night's `index` (aliases kept on
  the index entry, as they are already parsed there). `EntNight`'s select adds `band`; `radio()` passes it through
  when not null.
- `server/main.mjs`: route `{ method: "GET", path: "/scenes/names", auth: "fan", metered: true }` answering a `Raw` with
  the ETag and the 304, `404 none` without an atlas. It does not take the `/scenes/*` in-flight cap: it is one
  in-memory read, metered like `GET /scenes`.
- Routes match by exact path, so `/scenes/names` and `GET /scenes` cannot collide. `POST /scenes/search` (031) is removed: no caller, whole-word match (the lead review).
- The answer is made once a file (body, gzipped body, tag `"<built_at>-<inode>"`), and the 304 is checked before anything else.

## Phone track

- `sync/Sync.kt`
  - `Wire.sceneNames(text)`: the index, or null for another shape (an entry of another shape left out; ids positive
    whole numbers, words cut to the usual `TEXT`, at most 5,000 entries). `Wire.sceneMine(text)`: the fan's own
    scenes, `v` must be 2, asked with its own kept tag. `Wire.sceneRadio(text)`: rows as `RecRow` in the server's order (`a<id>` an album,
    `t<id>` a track sold on its own), a row with no title left out, at most 200.
  - `Server.sceneNames(token, tag)`, `sceneMine(token)`, `sceneRadio(token, id)` with an `HttpServer` override each:
    `sceneNames` on `recs()`'s GET-with-tag pattern, `sceneMine` likewise, `sceneRadio` through `asked()`.
  - `Sync.scenes…` wrappers with `like()`'s standing rules (no token, another account's, a refused token: nothing asked).
- `feed/Scenes.kt` (new, pure): `Scenes.search(index, mine, query): List<SceneHit>`, AC-3 and AC-4 exactly:
  words split on `[^a-z0-9]+` after lowercasing; every query word a prefix of some word of the scene; the person's own
  first in the night's order, then name-or-alias hits before sentence-only ones, then tier, then size; at most 50. An own
  scene whose id is not in the index matches on its own name. `Scenes.radio(rows, hidden, shuffle)`: Not for me out,
  owned kept but shuffled after the rest (the lead review: a scene's most bought are the ones the fan most likely owns), for Play (AC-6).
- `play/TrackRef.kt`: `Origins.SCENE = "scene@032"` (AC-8).
- `ui/Radio.kt` (new): `RadioScreen`: the search pill from `SearchScreen.kt`, then rows. An own scene row sits on
  `Tide.accentTint` with its count; every row has a Play button and opens the scene's list on a press. The states
  of AC-9 as one line each, with Retry where the server did not answer.
- `MainActivity.kt`: routes `radio` and `scene/{id}`. The scene's list is `RecList` with `RecsState(heading = name,
  standing = RecStanding(note = sentence, ...), key = "scene/<id>")`, its rows through the existing `recsView`
  (so Unheard only, Not for me, hearts, Play from a row all come free). Owned albums stay: the scene's rows are passed
  with an empty `mine` set, so owned and wishlisted albums both stay listed.
- `ui/Screens.kt`: `RadioTile` live when connected (opens `radio`), "Not connected" otherwise (AC-1).

## Failure modes

| What | What the person sees |
| --- | --- |
| No atlas (`404 none` on names) | "Scenes are being built. They arrive after the next night." Box disabled. |
| No own scenes (`404` on `/scenes`, or `v` not 2, or no nodes) | One line under the box: "Your scenes arrive after the next night." Search works. |
| Server unreachable / 429 | "Couldn't load scenes" with Retry; what was shown stays. |
| Asked, not answered | "Finding scenes…"; no "none of your own" line before the fan's own scenes have answered. |
| Token refused | The Sync section's own line, "Not connected. That token no longer works.", on Radio and the scene list, as Like this says it. |
| Radio answer with no playable rows | The list says "Nothing in this scene to play."; Play from Radio says the same in the snackbar line. |
| Answer of another shape | Treated as unreachable; nothing of it is used. |

## Edge cases

- An own scene's label may carry `(id)` where two cuts share a name (cut writer's rule). Shown as is.
- Atlas replaced mid-visit (new `built_at`): the next Radio open fetches with the old tag, gets 200, replaces.
- A scene id from the fan file the atlas no longer has: radio answers `albums: []`, the "Nothing to play" line.
- Query of only punctuation: no words, so the empty-box list is shown.

## Constitution check

- DEV-1: one GET, one field, one pure search function, one screen; the list screen is reused whole.
- QUAL-1, QUAL-3: every AC starts from a failing test (tasks.md names each).
- QUAL-4: phone scenarios in `docs/usability/032-scene-radio.md`, a live pass on the Pixel.
- SEC-1: every server answer is checked by `Wire` before use; text drawn through Compose `Text` only.
- SEC-2: fan token, server-side; the names index is the same for every fan, the own scenes are the token's fan's.
- BP-1, BP-4, BP-5: no host page touched, no permission added.
- BP-3: ids only to the server; nothing typed leaves the phone.
- BP-6: the server's log line holds counts; the phone logs outcome and size only.
- BP-7: nothing of the person's own is written by this feature; a dead server leaves the screen as it was.
- BP-9: Tide tokens only (`accentTint` for own rows, as Home's tiles use it).

## Reuse and skips

| Piece | Rung |
| --- | --- |
| Search index on the server | already there: `AtlasNight.index` (031) |
| `GET /scenes/names` ETag and 304 | already there: `fanFile`'s pattern, `Raw` |
| Phone GET with a tag | already there: `HttpServer.recs` |
| Phone POST | already there: `HttpServer.asked` |
| Scene list screen | already there: `RecList` / `RecsState` / `recsView` |
| Search pill | already there: `SearchScreen.kt` |
| Local prefix search | new code, `feed/Scenes.kt`, about 40 lines |

Left out on purpose: the server's `/scenes/search` stays unused by the phone (whole-word match, and a POST per
keystroke would spend the 60-a-minute write budget sync shares). No Room table: the index is fetched once an open and
304s after. No endless radio, no multi-scene radio (feature spec). `shortcut:` the index lives in memory only; keep it
in a file beside the app's cache if opening Radio on a slow network is felt.
