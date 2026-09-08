# Usability log

Newest first. One block per `/usability-test` run.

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

