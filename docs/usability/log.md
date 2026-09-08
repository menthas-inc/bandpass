# Usability log

Newest first. One block per `/usability-test` run.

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

