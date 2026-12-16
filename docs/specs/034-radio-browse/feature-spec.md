# 034 Radio you can browse, feature spec

Status: approved 2026-12-15 with covers B (lines) and built the same day; `tasks.md` says what is live. Designs: the
private canvas "Radio redesign" (https://claude.ai/artifact/Cf7E6FXSdmJk1j51i7Wqay). Phone only. Builds on 031 (the scenes) and 032 (Radio).

## Why

The person, 2026-12-15: "make that page nicer": their own radios on a page of their own with icons, the usual ones by
play count, some random ones under "Discover something new", and 16 top-level kinds so it reads as a tree ("I want to
see all chill radios, or all dance music").

## What

- **Radio**, top to bottom: the search; **Your radios**, one card that opens its own page; **Your usual**, the radios
  played most, most first; **Discover something new**, three at random with a button for three others; **Dance** and
  **Listening**, eight kinds each.
- **Your radios**: the person's own, most of their albums first, two a row, each with its cover and Play.
- **A kind** (House): two of the person's own in it first, then its subgroups, two radios each; a chip or a section's
  count narrows the same page to it, and Back widens it again. Its search finds only in it. **Dance** and **Listening** open the same way one level up, a row a kind.
- **A radio, open**: today's list under a header with its cover, its place in the tree and Play.
- **Every radio has a cover**: a contour map worked out from its id, with its subgroup's icon as the hill in the middle,
  in its kind's colour, shifted a little a radio. The same radio always has the same cover.
- Radio's own words say radio where they said scene. Other lists' filter chips keep "Your scenes" (033).

## Rules

- AC-1 A radio's play count is how many times it was started, by its Play or from a row of its list. Counted on the
  phone from this version on: the listen log says `scene@032`, not which scene, so there is nothing to count back from.
  With nothing counted yet, Your usual is not drawn. The counts are read as Radio is opened from Home,
  so a play never moves the page under the finger. Ties: the last played first.
- AC-2 Discover holds no radio of the person's own, none they have played and no catch-all. Three new ones each time
  Radio is opened from Home; coming back from a radio keeps the three.
- AC-3 Every radio sits in one kind and one subgroup. Catch-alls are found by search only. A radio the sort does not
  know (after the atlas is rebuilt) is in Experimental until it is sorted.
- AC-4 Play on a cover or a row starts that radio without opening it; the cover or the name opens it. 48 dp to touch. Dance
  and Listening have small covers with no Play: they only open.
- AC-5 Radio draws at once from the copy kept on the phone, then takes a newer one quietly. No spinner after the first time.
- AC-6 Back returns to the same place in the page, chips and rails included.
- AC-7 A track playing from a radio has **Doesn't belong** in the full player's ••• menu, with a reason if the person
  wants to give one (300 characters). It is kept on the phone until the server took it, then on the server under the
  person's id with the radio's id and name, the track, the time and the reason, for the atlas's next build. The reason is
  the person's own words: never in a log, gone when the fan is deleted. A report changes nothing that plays. A track
  queued by hand from a radio has it too.
- AC-8 While a radio is on the player, every level over it shows a small wave: Home's Radio, Your radios when it is one of
  the person's own, Dance or Listening, its kind, its subgroup's chip and section; and so does the radio itself, on its
  cover wherever that is drawn. It moves while there is sound, and
  stands still paused or with the phone's animations off. A track queued by hand from a radio does not light it.

## How it is built

- **The tree** is `server/scene-kinds.json`, scene id to kind and subgroup under the name it was sorted by, sent as
  `kind`, `sub` and `mixed` (a catch-all) on each row of `GET /scenes/names`; a phone without them ignores them, and a
  phone with them asking an older server puts every radio in Experimental, so the server goes first. How it was sorted,
  and what to do when the atlas is rebuilt: `design/android/radio/README.md`.
- **The index and the own radios are kept on disk** as the server sent them, with their tags (`data/KeptAnswer.kt`), and
  read through the wire's own checks. The own radios are kept under the fan's id: another fan's are never read, and a
  disconnect deletes them.
- **Covers are drawn on the phone** (`ui/Covers.kt`, `ui/Marks.kt`): the background's own `contours()` over a height
  field whose hill is the icon; once, off the main thread, kept as a bitmap, the cover's flat colour until then.
- **Play counts**: `scene_play` (Room v13): scene id, plays, last played. They stay on the phone.
- **Doesn't belong**: `misfit_queue` (Room v14), sent by `POST /sync/misfits`, kept in the server's `misfit` table. Read
  them with `node server/admin.mjs misfits` in the server's container, one JSON line each. The server goes first.
- **The radio a track came from** travels with the track (`TrackRef.scene`, `sceneName`), so the wave and the menu row are
  still there after the app is closed. A queue saved by an older version has neither until a radio is started again.
- **Moving between pages**: a cover travels from a tile or a row to the open radio, and a kind's to its page.

## Left out

- The web. Play for a whole kind at once. Favourites. Syncing the play counts.
