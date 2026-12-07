# 033 A scene filter on every list, tasks

Each task names the test it starts with (QUAL-3): written, run and seen failing for the right reason, then the code.

## Web: the ask (slice A's ground)

- [x] **W1** `ServerLists.scenes` and `get("scenes")` (AC-4, AC-6; SEC-1). Starts with `src/sync/lists.test.ts`: an answer
  with a key not asked, a bad status, a `cut` of 0 or a string, refused whole; a good one gives `[key, cut ?? 0]` for
  every key; 404 `none`, 401 `not-connected`; the body is the sorted keys only; the mine file of another shape is none.
- [x] **W2** `TasteRelay` `kind: "scenes"` with `mine` (AC-6, AC-10; BP-8). Starts with `src/worker/taste.test.ts`: a
  scenes request says `mine` first, then runs; a held key is not asked again; a port from another extension or page is
  dropped; the taste relay is unchanged.
- [x] **W3** `loadScenes` (AC-6). Starts with `src/taste/client.test.ts`: cut values past 1,000 accepted, a negative or
  fractional one dropped, a key not asked dropped, `mine` delivered, names cut at 120.
- [x] **W4** `src/scenes/filter.ts` (AC-1 to AC-3, AC-5, AC-7 to AC-11). Starts with `src/scenes/filter.test.ts`: keeps
  with none on, any of several, Not in your scenes, a track under none always kept and counted nowhere, a key with no
  answer kept; the eight largest drawn plus any on, More; the drawn order stable as the list grows; nothing drawn when
  everything is under none; the clause's four sentences; growth coalesced into one ask a second; another night ignored.
- [x] **W5** Kit: `scenes` on `FilterRail` and `CollectionControls`, their `.d.ts` (AC-1 to AC-3, AC-7). Starts with the
  kit tests (`src/rail/mount.test.ts`, `src/collection/controls.test.ts`): a "Your scenes" group of checkboxes whose names
  hold their counts, None while any is on, More, `waiting` keeps the head.

## Web: the surfaces

- [x] **W6 Slice A, the feed tab** (AC-13). Starts with `src/rail/controller.test.ts`: keys asked on a pass, a scene on
  hides the cards it refuses live without dirtying Rebuild, the clause in the status.
- [x] **W7 Slice A, For you and Like this** (AC-13, AC-11). Starts with `src/recommend/wiring.test.ts`: the list's keys
  asked as it draws, a toggle filters, a new seed or tab clears the choices.
- [x] **W8 Slice B, collection and wishlist** (AC-14). Starts with `src/collection/wiring.test.ts`: a scene on draws
  Bandpass's grid of what is read and starts no read; the selection stored is unchanged.
- [x] **W9 Slice B, band page** (AC-14; BP-1, BP-4). Starts with `src/host/bandpage.test.ts`: `hideGridCards` hides and
  restores exactly, and `gridCards` still returns a card we hid; then `src/band/wiring.test.ts`: a scene on hides the
  refused cards, None shows them where they were.

## Phone (slice C)

- [x] **P1** `Wire.sceneAlbum` and `SyncApi.sceneAlbum` (AC-6; SEC-1). Starts with `WireTest`: the same refusals as W1.
- [x] **P2** `feed/SceneFilter.kt` (AC-1 to AC-3, AC-5, AC-7 to AC-9). Starts with `SceneFilterTest`: the same cases as W4.
- [x] **P3** The chips and the sheets (AC-15). Owned, Wishlist, a band's screen, another fan's page, the feed's and
  For you's and Like this's sheets; the ask on arrival. Starts with the pure tests above and `SceneListsTest` (the
  rankers); `SceneScreensTest` draws each surface under Robolectric (seen red with the chip row taken out). The device
  pass is C3's: the emulator was offline.

## Close

- [x] **C1** `design/decisions.md` entry with **Design system impact**; the kit's `card.html` shows the group.
- [x] **C2** Rendered screenshots of each list's filter for the person (kit render with real-shaped data; the phone's
  screens on the emulator or the Pixel). In `shots/`: the web's from the kit components bundled as they are in the repo,
  the phone's from `SceneScreensTest` (Robolectric, the light test theme, not the device's background).
- [ ] **C3** The live pass (`docs/usability/033-scene-filter.md`) once the atlas is in service. QUAL-4.
