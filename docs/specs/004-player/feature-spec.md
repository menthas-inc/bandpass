# 004 The player, feature spec

Status: clarified 2026-09-08, in review. Product-level; the how is in `impl-spec.md`.

## Why

Bandcamp's own player stops at every page load, plays one card at a time, and knows nothing about the order the rail just built. The person wants to press play on a story and have the feed keep going, in the order they chose, while they browse, with the bar at the bottom where the design put it. This spec ships the kit's `PlayerBar`, `Scrubber`, `QueueDrawer` and `AlbumDrawer` on the feed, playback that survives Bandcamp's full-page navigations, and the two toggles deferred from 002 and 003: wishlist, and the album drawer's own actions.

## What

1. **Bandpass takes over play on the feed.** With Bandpass on, pressing play on a story card (Bandcamp's own control on the art) plays through Bandpass: a track story plays that track; an album story plays the whole release from its featured track. Bandcamp's own player is paused and left alone otherwise. With Bandpass off, Bandcamp's buttons are Bandcamp's again.
2. **Play, then continue down the feed.** When a track ends the player continues to the next visible card in the feed's current order, reordered or filtered as the rail left it; hidden cards are skipped; the end of the loaded list is the end of the run. An explicit **Queue** action on each card adds the item ahead of that continuation; the Queue drawer shows what is next and lets the person reorder-by-remove, clear, shuffle.
3. **The bar** (`PlayerBar`, fixed at the bottom of the feed page, 104 px, with the `Scrubber` as its own row): art, title, artist, album; previous, play/pause, next; seek; time; the wishlist heart; the Queue and Album pills that open the drawers upward; a link out to the release on Bandcamp. The bar mounts on the feed page only; playback continues while the person is elsewhere on bandcamp.com and the popup shows what is playing with play/pause.
4. **Playback survives navigation.** Audio lives outside the page, so leaving the feed and coming back finds the same track at the same position, playing or paused as it was. Queue, current track, position and playing state persist across a browser restart as a paused player.
5. **The album drawer** (`AlbumDrawer`): the release behind the current track with its full track list; play any track; queue all; wishlist the release; open on Bandcamp.
6. **Wishlist.** The heart on the bar and the drawer's action add and remove the current item from the person's Bandcamp wishlist through the page's own call, reflecting the collection state the page already shows; the collection cache from 002 is invalidated so the rail's "Not in my collection" follows.
7. **Media keys.** Play/pause, next and previous from the keyboard media keys and the OS media widgets, with the track's title, artist and art shown there.
8. **Seen.** Ten cumulative seconds in the Bandpass player marks the story seen, the same rule and store as 003; New only and auto-advance therefore agree.
9. **Streams.** Each play fetches the track's stream fresh from Bandcamp's release call, as the person's session, and keeps it only for the duration of that play; nothing about a stream is stored or shown.

Not in this spec: the bar on pages other than the feed (the popup covers control elsewhere), a volume control (the system's), lyrics, downloads, custom artist domains, the server.

## Acceptance criteria

Taking over play:

- **AC-1** With Bandpass on, a click on a story card's play control on the feed starts Bandpass playback of that story's item and does not start Bandcamp's player; if Bandcamp's player was playing, it is paused. With Bandpass off, the same click behaves exactly as Bandcamp built it.
- **AC-2** A track story plays its track; an album story plays the release from its featured track, the rest of the release following in order.

Continuation and the queue:

- **AC-3** When the current item ends, playback moves to the first item in the Queue drawer if any, else to the next visible story card after the current one in the list's present order; hidden cards are skipped; with nothing left the player stops at the end of the track and says so.
- **AC-4** Each card carries a Bandpass **Queue** control; it appends the card's item to the queue without interrupting playback; the bar's Queue pill shows the count. The drawer lists the queue with title, artist, art and duration; play from a row, remove a row, clear, shuffle.
- **AC-5** Previous restarts the current track after three seconds, else goes to the previous item in the run; next skips to what AC-3 says is next.

The bar:

- **AC-6** On the feed page, from any viewport width, the bar is fixed at the bottom, 104 px tall, and the page's last story is reachable above it. It shows the current track's art, title, artist and album, the transport, the scrubber with position and time, the heart, the Queue and Album pills, and an open-on-Bandcamp link. With nothing ever played the bar is not mounted.
- **AC-7** Seeking through the scrubber (pointer or arrow keys) moves the playhead; position updates at least four times a second while playing; every control is a real button with a name.
- **AC-8** Leaving the feed page and returning within a session finds the bar showing the same track, position and playing state; the popup shows the current track's title and artist with a play/pause control whenever something is loaded, on any page.
- **AC-9** After a browser restart the queue and current track are restored paused at the saved position; pressing play resumes with a freshly fetched stream.

Drawers:

- **AC-10** The Album drawer shows the current track's release (title, artist, label, year, art) and every track with its number and duration, the current one marked; play a track, queue all, wishlist the release, open on Bandcamp.
- **AC-11** Only one drawer is open at a time; opening one never moves the story list.

Wishlist and media keys:

- **AC-12** The heart reflects whether the current item is in the person's wishlist from the collection summary; pressing it adds or removes through Bandcamp's own call and the change shows in the page's own wishlist control on the card, without a reload; the collection cache is invalidated.
- **AC-13** Media keys and the OS media widget control play/pause, next and previous and show title, artist and art.

Seen and streams:

- **AC-14** Ten cumulative seconds of Bandpass playback marks the story seen in 003's store; New only hides it live.
- **AC-15** A stream URL is fetched at play time, used for that play only, and never written to storage, never sent in a message that leaves the extension, never logged; the popup and the bar never show one.

Gates:

- **AC-16** Switch-off pauses and unloads Bandpass playback, unmounts the bar and the Queue controls, and returns Bandcamp's play buttons to Bandcamp; the queue is kept for when Bandpass is switched on again.
- **AC-17** Every new Bandcamp call and selector lives in `src/host/` with a fixture test; new permissions are limited to what an offscreen audio document and media keys need, each justified in `impl-spec.md`; the manifest lock is updated deliberately.

## The switch-off story

Off: audio stops and unloads, the bar and every Bandpass control on the cards go, Bandcamp's own player and buttons work as before. The queue, current track and position stay in storage. On: the bar returns paused where it was.

## Out of scope

The bar outside the feed page, volume, lyrics, downloads, custom artist domains, the server (005), playing anything that is not in the feed (search, collection).

## Decided at clarification (2026-09-08)

- Bandpass takes over Bandcamp's play buttons on the feed (one player, continuity).
- Play, then continue down the visible feed in its present order; an explicit Queue action jumps the line.
- The bar mounts on the feed page only; the popup controls playback elsewhere.
- In 004: the wishlist toggle in the bar, media keys and OS controls, and the album drawer's wishlist and open-on-Bandcamp actions.

## Open, needing a call before the work it touches

- The wishlist call needs Bandcamp's CSRF crumb; confirming the exact parameters means one live add-and-remove on a release the person names. Asked at implementation time.
