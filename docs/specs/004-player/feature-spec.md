# 004 The player, feature spec

Status: shipped 2026-09-08 (implementation, four code reviews, live run 1, the person's acceptance). AC-14 closed the same evening: the person pressed play/pause on a media key and it worked. AC-19 (follow) and the 216 px rail floor confirmed by the person the same evening. The person confirmed the off-feed pause, switch-off from the popup, the popup mini player and the restart restore the same evening: every acceptance criterion has now been seen live. Product-level; the how is in `impl-spec.md`.

## Why

Bandcamp's own player stops at every page load, plays one card at a time, and knows nothing about the order the rail just built. The person wants to press play on a story and have the feed keep going, in the order they chose, while they browse, with the bar at the bottom where the design put it. This spec ships the kit's `PlayerBar`, `Scrubber`, `QueueDrawer` and `AlbumDrawer` on the feed, playback that survives Bandcamp's full-page navigations, and the wishlist toggle deferred from 002 and 003.

## What

1. **Bandpass takes over play on the feed.** With Bandpass on, pressing the play control on a story card's art plays through Bandpass: a track story plays that track; an album story plays its featured track (until 2026-09-08 evening the whole release; the person: one track per card, the rest of an album only through "Queue all"). Bandcamp's own player is paused. That control is the only one taken over, it is named as such (BP-1, amended for this spec), and with Bandpass off it is Bandcamp's again. (2026-09-08, after shipping, at the person's request: the sidebar's "New releases" tiles too, their play control and their Preview button, so every way to start music on the feed page goes through Bandpass; item 1a, AC-20.)
1a. **The sidebar's tiles.** Pressing play on a "New releases from artists you follow" tile plays it through Bandpass with a run made of the tiles Bandcamp shows, in their order; pressing Preview does the same and opens the album drawer in place of Bandcamp's embedded player. The tile's art carries the playing cover. Tiles get no Queue control. Whenever Bandcamp's own player starts anywhere on bandcamp.com, Bandpass pauses itself.
2. **A run.** Pressing play materialises a run: the visible cards' items in the list's present order, with the pressed card as the cursor. When an item ends the run continues; items the person queued explicitly (a **Queue** control on each card) go first. The **Queue** pill is always on the bar and its list is the whole picture (2026-09-08 evening): the last five played, the current track in the middle, then what was queued, then the run's next cards; queued rows can be removed, run rows skipped or jumped to; Clear empties the queue and drops the rest of the run. The run is what continues, not the page: navigating away, Bandcamp refilling the list, a Rebuild, or New only hiding the playing card change nothing about what plays next. Pressing play on another card starts a new run. The end of the run is the end: the bar says so and offers nothing more.
3. **The bar** (`PlayerBar`, fixed at the bottom of the feed page, 104 px closed, the `Scrubber` as its own row; since 2026-09-08 evening not across the page but a fifth wider than the story column and centred under it, the drawers listing tracks in one column that scrolls past eight rows): art, title, artist, album; previous, play/pause, next; seek; time; the wishlist heart; the Queue and Album pills that open the drawers upward over the feed; a link to the track on Bandcamp. The playing card carries a now-playing mark. The bar mounts on the feed page only; playback continues while the person is elsewhere on bandcamp.com, and the popup shows what is playing with play/pause. Because the audio lives outside any tab, Chrome shows no playing icon on the feed's tab; while playing, the toolbar icon carries a play badge and the feed page's title a play mark instead (2026-09-09, at the person's request).
4. **Playback survives navigation.** Audio lives outside the page. Leaving the feed and coming back finds the same track at the same position, playing or paused as it was. Queue, run, current track and position persist across a browser restart as a paused player; the first press after that fetches a fresh stream, which needs the feed page open.
5. **The album drawer** (`AlbumDrawer`): the release behind the current track with its full track list; play any track; queue all; open the release on Bandcamp; follow the artist; add any track to the cart (2026-09-08 evening; "Wishlist album" left the drawer the same evening, the bar's heart covers it).
5a. **The cart** (2026-09-08 evening). A dollar-sign button on the bar adds the release behind the current track to the person's Bandcamp cart at its minimum price, and one per track in the album drawer adds that track; the price is in the button's name; a pending state while it goes; "in your cart" after; nothing for owned or unpurchasable items. Follow on the bar is an icon too. What the person owns is marked (tweak 2026-10-14): the owned glyph after the bar's title when the playing track or its release is theirs, and on each owned row of the album drawer in a slot of its own between the heart and the disabled cart.
6. **Wishlist.** The heart on the bar and the drawer's action add and remove the item from the person's Bandcamp wishlist through the page's own call, with a pending state while it goes; the card's own wishlist control follows; the collection cache is invalidated so the rail's "Not in my collection" follows too.
6a. **Follow** (added 2026-09-08 after shipping, at the person's request). A Follow pill on the bar and a button in the album drawer follow and unfollow the current track's artist through the page's own call, with a pending state while it goes; the pill reads "Following" and is pressed when the person follows the artist, from the page's own list of followed artists at load and from what was toggled since.
7. **Media keys.** Play/pause, next and previous from the keyboard media keys and the OS media widgets, with title, artist and art, if a spike shows the platform routes them to us (else 004.1).
8. **Seen.** Ten cumulative seconds in the Bandpass player marks the story seen, the same rule and store as 003; while Bandpass owns play, Bandcamp's player no longer writes seen.
9. **Streams.** Each play fetches the track's stream fresh, as the person's session, from the feed page; it is used for that play only and lives nowhere else. A track Bandcamp says is not streamable, or whose stream fails twice, is skipped with a word.

Not in this spec: the bar on pages other than the feed (the popup covers control elsewhere), a volume control, lyrics, downloads, custom artist domains, the server.

## Acceptance criteria

Taking over play:

- **AC-1** With Bandpass on, a click on a story card's art play control (`.tralbum-art-container`, the one control taken over) starts Bandpass playback of that story's item and does not start Bandcamp's player; if Bandcamp's player was playing, it is paused. Bandcamp's sidebar previews, the waypoint player and every other control are untouched. With Bandpass off, the same click behaves exactly as Bandcamp built it, because the listener is gone, not gated.
- **AC-2** A track story plays its track; an album story plays its featured track only (2026-09-08 evening; the rest of the release plays only when queued, and "Queue all" queues it from memory with no second release call). A track Bandcamp marks not streamable is skipped with an announcement; a stream that fails is retried once, then skipped.
- **AC-3** When Bandcamp's own audio starts on any bandcamp.com page, Bandpass pauses.

The run and the queue:

- **AC-4** Pressing play stores a run of the visible cards' items in the list's present order with the cursor at the pressed card. When the current item ends, the next explicitly queued item plays if any, else the next run item (one track per card since 2026-09-08 evening). At the end the player stops, the bar says "End of the feed", next is disabled.
- **AC-5** Each card carries a Bandpass **Queue** control in its actions row; it appends the item without interrupting playback; the Queue pill is always there and shows the count of what comes next (queued plus the run's remaining cards); the drawer lists the last five played as plain rows, the current row marked and scrolled to the middle, the queued tracks (play from a row, remove a row) and the run's next cards (play jumps there, Skip drops it from this run); Clear empties the queue and the rest of the run; shuffle shuffles the queue; all from the keyboard too (2026-09-08 evening).
- **AC-6** Previous restarts the current track after three seconds, else goes to the previous item in the run; next skips to what AC-4 says is next.

The bar:

- **AC-7** On the feed page, at 700 px and up, the bar is fixed at the bottom, 104 px tall closed, and the page's last story is reachable above it through a Bandpass spacer, never a change to Bandcamp's own layout; the rail's bottom keeps clear of it. It shows art, title, artist and album, the transport, the scrubber with position and time, the heart, the Queue and Album pills, and a link to the track on Bandcamp in a new tab. With nothing ever played it is not mounted. Every control is a real button with a name and a 44 px hit area; the scrubber shows focus.
- **AC-8** Seeking moves the playhead; position updates at least four times a second while playing over a port, with storage written on pause, end, every ten seconds while playing, and on unload; a polite live region announces every track change; a fetching state shows while a stream loads.
- **AC-9** Leaving the feed page and returning within a session finds the bar showing the same track, position and playing state; the popup shows the current track's art, title and artist with play/pause whenever something is loaded, on any page, as a glance.
- **AC-10** After a browser restart the run, queue and current track are restored paused at the saved position; the bar shows it as restored; pressing play on the feed fetches a fresh stream and resumes; the popup says "Open the feed to resume".

Drawers:

- **AC-11** The Album drawer shows the current track's release (title, artist, label, year, art) and every track with its number and duration, the current one marked; play a track, queue all, open the release on Bandcamp in a new tab, follow the artist, add a track to the cart; rows are buttons (the play button and, when the track has a price, a 44 px cart button). "Wishlist album" was removed 2026-09-08 evening.
- **AC-12** One drawer at a time; opening one overlays the feed and moves focus into it; Escape closes it and returns focus to its pill; the pills carry expanded state; the story list never moves.

Wishlist, follow and media keys:

- **AC-13** The heart reflects whether the item is wishlisted from the collection summary; pressing it posts through Bandcamp's own call with the crumb replayed from the isolated world, shows pending until the answer, then updates the card's own wishlist control's state classes and invalidates the collection cache. The crumb is held in a local variable only.
- **AC-14** If the spike passes: media keys and the OS media widget control play/pause, next and previous and show title, artist and art; metadata is cleared on switch-off and unload.
- **AC-20** (added 2026-09-08) Inside the sidebar block, a click on a tile's play control or its Preview button is taken in the capture phase, Bandcamp's handlers never run, the tile is handed to the player with a run of the shown tiles (a hidden one only when it was pressed), Preview also opens the album drawer once the release is loaded; the tile's title link, remove control, buy now and wishlist are untouched; the listener is removed on switch-off. The playing tile's art carries the now-playing cover; no task is queued on a tile's account.
- **AC-21** (added 2026-09-08 evening) The cart. The bar carries a dollar-sign button named "Add <release> to cart · <price>" when the release call gave a price, the item is purchasable and not owned; pressing posts `POST /cart/cb` with `req=add` at that price (the minimum for name-your-price) and quantity one, shows pending, then reads "In your cart" (pressed, filled) for the session; a failure leaves it with a note. Each album-drawer track with a price gets the same button for the track. Nothing is posted twice for the same item.
- **AC-19** (added 2026-09-08) The Follow pill (an icon button since the same evening) on the bar and the album drawer's button reflect whether the person follows the current artist (the page's `following_bands` at load, then the toggles made here); pressing posts `fan_follow_band_cb` through Bandcamp's own call with the same crumb protocol as the wishlist, shows pending until the answer, then reads Bandcamp's `is_following`. A failure leaves the state as it was with a note. The pill is a real button with pressed state; it is absent when the artist is unknown.

Seen and streams:

- **AC-15** Ten cumulative seconds of Bandpass playback marks the story seen in 003's store; the host-player observer stops writing seen while Bandpass owns play.
- **AC-16** A stream URL lives only in the fetching content script and the offscreen document, travels over one point-to-point port, is never written to storage, never in a broadcast, never in the popup, never in a log; the release projection is never widened to carry it.

Gates:

- **AC-17** Switch-off pauses and unloads Bandpass playback, closes the offscreen document, unmounts the bar, the spacer, the now-playing mark and the Queue controls, removes the play listener, and clears media metadata; the player record is kept. Bandpass's own play control takeover is gone on the first click after.
- **AC-18** New manifest lines are exactly: the `offscreen` permission, a background service worker, `minimum_chrome_version` 116 (`getContexts`), and `media-src https://*.bcbits.com` in the extension pages' CSP; no `commands`, no host permission for the image or stream hosts, the offscreen page not web-accessible, `externally_connectable` absent. Every new selector and call lives in `src/host/` with a fixture test; the fixtures folder is gated by directory listing, not a hand-kept list. The content script stays under 200 KB.

## The switch-off story

Off: audio stops and unloads, the offscreen document closes, the bar, spacer, marks and Queue controls go, Bandcamp's own play control works on the first click. The player record stays. On: the bar returns paused where it was.

## Out of scope

The bar outside the feed page, volume, lyrics, downloads, custom artist domains, "update run" when the feed's order changes mid-run (press play again), the server (006, account and sync; 005 became the wishlist on 2026-09-09). The follow toggle was out of scope at shipping and added the same day (item 6a, AC-19).

## Decided at clarification (2026-09-08)

- Bandpass takes over Bandcamp's art play control on the feed (one player, continuity).
- Play, then continue down the visible feed in its present order; an explicit Queue action jumps the line.
- The bar mounts on the feed page only; the popup controls playback elsewhere.
- In 004: the wishlist toggle in the bar, media keys and OS controls (spike-gated), and the album drawer's wishlist and open-on-Bandcamp actions.

## What the review changed

Four reviewers on the clarified draft. Taken: the takeover is an explicit amendment to BP-1 naming the one control, with switch-off removing the listener; continuation is a stored run, not a DOM query, which also settles New only hiding the playing card and Rebuild mid-play; the first service worker is a deliberate decision with the worker doing no Bandcamp request; streams and the crumb stay in the content script and travel over one private port, never a broadcast; Bandpass pauses when Bandcamp's own audio starts; non-streamable tracks and failed streams are skipped; storage cadence is stated; the player record is local-only forever and capped; the release projection is never widened with stream URLs; media keys are spike-gated; the popup's mini player, the now-playing mark, the per-card Queue control, the end-of-run note, fetching and pending states, focus and Escape for the drawers, a live region, 44 px hit areas and a visible scrubber focus are specified (kit changes logged); the page's own padding is not touched (a Bandpass spacer instead); the rail keeps clear of the bar; `minimum_chrome_version` 116 and `media-src` are named; the fixture gate lists the folder. Deliberately not taken: an "Update run" affordance (press play again); the follow toggle (no owner yet); `/api/crumbs` (the page's own retry protocol is simpler and verified in the bundle); forging Bandcamp's play statistics.

## Open, needing a call before the work it touches

- The crumb replay is verified in Bandcamp's bundle (`Crumb.ajax`: post, `invalid_crumb` with a fresh crumb on 403, retry) but not yet observed live; one add-and-remove on a release the person names, before the wishlist task.
- The media keys spike: does an offscreen document's Media Session receive OS media commands in this Chrome? Decides AC-14.
