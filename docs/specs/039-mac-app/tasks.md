# 039 · tasks

Each starts with the test named, seen red first (QUAL-3). A slice ends with the person using it before the next begins. Anything on the person's Bandcamp account, any install and any deploy is asked for when it comes. One heavy build at a time.

## 1 · The phones first

- [x] **1.1** No play limit of ours, on the three clients (AC-10).
- [x] **1.2** The owner's stream, its redirect asked with the login, the ordinary one when it is refused (AC-9). First test: a server that answers 404 without the cookie and 302 with it; then a refused redirect plays the 128. 2026-12-17; a refusal that comes as a page is not taken for a bot check. Never played from a real phone yet (1.4).
- [x] **1.3** (2026-12-17) When 038 is committed: apply both on main, take the count out of 038's AC-11 and `Moved`, `docs/tech/decisions.md` (two entries). First test: 038's moved track carries no count.
- [ ] **1.4** Both apps installed at the person's word, one owned and one other track played on each. *2026-12-17: both installed. On the Pixel the owned list read itself whole again (1,714), an owned album played as MP3 V0 (25.2 MB for the ten minutes ahead, a wishlist track 15.8 under the same cap) and a track not owned at 128 (7.05 MB for 6:45). A "Package" (a record bought with its download) played at 128 (8.02 MB for 7:39): fixed the same day, b1c6a95a. That build is on both since 10:41 AM EST, and on the Pixel the same package is V0 (14.6 MB for the same 7:39). Open: the Mac played.*

## 2 · A window that plays

- [x] **2.1** *Kit* `AppModel`, `Holds`, `Picks`, `Playing`, `Bandpass` to `ios/Shared/`, the iPhone's own behind a port. No new test: the iPhone's suite and its before and after pictures are equal. 2026-12-17: the port is two small files a target has of its own, `Native.swift` (what only it can do) and `Nav.swift` (where the person is); `ListHold.swift` has what the list pages read and hold. Home, feed, collection and an album compared on the 17 Pro simulator.
- [x] **2.1b** *Kit* `TabState` (AC-3, 14). First test: an order and a filter set in one tab leave the other's, and the iPhone's one set, as they were.
- [x] **2.2** *Mac* The target, sandbox, entitlements, login window, parked page in an AppKit view, log out (AC-46a, 48, 52a). First test: `swift test` on `Engine`'s AppKit host; then the built app's entitlements read back equal what Permissions allows so far and no more. 2026-12-17: built; two entitlements read back from an ad-hoc signed Release. Open: the login page and the real window, seen live with the person. Later that day: logged in by the person in the real window.
- [x] **2.3** *Kit* `TabQueues` (AC-3 to AC-7). First test: playing in B leaves A's queue and place; next walks B; closing B while it plays keeps it going; at the end nothing follows; after a restart every tab is paused and the iPhone's row 0 still restores.
- [x] **2.4** *Mac* Sidebar, tabs, back and forward, ⌘-click, saved and restored (AC-1, 2, 8). First test: `tabs.json` round trip, an unreadable file gives Home and is kept aside, a restored tab behind reads nothing. 2026-12-17: built, and driven with clicks off the screen (`-drive`): ⌘-click, tabs, back, a place kept over back and over a change of tab, an unreadable file kept aside. Open: a middle click and dragging a tab by hand.
- [ ] **2.5** *Mac* Player bar, large player, queue panel, volume, media keys, sleep (AC-11 to 13; P10). First test: sleep pauses and waking plays nothing; the volume survives a track change. 2026-12-17: built but for the media keys (P10) and Follow, which no shared code can do yet (5.x). The large player is the side panel. Open: heard on a real login. Later that day, with the real login and the volume at zero: an owned album and a wish play, next and the number keys work, the place moves. Open: heard aloud, media keys (P10), sleep, a drag along the scrubber with a real mouse (the test driver cannot drag anything, Apple's own slider included).
- [x] **2.6** *Mac* Feed, album, artist: shelves, grid, table, filters, the menu of a cover (AC-14, 15, 17a, 40, 41). First test: each chip's count is what it alone keeps; a half-read list says so. 2026-12-17: built. Left for later slices: Buy, Download, Follow, More like this (no Like this page yet), Mark as not heard (the phones have none), an album's buyers (5). The four named pieces came with slices 3 to 5.
- [ ] **2.7** *Mac* Menus, keys, focus, names for VoiceOver, window behaviour (AC-8a, 8b, 44, 45). First test: Space in a text field types a space; each text colour on each of its grounds reads at 4.5 to 1. 2026-12-17: the menus, the player's keys (decided when pressed, `PlayerKey`: SwiftUI refreshes a menu only when it is opened), the sheet of shortcuts, contrast (`ContrastTests`). Open, needs the app in front: the order of the focus and its ring, VoiceOver, the Dock bringing the window back.
- [ ] **2.8** Off and failing: no server, no connection, a pause, a changed answer, log out (AC-46 to 53). Log out takes tabs and queues here, the cart in 3.5 and unfinished downloads in 4.2. First test: a full run with planted addresses and titles leaves none in a file or a log line; each failure in its words, and the other shelves still drawn. 2026-12-17: log out takes the tabs, the queues and what was read (`ForgetTests`); no connection and the login page driven with the made-up session. Open: a lapsed login and a pause seen, the planted addresses.
- [ ] **2.9** Usability S1, S2 and S7; the person uses it.

## 3 · Wishlist and buying

*2026-12-17, the person: "finish it end 2 end, no need to ask". The wait for their use between slices is lifted; the usability passes stay open until they run.*

- [x] **3.0** *Mac* P4, with leave: one add from the app's login, a look at the cart in the person's browser, one remove. If the cart is not there, stop and ask before 3.6. 2026-12-17: one wish added from the app, read back in a new run, removed; the cart left empty. The look in the person's Chrome, same day: not there (P4 is no), so 3.6 was done again.
- [x] **3.1** *Kit* P9 with leave, then `Pacer.page`, `expects`, `PageHost` (AC-51). First test: an html answer without the marker is a challenge; a page and a fetch never overlap. P9 says no: WebKit drops script elements when a page's scripts are off, so the page is fetched from an empty Bandcamp document and parsed.
- [x] **3.2** *Kit* `ReleasePage.offers` and `CartWire.read` from fixtures (AC-23, 25). First test: the fixture's email, state and zip are in no value read.
- [x] **3.3** *Kit* `CartWire.add`, `remove`, `CartModel` (AC-24, 25, 26). First test: an answer out of step replaces the list and keeps the change; a new price leaves one line; an amount under the minimum is never sent.
- [x] **3.4** *Mac* The audition page: grid, big artwork, tracks, Buy, Follow, More like this (AC-19 to 22). First test: a held arrow key plays one record, the one it stops on.
- [x] **3.5** *Mac* Buy, the cart panel, picking many (AC-16, 23 to 26). First test: Stop leaves what was added and adds no more; after a log out the cart is empty. Add to cart takes a hundred at a time.
- [x] **3.6** *Mac* Check out opens Bandcamp's page over the window (AC-27). First test: `CheckoutTests`, what may open and when it is over. 2026-12-17, with the real login: the page had the cart's one line and its price; a window opened from it came on top, Escape closed that first and then the checkout; the line was taken out again. Not seen: PayPal, a card's own check, a payment, and AC-28 after one (S4, the person).
- [x] **3.7** *Kit, Mac* Coming back (AC-28). First test: back unpaid changes nothing; a purchase older than the press counts for nothing; a line gone from Bandcamp's cart goes here, and is Owned only once listed. Never met a real purchase.
- [ ] **3.8** Usability S3 and S4. One real purchase, by the person. One gift line added and removed, with leave (P7).

## 4 · Collection, playlists, downloads

- [x] **4.1** *Kit* P8 with leave: one track, then one small album. `Request.host`, `DownloadPage` from fixtures (AC-30, 33). First test: a host that is not Bandcamp's, or another path on it, is refused before any call; `download_items` and `digital_items` both read; a page in a file's place is refused. P8 says yes: two tracks and one album (639 MB, 24-bit) brought down and unpacked with the real login.
- [x] **4.2** *Kit* `Downloads` (AC-31 to 36). First test: the third waits; stop all; a restart brings lines back waiting for a press; the saved file holds no address; a log out takes the unfinished ones and leaves the finished.
- [x] **4.3** *Kit* `FileFetcher`, unpacking, the folder (AC-34, 34a, 35). First test: an archive with `../x` or a link fails and leaves nothing anywhere; one with an app, a hidden file and a song keeps the song and says two were left out; a file that exists is not replaced; too little room starts nothing.
- [x] **4.4** *Mac* Download on what is owned, the panel, what was bought offered after a checkout, Settings (AC-29 to 37). First test: the mark goes when the file is moved away.
- [x] **4.5** *Mac* Collection and playlists, dragging and its menu twin, export and import (AC-17, 38, 39, 46b). First test: Move down does what a drag does. Open: dragging by hand.
- [ ] **4.6** Usability S5; the person downloads what they last bought.

## 5 · The rest

- [ ] **5.1** *Mac* Home (AC-18). First test: a restart asks one page a shelf, and no more than the spec's count. 2026-12-17: built, seen with the real library. Open: the test named.
- [x] **5.2** *Mac* Radio by kind, For you, More like this in a tab (AC-40 to 42). First test: More like this opened behind leaves the playing queue alone. Seen with made-up data only: the person's Mac has no server token yet.
- [x] **5.3** *Mac* Fans: their pages, filters, follow, P6 with leave (AC-43). First test: a failed follow puts the button back and says why. Seen with the real login. Open: P6, following a fan.
- [x] **5.4** *Mac* Search, history, the remote strip (AC-13, 42a). First test: as a remote no tab is the playing one; Switch here gives it to the tab in front. Search seen with the real login. The strip never met a second device.
- [ ] **5.5** Usability S6, then S1 to S7 again.
- [x] **5.6** `design/decisions.md`, `docs/tech/decisions.md`, CLAUDE.md's status, the README. 2026-12-17.

## Found by real use, 2026-12-17

- [x] The window could not be made narrower than it was opened: the player bar is laid out from the window's width and held it there.
- [x] Seven seconds to a first sound while the feed fills in: a press waited out the background's two-second gap. About two now, on the iPhone's next build too.
- [x] A download could drop before its first byte: the delegate was set after an `await`.
- [x] 30% of a core with another app in front, for the moving map. It stands still then: about 5%.
