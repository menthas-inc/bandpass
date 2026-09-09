# Usability log

Newest first. One block per `/usability-test` run.

## Pending

- 004 playing signal (2026-09-09): the ochre "▶" badge on the toolbar icon and the "▶ " title mark on the feed tab while playing; both gone on pause, stop and switch-off; the title mark surviving a Bandcamp rename and never doubling; whether the badge reads as Bandpass and not as a notification count.
- 004 evening tweaks (2026-09-08): one track per card and Queue all from memory; the queue list (history, current in the middle, skip and jump); the cart button on the bar and per track (the person's first press is the first add from the feed: check Bandcamp's cart afterwards); the follow icon's legibility; the Queue pill with no count.
- 003 switch row (2026-09-08 evening): "Unheard only" and "New releases only" side by side at 274 and at 216 px; the releases count against what the person sees (driver: a 10-card page with two compact "also bought" notices read "New releases only 0", right, since `np` is not a release); the derived release-card fixture against a real capture at the next `/capture-page`.
- 003 Release date order (2026-09-08 evening): a Rebuild in that order on the live feed; how long the missing dates take to land and whether the Re-rank offer reads right; the background row while they do.
- 004 one-column drawers on a long album (the bar's width and the rail's overlap were confirmed by the person).
- 003 background row (2026-09-08): the queue's job row in the rail while a long Rebuild's buyer lists come in; whether the label and the 2 px progress read at a glance and stay quiet when idle.
- 004 S8 (play from the sidebar, 2026-09-08): the person's own pass (the driver's pass is in run 1's follow-up below).

## 2026-09-08 · 004 follow-ups · run 2 (the person, own window) and the driver's sidebar pass

**S7 Follow from the bar: pass** (the person): follow and unfollow both went through; the pill and the drawer's button agreed.
**Media keys (AC-14): pass** (the person): play/pause on the keyboard's media key controlled the Bandpass player.
**003 narrower floor: pass** (the person): the 216 px rail on a window between 1423 and 1539 px.
**S3 rest, S6, popup (the person, later the same evening): pass.** Switch-off from the popup, the popup mini player on another bandcamp page, Bandcamp's own play on an album page pausing Bandpass, and the restore after a Chrome restart all passed. The 774 px bar under the cards: "good as is" with a mouse; the rail's clearance from the bar near 1539 px: fine.
**7d Rebuild with the tab in front: pass** (the person). The person asked for the background queue's size and progress to be visible in the rail while the buyer lists come in; built the same evening as the rail's background row.
**S8 Play from the sidebar: pass** (driver, Claude in Chrome, viewport 2056 px): a tile's play made a run of the four shown tiles, the cover landed on the 36 px button at 5 px from the tile's left and bottom edges, Next moved the cover to the next tile, Preview played the tile and opened the album drawer (three tracks, focus inside) with no iframe, "show more" revealed all forty. Bandcamp's audio stayed paused without a source throughout.
**Handover: pass** (driver): dispatching `bandpass:handover` on the document took 21 Bandpass nodes to zero.
**Background row (driver):** hidden while every list on the page was cached (289 cards, 450 lists known); after loading past the walked range it read "Fetching buyer lists · 0 of 13" in its own row above Mark all as seen, count in the mono face, the 2 px track under it, and grew to 14 as a new card landed. The count did not move in the driver's tab because that tab reports itself hidden and the queue runs from a visible tab only; the person's own pass on the next Rebuild is what closes it.
**Not run by the driver:** the window resize tool reported success but the window kept its width, so the 216 px rail was the person's to confirm (done). A timing run of a Rebuild stalled at "Waiting for Bandcamp" because the driven tab reports itself hidden and the walk waits for a visible tab, as specified; cancelled cleanly ("Scan cancelled").

## 2026-09-08 · 004 the player · run 1 (driver: Claude in Chrome, viewport 2056 × 1113 px, BES installed)

**S1 Press play on a card: pass** (after three fixes found on the way, below). A click on Bandcamp's art control on a track story started Bandpass: the bar mounted at the bottom with art, "Endworld", transport, heart, open link and the mark; times ran 0:04 → 0:08; Bandcamp's own audio stayed paused with no source; the card's art row read "playing · 30 supporters"; the spacer sat at the end of `#pgBd`; the rail's height clears the bar; the live region read "Now playing Endworld by …". The release call took 516 ms once a press was allowed to preempt the background queue.
**S2 Let it run, then queue: pass.** Queue on a lower card read "Queued", the pill read "Queue · 1"; Next played the queued track and emptied the queue; Next again continued the run with the item after the pressed card; the queued card carried the playing chip after its story key was fixed. An album card pressed directly played from its featured track with "Album · 4"; the drawer listed the four tracks with the current one marked; a run reaching an eleven-track album played it through; the end read "End of the feed" with Next disabled and playback stopping after the last track.
**S3 Leave and come back: pass for navigation; the rest pending the person.** Leaving the feed at 3:55 and returning found the bar playing at 4:03. Bandcamp's own player starting on an artist page (Bandpass should pause) could not be driven: the album page with two audio elements was too busy for the driver's script injection; the watcher was changed to cover both elements. Popup control and the restart restore need the person.
**S4 Wishlist from the bar: pass.** First attempt answered 400 (no crumb); the page's crumbs were found in `meta#js-crumbs-data` and read from the isolated world; then add → 200 with the heart filled and the card's block `wishlisted`, remove → 200 and back.
**S5 Drawers and keyboard: pass.** Opening the Album drawer moved focus inside; rows are buttons; picking a track played it; Escape closed the drawer and returned focus to the pill; ArrowRight on the scrubber seeked five seconds.
**S6 Off means gone: pending the person** (the popup switch).
**Media keys:** pending the person (one press while playing).

Findings fixed during the run: the Queue control's shadow root was attached to an `li`, which Chrome refuses (moved to a span inside it); the mobile API's stream is Bandcamp's own signed `stream_redirect` on bandcamp.com, not a CDN url, so the url gate refused every track (allowed, `media-src` widened to that first hop); a play press waited behind the background queue's two-second slot and lost the lease race, up to twenty seconds (a press now preempts the queue and pauses the executor while it fetches); the bar showed the release call's label account as the artist (the card's artist wins); a queued track carried the previous story's key (its own now); the played set was lost on a worker restart (persisted); album pages have two Bandcamp audio elements (all watched, none in another extension's container).

Observed rate: one release call per item reached, at two seconds or faster on a press; no 429.

Open: the artist-page pause, the popup's control, the restart restore, media keys, switch-off, all with the person; a 13-inch viewport for the drawer; the driver's script injection stalls on album pages.

## 2026-09-08 · 003 rail and marks · run 1 (driver: Claude in Chrome, viewport 2056 × 1113 px, BES installed)

**S1 Find the rail and hide one buyer: pass.** Rail at x 8, y 146 (the container's top), 216 px wide, bounded to the viewport. Unticking the top fan hid six of ten cards in place, no move, footer stayed a count (no dirty state), receipt read "Filtered · 1 fan hidden · 4 of 10 stories". Marks on all ten cards; after the collection summary answered they read "30 supporters · 2 you follow" and the like.
**S2 Rebuild seven days by fans you follow: pass.** Scanning · 0 to 6 of 7 days took about 75 s (one `fan_dash_feed_updates` call every two seconds, 314 stories in range); Loading cards · 10 to 314 took about 50 s with the page scrolling itself to the bottom as Bandcamp's own loader appended twenty at a time; then the list reordered (most-followed buyers first), the page scrolled to the receipt, which read "Reordered by fans you follow · last 7 days · 308 of 310 stories" with "Re-rank (18 of 310 lists known)". The two hidden were older than the range. Watch: the tab was unresponsive to the driver's script for some seconds around the apply of 310 cards (see fixes).
**S3 Bandcamp order, and Bandcamp's own scroll afterwards: pass.** Bandcamp order restored the exact original sequence in 1.5 s, receipt gone; scrolling to the bottom made Bandcamp's own loader append twenty more (330 → 350); play on a moved-and-restored card worked through Bandcamp's player.
**S4 New only, Mark all as seen, undo: pass.** A real click on Bandcamp's play button; after 14 s of playback the story was seen and New only hid it ("Filtered · new only"). Mark all as seen marked 325 stories, the live region announced it, Undo restored them and the row reverted.
**S5 Off means gone, still: pass** (run 2, the person on the popup, the driver reading the tab without a reload: zero `data-bandpass` nodes, no hidden attribute left, all ten stories visible in the order they had, the three faces unregistered, Bandcamp's play control intact, no request after the switch). Run 1 was partial: The person flipped the switch off and on from the popup; by the time the driver read the tab the document had been reloaded, so the off transition itself was not observed live (it is covered by the entry test's switch-off case and by 001 run 2's live toggle path, which the rail, receipt and marks share). Observed after on: rail back at once with the persisted selection (Fans you follow, 7d) and the footer offering Rebuild, ten marks, nothing hidden, Bandcamp's order.
**S6 Keyboard only: pass.** The first Tab from the page landed on New only inside the rail, two more reached the Order radios, Space toggled, the status region announced.
**Rate:** about 100 Bandpass requests at two seconds apart during the run, no 429 (`FEED_REFERENCE.md` updated). The queue was paused for the whole Rebuild; Bandcamp's own poll and stream calls interleaved without incident.

Findings fixed during the run: "0 you follow" printed before the collection summary had answered (the badge now waits); the two chips wrapped inside the art row (`white-space: nowrap`); Bandcamp's other story types (band posts, packages: 23 of 350) were outside the count so "0 of 327" showed with 23 cards visible (now counted); the range hid two cards in Bandcamp's order with no receipt (the range now applies only after a Rebuild); a "Paused" flash on the ordinary two-second gap; a full ranking pass and a full marks scan on every buyer list landing (now one per 1.5 s burst).

Open: the load phase's self-scrolling as a person experiences it; a 13-inch viewport for the rail's height; the apply of several hundred cards and whether the page stays responsive with the debounce in place.

## 2026-09-08 · 001 scaffold · run 1 (driver: Claude in Chrome, viewport 2056 px)

**S1 Notice that Bandpass is there: pass.** One host on `body`, shadow root, "bandpass · 10 stories" at x 8, y 146, exactly the container's top; no overlap with the 975 px block; the three faces loaded from the bundle; no Bandpass style in the light DOM. Scrolling to the end twice loaded older stories and the badge read "50 stories" while staying fixed at y 146. Follow, buy now and wishlist controls present on the first story. One console exception on the page belongs to another extension, not ours.
**S2 Turn it off, and back on: pass** (run 2, the person drove the popup while the driver watched a second feed tab). Off: the host, the shadow root and the three registered faces were all gone from the other tab without a reload, nothing of ours left in the light DOM. A reload kept it gone. On: the badge re-mounted live in the other tab, fonts re-registered. The browser tool cannot open the popup page itself, so the popup's own status copy and switch feel were not observed by the driver.
**S3 Off the feed: pass.** On an artist album page: no Bandpass node, no fonts registered.
**S4 Coexistence: not applicable in this run.** Bandcamp Enhancement Suite was not present on the page in this profile at the time (no drawer, no floating button).
**Narrow viewport (1250, 1300, 1424 px): not run.** The driver cannot resize this window; covered by unit tests on the media query only.

Open: the narrow-viewport pass (needs a resizable window or device emulation); the popup's copy and switch as seen by a person.

## 2026-09-08 · 002 feed data · run 1 (driver: Claude in Chrome, viewport 2056 px)

**S1 Notice the track count: pass.** Within eight seconds of load the one album story on the feed carried "11 tracks" in the art's top-left corner, inside `.tralbum-art-container`, `pointer-events: none`, `aria-hidden`, the play control untouched. Nine track stories carried nothing, as designed. Console errors on the page belong to an ad-blocking extension.
**S2 Scroll and let it fill: blocked by the driver's environment, not failed.** Scrolling loaded 20 older stories (badge 10 → 30, four album stories on the page) but only the first chip appeared, because the driven tab reports `document.visibilityState === "hidden"` (the tool's window sits behind the app) and the scheduler runs only from a visible tab, as specified. The first chip landed in the moment the tab was fronted for the load. **Run 2 (the person, tab in front): pass.** Chips appeared on album stories one at a time as older stories loaded.
**Finding from the person (2026-09-08):** the chip wrapped onto two lines because its host had no size; fixed (host spans the art) and verified live at 75 × 21 px. The person also flagged a buyer's comment shown twice on an album story; that is Bandcamp's own template (`why-text` under the headline and `collected-by` writing beside the avatar), not Bandpass, and is noted for 003 as a possible tidy-up.
**S3 The background line (run 2, the person): pass.** The line read the queue state, flipping "Background fetching" off made it read off, and the chips already on the page stayed.
**S4 Off means gone, still:** pending (the toggle path was proven in 001 run 2; the chips share the same unmount).

