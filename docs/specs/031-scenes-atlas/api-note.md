# The scenes API, for the radio and scene-filter specs to build on

Task 20 of `tasks.md`. What a later client (Android's radio, a scene filter on the feed/fan pages/Like this) needs
to know to call these routes; the full shapes are already specified in `impl-spec.md`'s "Interfaces" section — this
is the short version plus the one thing none of the tests above exercise for a caller.

## Auth

Every route below is a fan's own `POST`, the same bearer token as `/like` and `/taste`: `Authorization: Bearer
<token>`. The fan is read from the token alone — a body can never name another fan (SEC-2). They count against the
fan's 60 writes a minute together with `/like`, `/taste` and the `/sync/*` routes (`WRITES_A_MINUTE`, one shared
counter, nothing per-route), and against a shared in-flight cap of 2 at once across the three (`409` past that,
matching `/taste`'s "two requests are already running").

`GET /scenes` (unchanged) still serves the fan's own named cut, up to 20 scenes with their counts — call this
first; its `nodes[].id` are the node ids the three routes below talk about.

## `POST /scenes/album` — where does this key sit in my cut?

Body `{ "keys": ["a123", "t456", ...] }`, 1 to 2,000 keys, the same shape `/taste` takes. Answer:

```json
{ "built_at": 1765000000000, "keys": [
  { "key": "a123", "status": "placed", "leaf": 9931, "cut": 11724 },
  { "key": "t456", "status": "unplaced" },
  { "key": "a789", "status": "unknown" }
] }
```

`leaf` is the sub-leaf the album sits in (always present when `status` is `"placed"`); `cut` is that leaf walked up
to whichever of the fan's own named scenes contains it, **omitted** when none does (the fan has that scene's whole
branch outside their cut, or has no cut yet). `404 none` only when the atlas itself is not in service yet — a fan
with no scenes file of their own still gets `leaf`/`status` for every key, just with no `cut` on any of them.

**The thing to build for, not retry on:** `"unplaced"` (a real album, not yet assigned — new, or waiting for a
week's placement run) and `"unknown"` (not in the atlas at all — too few buyers, or outside the graph entirely) are
both ordinary, stable answers, not errors and not "ask again in a second". A list filter or chip should render a
third state for them (no scene, filtered out of every scene, whatever fits the surface), never a spinner or a
retry loop. The same key can answer `"unplaced"` for weeks and then `"placed"` after a Sunday placement run; it can
also stay `"unknown"` indefinitely if it never crosses the atlas's own thresholds.

## `GET /scenes/names` — every scene, to search on the client (spec 032)

Replaced `POST /scenes/search` (removed 2026-12-06: whole-word match, no caller, and a POST per keystroke would spend
the 60-a-minute write budget sync shares). A metered read like `GET /scenes`. Answer:

```json
{ "built_at": 1765000000000, "scenes": [
  { "id": 11724, "name": "Hypnotic groove techno", "sentence": "...", "aliases": ["..."], "tier": 0, "size": 812 }
] }
```

Every named scene not flagged not-a-scene (about 1,330; 378 KB, 112 KB gzipped, sent gzipped to a client that says
`Accept-Encoding: gzip`). `tier` 1 is a scene flagged `blob` (one label or one artist) or `catchall`; `size` is the
node's album count. The same for every fan; nothing per-fan. `ETag` names the night's file (`"<built_at>-<inode>"`),
so a client keeps its copy and asks with `If-None-Match`: `304` while it is current. A client searches it itself
(032: every typed word the start of a word of the name, sentence or aliases, in any order) and sends nothing typed.
A fan's own scene whose id is not in this index (an unnamed node) matches on its own name from `GET /scenes`. The
list filter reuses this index and the `scene/{id}` list on the phone.

## `POST /scenes/radio` — a scene's own top albums

Body `{ "id": <integer node id> }` (anything else is `400 "id"`). Answer:

```json
{ "built_at": 1765000000000, "id": 11724, "name": "Hypnotic groove techno", "dropped": 2, "albums": [
  { "key": "a123", "title": "...", "artist": "...", "band": 77, "art": "...", "track": null }
] }
```

Up to 200 albums ranked by buyers, each card looked up live against today's `like/index.db` (not baked into last
week's atlas — a title or art change shows up the same night, same as everywhere else cards are drawn). `artist`,
`band` (032), `art` and `track` are each omitted, not `null`, when the index has nothing for that field; a row whose album has no
card at all today is left out of the list and counted in `dropped`, not shown blank. A node id the atlas does not
have at all (never existed, or the atlas was rebuilt without it) answers `{ "albums": [], "dropped": 0, "name":
null }`, not a `404` — `404 none` is reserved for "no atlas is in service yet".
