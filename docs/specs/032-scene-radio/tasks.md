# 032 Scene radio on the phone, tasks

Test first, every code task (QUAL-3): write the named test, watch it fail for the right reason, then make it pass.

## Server (`server/`)

1. **`GET /scenes/names`.** Starting test: `server/scenes.test.mjs`, a fixture atlas with a named scene, a blob, a
   not-a-scene and aliases: the route answers `{ built_at, scenes }` with aliases and tier, leaves the not-a-scene out,
   gives an ETag and a 304 on it, 401 without a token, `404 none` with no atlas. AC-3, AC-10, SEC-2.
2. **`band` on radio cards.** Starting test: the existing radio test asserts `band` on each album whose `ent` row has
   one. AC-6 (a row needs its band to play).
   **Done 2026-12-06** with task 1 (`server/scenes.test.mjs`, red then green).
3. **Deploy** (`railway up`), on the person's word. Read `GET /scenes/names` once with the person's token after.

## Phone (`android/`)

4. **`Wire.sceneNames`, `Wire.sceneMine`, `Wire.sceneRadio`.** Starting test: `SyncWireTest` cases for each: the
   real shape parses; another shape is null; an entry of another shape is left out; a `t` key becomes a track row.
   SEC-1.
   **Done 2026-12-06** (`SceneSyncTest`).
5. **`Scenes.search`.** Starting test: `ScenesTest`: "detroit house groove" and "groo detr hou" both find the scene,
   "detroit techno" does not; own scenes first in the night's order; name hits before sentence-only; tier then size;
   not-a-scene never; at most 50; an empty query gives the own list. AC-2, AC-3, AC-4.
   **Done 2026-12-06** (`ScenesTest`, with the state lines of AC-9).
6. **`Scenes.radio`.** Starting test: Not for me out, owned kept, shuffle by a seeded random, at most 200. AC-6.
7. **`Origins.SCENE`.** Starting test: a play from a scene's list carries `scene@032` (the origin test beside 026's). AC-8.
8. **`HttpServer` and `Sync` methods.** Starting test: the fake server records that `sceneNames` is asked with the kept
   tag and that nothing is asked with no token or a refused one. AC-10.
   **Done 2026-12-06** (`SceneSyncTest`, against a real local server; tasks 6 and 7 too).
9. **Radio screen, routes, live tile.** Starting test: a Compose test that the tile reads "Not connected" without a
   token and opens Radio with one; the screen's state lines (AC-9). AC-1, AC-2, AC-5, AC-7, AC-9.
   **Done 2026-12-06** (`RadioScreenTest`, `ScreensTest`; the screen's test was proven by a mutation, as it followed the screen).
10. **Build, install on the Pixel** (confirm it is connected and what is installed first), **live pass** with
    `docs/usability/032-scene-radio.md` after the night has placed the atlas. QUAL-4.
11. **The person's round, 2026-12-06.** Radio's spacing and type, own scenes under a label, the tower icon, the grid
    cell's clip, and the scene list's orders (AC-7b): `released` on `/scenes/radio` rows (`scenes.test.mjs`), kept by
    `Wire.sceneRadio` (`SceneSyncTest.aRadioRowKeepsItsReleaseDate`), sorted by `Scenes.order` (`ScenesTest`).
    **Done 2026-12-06**; the server's `released` waits for its deploy.
