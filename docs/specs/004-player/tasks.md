# 004 The player, tasks

Test first, every task (QUAL-3). Two pre-work probes come first because two acceptance criteria depend on their answers.

## Phase 0, probes

- [ ] **P1** (with the person) Media keys spike: an offscreen document with `<audio>` and `navigator.mediaSession` handlers; do the keyboard media keys reach it? Result recorded in `docs/tech/decisions.md`; decides AC-14.
- [x] **P2** (done live 2026-09-08: crumbs are in `meta#js-crumbs-data`; add and remove both 200) Wishlist crumb: one live add-and-remove on a release the person names, with the request and answers captured (crumb placeholdered) into `src/host/__fixtures__/collect-item.json`; `FEED_REFERENCE.md` row corrected. Decides the adapter's retry shape. (AC-13)

## Phase A, manifest, worker, offscreen

- [x] **A1** Manifest: `offscreen`, background worker, `minimum_chrome_version` 116, `media-src`. Test first: `tests/manifest.test.ts` expects exactly these; offscreen page not in WAR; no `commands`. (AC-18)
- [x] **A2** `src/messages.ts`: port names and schemas; `PlayerView`/`PopupView` types have no URL field (a type-level test plus a runtime assertion that stringified views contain no `http`). Test first. (AC-16)
- [x] **A3** `src/worker/player.ts`: record load/save with the cadence; `ensureOffscreen` with `getContexts` and one in-flight promise; command routing; `ended` advancing queue-then-run; `needStream` to the feed port; seen write on `played10s`; idle close through an alarm. Test first with `fakeBrowser` and fake ports. (AC-4, AC-6, AC-9, AC-10, AC-15, AC-17)
- [x] **A4** `src/offscreen/audio.ts`: load/seek/pause/resume, ticks at 250 ms, ten-second counter, error reporting, Media Session metadata and handlers, unload clears. Test first with a fake `HTMLMediaElement`. (AC-8, AC-14, AC-15)
- [x] **A5** Fixture gate lists the folder (`readdirSync`) and covers every file. (AC-18)

## Phase B, adapters

- [x] **B1** `src/host/feed.ts`: `featuredTrackId`, `collectBlock`, `pageBody`. Test first on `feed.html`. (AC-1, AC-5, AC-7)
- [x] **B2** `src/host/streams.ts`: `fetchStreams` projection from `tralbum-details.json` with an injected placeholder URL; asserts `projectRelease` output is unchanged and URL-free; asserts only `https://*.bcbits.com` URLs pass. Test first. (AC-2, AC-16)
- [x] **B3** `src/host/wishlist.ts`: the crumb protocol against `collect-item.json` (plain ok; 403 invalid_crumb then ok; two failures → failure without the crumb in it); `reflectWishlisted` toggles the class. Test first. (AC-13)
- [x] **B4** `src/host/takeover.ts`: capture-phase interception on the list only; Bandcamp's bubbling handler never fires; sidebar previews untouched; remover restores the first click. `pauseHostAudio`. Test first. (AC-1, AC-17)
- [x] **B6** (2026-09-08, after shipping) `src/host/crumb.ts` + `src/host/follow.ts`: the crumb protocol factored out of the wishlist adapter; `setFollowing` against `follow-band.json` (both states; challenge replayed once; refusal and bad ids never leak or post). Test first: `follow.test.ts`; the wishlist tests unchanged. (AC-19)
- [x] **B7** (2026-09-08, after shipping) `newReleases`, `findNewReleases`, `isShown` in `feed.ts` against the fixture's forty tiles; `interceptSidebarPlay` in `takeover.ts` (play control and Preview taken, title link, remove, buy now and wishlist left alone, remover restores). Test first: `sidebar.test.ts`, `takeover.test.ts`. (AC-20)
- [x] **B5** `src/host/player.ts`: `onStart` and `enabled()`; the observer stands down when `body > audio` is not exactly one. Test first. (AC-3, AC-15)

## Phase C, the feed side

- [x] **C1** `src/player/run.ts` pure: build from cards (visible, present order, cursor at the pressed card), next with queue-first and already-played skip, prev with the three-second rule, album expansion at the boundary. Test first. (AC-4, AC-6)
- [x] **C2** `src/player/client.ts`: the feed port; sends play with the first stream; answers `needStream` under the scheduler lease; reconnects with backoff; `hostPlaying`. Test first with fake ports. (AC-1, AC-3, AC-16)
- [x] **C3** Kit changes (E1-style, logged): `PlayerBar` props and hit boxes, `Scrubber` focus, drawer rows as buttons, `NowPlaying`, `QueueButton`, `MiniPlayer`. Test first: `tests/kit-a11y.test.tsx` additions. (AC-5, AC-7, AC-11, AC-12)
- [x] **C4** `src/player/bar.ts` + `PlayerView.ts`: mount, spacer, rail clearance, live region, drawers with focus and Escape, states (fetching, restored, end of feed, pending). Test first against `feed.html` with a fake port. (AC-7, AC-8, AC-10, AC-11, AC-12)
- [x] **C5** `queueControl.ts` and `nowPlaying.ts`: per-card `li` host with a button; the mark in the art-marks row following the current story key. Test first. (AC-4, AC-5)
- [x] **C7** (2026-09-08) Follow control: kit `PlayerBar` and `AlbumDrawer` props; `BarContext.following` (null hides it); `toggleFollow` in the wiring with the page's `followingBands` and per-artist overrides. Test first: `tests/kit-player.test.tsx` "follow control", `bar.test.ts` follow case. Live: the person's first press is the first live round trip (the probe was not run from the driver). (AC-19)
- [x] **C8** (2026-09-08) `client.play(card, source)`, `lookup`; art marks `tiles()`; `BarHandle.setDrawer`; wiring: the sidebar listener, a tile's run from the shown tiles, Preview opening the album drawer when the release arrives with more than one track. Test first: `client.test.ts` sidebar case, `artMarks.test.ts` tile case. (AC-20)
- [x] **C6** Wiring in `src/feed/wiring.ts` and `src/content/run.ts`: takeover behind the switch, bar mount on first play or restored record, watcher on every bandcamp page; switch-off does AC-17. Extend `run.test.ts`. (AC-1, AC-3, AC-17)

## Phase D, popup and closing

- [x] **D1** Popup `MiniPlayer` row through the popup port; "Open the feed to resume". Test first. (AC-9, AC-10)
- [x] **D2** (bar and queue control tests live in `src/player/`; storage hygiene extended) Storage hygiene: a session that plays, queues, wishlists and restarts leaves no `http`, `crumb`, `streaming_url` in storage; the player record has the declared shape and caps. (AC-16)
- [x] **D3** `pnpm build`: manifest diff exactly the four lines (`offscreen`, worker, 116, `media-src`); content script 146 KB minified (was 110 KB after 003), worker 39 KB, offscreen 2 KB, popup 28 KB. (AC-18)
- [x] **D4** Reviewers on the diff (code, host page, security, UX). Resolved: a load sent before the offscreen port arrives is held and flushed (or given up on with a word after five seconds) instead of dropped with `busy` stuck; a queued track carries its own story key so the played set matches the run; ticks render on Preact's schedule and only track changes flush synchronously; a play press records a rate limit as a backoff instead of wiping one, and never runs without the lease; Bandcamp's free-play limit per track is honoured with local play counts; a far seek reloads the stream with `nl=1` like Bandcamp's player; the off-feed watcher uses its own `bandpass/host` port, one short-lived port per host play, and is never mistaken for a feed tab; every Bandcamp audio element on a page is paused and watched, none in another extension's container; the collect list is the adapter's; the wishlist toggles only `wishlisted` and refuses owned items; the release link comes from the release call and lives in memory; the album drawer shows label and year; story keys are bounded; the extension CSP names img, connect and frame sources; fonts are refcounted between the rail and the bar; the drawer region takes focus and the opener pill gets it back; the Queue control is ochre at rest and stays focusable when queued; the art row drops the track count while a card plays; `#pgBd` is in the fixture. Deferred with reasons: an idle close of the offscreen document (needs `alarms`; a paused document costs little); the second line's four meanings sharing one slot (logged for the designer); a 700 px floor for the bar (the feed already needs 1539 px for the rail); the popup row's shift on open (the row appears only when something is loaded); the scrubber's unplayed rail contrast, a drawer close control and a wishlisted state on the drawer's button (logged); `prefers-reduced-motion` (the only transitions are 90 ms on the scrubber).
- [x] **D5** Live usability per `docs/usability/004-player.md`: run 1 in `docs/usability/log.md` (S1, S2, S4, S5 pass; S3 navigation passes). The person accepted the build on 2026-09-08 after the card tweaks; the off-feed pause, S6, the popup, the restart restore and the media-key press remain theirs to report, AC-14 closed 2026-09-08 evening: the person's media key play/pause worked. The person also confirmed follow and unfollow (AC-19), the 216 px rail on a narrower window, and a 7d Rebuild with the tab in front.
