# Usability log

Newest first. One block per `/usability-test` run.

## 2026-09-08 · 001 scaffold · run 1 (driver: Claude in Chrome, viewport 2056 px)

**S1 Notice that Bandpass is there: pass.** One host on `body`, shadow root, "bandpass · 10 stories" at x 8, y 146, exactly the container's top; no overlap with the 975 px block; the three faces loaded from the bundle; no Bandpass style in the light DOM. Scrolling to the end twice loaded older stories and the badge read "50 stories" while staying fixed at y 146. Follow, buy now and wishlist controls present on the first story. One console exception on the page belongs to another extension, not ours.
**S2 Turn it off, and back on: not run.** The popup is browser chrome and needs the extension id to open as a page; pending.
**S3 Off the feed: pass.** On an artist album page: no Bandpass node, no fonts registered.
**S4 Coexistence: not applicable in this run.** Bandcamp Enhancement Suite was not present on the page in this profile at the time (no drawer, no floating button).
**Narrow viewport (1250, 1300, 1424 px): not run.** The driver cannot resize this window; covered by unit tests on the media query only.

Open: S2 and the narrow pass.

