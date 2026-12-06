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

## `POST /scenes/search` — find a scene by name

Body `{ "q": "<=200 chars" }`. The server lowercases and splits on non-alphanumerics, keeps 1 to 8 tokens of 1 to
32 characters each (longer or more is `400 "q"`, the text never echoed back), and requires every token to match
somewhere in a scene's name, sentence or aliases, in any order. Answer:

```json
{ "built_at": 1765000000000, "matches": [
  { "id": 11724, "name": "Hypnotic groove techno", "sentence": "", "level": 0 }
] }
```

Up to 20 matches, an ordinary scene ranked above a "blob"/"catchall" one, ties broken by the scene's own size. `id`
is a node id usable directly with `/scenes/radio`; it is not necessarily one of the fan's own 20 cut scenes — a
search can surface a scene the fan has never bought into.

## `POST /scenes/radio` — a scene's own top albums

Body `{ "id": <integer node id> }` (anything else is `400 "id"`). Answer:

```json
{ "built_at": 1765000000000, "id": 11724, "name": "Hypnotic groove techno", "dropped": 2, "albums": [
  { "key": "a123", "title": "...", "artist": "...", "art": "...", "track": null }
] }
```

Up to 200 albums ranked by buyers, each card looked up live against today's `like/index.db` (not baked into last
week's atlas — a title or art change shows up the same night, same as everywhere else cards are drawn). `artist`,
`art` and `track` are each omitted, not `null`, when the index has nothing for that field; a row whose album has no
card at all today is left out of the list and counted in `dropped`, not shown blank. A node id the atlas does not
have at all (never existed, or the atlas was rebuilt without it) answers `{ "albums": [], "dropped": 0, "name":
null }`, not a `404` — `404 none` is reserved for "no atlas is in service yet".
