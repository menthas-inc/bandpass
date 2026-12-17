# 039 Bandpass for Mac: impl-spec

Status: draft 2026-12-17, after the gate. The shape and the order of building are in `tech-plan.md`; this file is the contract. "Seen" is a live read with a date in `research/`; everything else says it is not.

## Surfaces and tracks

| Track | Where | Slices |
|---|---|---|
| Shared kit | `ios/BandpassKit` (BPHost, BPPlay, BPData, BPLogic) | 1 to 5 |
| Mac app | new target `BandpassMac`, `ios/Mac/`, bundle id of its own beside the iPhone app's | 2 to 5 |
| iPhone and Android | the owner's stream and no play limit (worktree `agent-a13a7ffd76ba44f41`), then nothing but a rebuild | 1 |
| Server | nothing: the Mac says `phone`, as the iPhone does (`docs/tech/decisions.md`: a third device would split the play record for nothing) | |

`AppModel`, `Holds`, `Picks`, `Playing` and `Bandpass` (which all of them use) move from `ios/App/` to `ios/Shared/`, a folder both targets build. A port each target fills takes what is the iPhone's alone: the audio session (`SystemAudioSession` is iOS only), background time,
the device's name, the scene. On the Mac the session is a small one that watches sleep (`NSWorkspace.willSleepNotification`). The iPhone app behaves the same after the move.

**Per tab or per app.** `AppModel` keeps one `tab`, `paths`, `selection` and `starts` for the whole app. On the Mac those four live in a `TabState` a tab, with the page's scroll, grid or table and search text, and `AppModel` is asked through the tab in front. The library, the
player, the cart and the session stay one for the app. A new tab begins with what `Settings` has kept, and the last change is what it keeps.

## Host page dependencies

**Pages.** `https://bandcamp.com/` parked, as today. New: a release page on an artist's subdomain, opened in a second hidden web view and closed again; the download page, read as text. The checkout is a visible web view of its own with the login's store (`CheckoutSheet`, rules in `BPHost/Checkout.swift`): no script, no message handler, no rule list, and nothing of it is read.

**Selectors and page data.** All by attribute, never by look. Each has an adapter in `BPHost` and a fixture in `BPHostTests/Fixtures`, made from the pages read on 2026-12-16 and 17, with the person's own data replaced.

| What | Hook | Adapter |
|---|---|---|
| What a release sells | `script[data-tralbum]`: `current.minimum_price`, `packages[]` (`id, type_name, title, price, currency, quantity_available, options[]`), `trackinfo[]` | `ReleasePage.offers` |
| The discography | the script attribute whose JSON holds `bundle_id` (`price, tralbum_count, selling_band_id, enabled`) | `ReleasePage.offers` |
| The cart | `script[data-cart]`: `sync_num, items[]`, `disp_subtotal, disp_shipping, disp_tax, currency`. **Never** its `email, us_state, us_zip` | `CartWire.read` |
| A file's formats | `#pagedata` `digital_items[0]` or `download_items[0]` `.downloads[<format>]` `{size_mb, encoding_name, url}` | `DownloadPage.formats` |

**Endpoints.** Those the phones use are unchanged. New to the kit:

| Call | Fields used | When | Seen |
|---|---|---|---|
| `GET https://<sub>.bandcamp.com/album or track/<slug>` (`PageHost`: a fetch from an empty document on that host, so no page's script runs) | the three rows above | Buy opened; the cart read (AC-25): the newest wish's page, else the newest purchase's; with neither, the cart is first known at the first Buy | yes |
| `POST /cart/cb` `req=add` with `item_type` `t, a, p, b` | `id, sync_num, resync, cart_data` | a press | yes, all four |
| `POST /cart/cb` `req=del, id` | `sync_num, resync, cart_data` | a press | yes |
| a gift's fields on `add` | same | a press | **no** (P7): until seen, Gift opens the release on Bandcamp |
| `GET /cart/checkout_start?return_url&from=dialog` | nothing is read | a press, in the checkout's own web view | yes, 2026-12-17, up to the page with the cart's line and its total; never paid |
| `POST /api/fancollection/1/collection_items` | `item_id, item_type, tralbum_type, band_id, purchased, sale_item_type, sale_item_id, token`, `redownload_urls`, `tracklists[].file["mp3-v0"]` | play of owned music; a download; after checkout | yes |
| `GET bandcamp.com/stream_redirect?…` with the login's cookies | `Location` | play of owned music | yes |
| `GET bandcamp.com/download?…` (HTML) | the formats row | a download starts | yes |
| the format's `url` with `/statdownload/`, `Accept: application/json`, cookies | `result, download_url, errortype, retry_url` | a download starts, then AC-33's wait | yes, `ok` at once, by a fetch from a `bandcamp.com` page; the wait not met |
| `download_url` (the file) | the bytes | same | yes |
| `POST /fan_follow_cb` | `ok` | a press | **no** (P6) |

**Rate.** Everything but the files goes through `Pacer`, presses at `.press`. Worst case a press: opening Buy 1; add, change or remove 1; a purchase read 1 each, four at most, with one cart read (on coming back, then 5, 15 and 45 s); a download 3 (the purchase, its page, the status) and then one a wait, about thirteen at most in ten minutes, for the
two in flight; with more than one line under way downloads ask at the background's pace, and three refusals in a row stop them all. Sizes on buttons cost nothing: they are worked out from the tracks' lengths in the collection's own list, and the real ones come with the page, read when the format list is opened or the file's turn comes. Adding a hundred wishes, the most one press takes, is a hundred calls, about two minutes, shown and stoppable. No background task is new: the cart's read at open is one page, skipped while paused.

**Bridge change.** A file's status is on another of Bandcamp's hosts, and the bridge takes paths only. `Request` gets an optional `host`, refused natively and in the script unless it is `https`, ends in `.bandcamp.com`, and the path starts `/statdownload/`.
It is fetched with the login.

**Pacer changes.** The background waits out its two-second gap before it takes the lock, so a press goes ahead of it and waits only for a call already on its way; everything is still one at a time and counted together. `Request` gets `expects: .json | .html` (default json). An HTML answer to an html request is good only if its marker is there (`id="pagedata"`); without it, it is the challenge it is today. A page goes through the same lock and the same
counts by a new `Pacer.page(_:)`, so one thing at a time still holds. Its statuses (429, 5xx) pause as any call's do; a page that is gone (404) is not the challenge.

**When it breaks.** No offers found: the digital row that is already known, and "See on Bandcamp" (AC-23). No cart found: the cart says it could not be read, with Refresh; adding goes on working, Check out opens Bandcamp's. No formats: that download fails in words.
Each is caught first by its fixture test, and in use by the same words the phones use for "Bandcamp changed".

## Interfaces

```swift
// BPHost
struct Offer   { kind: Kind /* track, album, package, discography */; itemId, bandId: Int64; title: String; least: Decimal; currency: String; left: Int?; options: [Option]; releases: Int? }
struct CartLine{ id: Int64; kind: Offer.Kind; itemId: Int64; release: URL?; title, artist: String; artId: Int64; price: Decimal; currency: String; quantity: Int; unavailable: Bool }
struct Cart    { sync: Int; lines: [CartLine]; total, shipping, tax: String?; currency: String }
enum ReleasePage  { static func read(_ url: URL, in host: PageHost, pace: Pace) async -> Got<(offers: [Offer], cart: Cart)> }
enum CartWire     { static func add(_ o: Offer, price: Decimal, sync: Int, call: Call) async -> Got<CartAnswer>
                    static func remove(_ line: Int64, sync: Int, call: Call) async -> Got<CartAnswer> }   // .done(id, sync) or .whole(Cart)
enum DownloadPage { static func formats(_ html: String) -> Got<[FileFormat]>; static func ready(_ json: String) -> Ready }  // .file(URL) .wait(URL) .failed
final class PageHost     // the second web view: one page at a time, images blocked, reads by fetch and DOMParser, closed after 30 s
final class FileFetcher  // WKDownload from a web view with the login's store; progress, cancel; only to the app's own container
// BPPlay
struct TabQueues { var active: TabID?; mutating func play(_ t: TabID, _ q: SavedQueue) ; mutating func leave(with: SavedQueue) ; mutating func close(_ t: TabID) }
// BPLogic
struct CartModel     // lines, changes on their way; pure, driven by answers
struct DownloadLine  { key: String; format: String; bytes: Int64?; state: queued|preparing|fetching|unpacking|done|failed; folder: String?; finishedAt: Int64? }
struct Downloads     // the queue: two in flight, order, stop, retry, resume at start as "waiting for a press"; pure
```

`Player` keeps its one queue and gains a volume. `TabQueues` sits over it: a press in tab B saves the player's queue under A, then starts B's, with the player's own `carry()` and `start(_:paused:)`. A tab's queue is a row of the `queue` table the phones have, by the tab's id; the player
saves to the active tab's row, where the iPhone's is always 0 (`queue(id:)`). While the Mac is a remote (038) nothing is active and every tab keeps what it had.

**Web views.** `PageHost` opens an empty document on the release's host, fetches the page there with the login and reads it with `DOMParser`, so nothing of the page runs and nothing of it calls out. (Page scripts stay allowed in its settings: with them off WebKit drops `<script>` elements even from a parsed document, the data among them.) `FileFetcher`'s is the other new one; a `WKDownload`'s delegate is set inside the completion handler, never after an `await`, or WebKit may cancel the file.

**Files.** The fetcher writes to `Caches/incoming/<uuid>/`. An archive's entries are listed first by the system's `zipinfo`: a link, an absolute path or a `..` fails it unopened. `ditto` unpacks it there into an empty folder, which is walked once more with `lstat`, and regular files with a known music, picture, `txt` or `pdf` ending are moved, one by one, into
`<folder>/<artist>/<album>/`, with names cleaned (no `/ : \0` or control characters, no leading dot, 200 bytes), mode 0644 and the quarantine mark. A name that exists is never replaced. `incoming` is emptied at each start.

## Data and sync

| What | Where | Synced |
|---|---|---|
| Tabs, their order, history and places | `tabs.json` beside the database, through `Files` (whole, then renamed), which BPData opens to the app | no |
| Their queues | the `queue` table, a row a tab | no |
| Downloads | `downloads.json`, same way: `DownloadLine`s only | no |
| The downloads folder, format, volume, sidebar | `Settings`, the folder as a security-scoped bookmark | no |
| Plays, marks, playlists, negatives, wishes | the phones' tables and syncs, unchanged | as the phones |

The cart is held in memory only. Conflicts resolve as they do on the phones. With the server away (BP-7), all of Bandcamp's side works and what is to be synced waits.

**Never sent to our server:** the cart, purchases made here, what was downloaded and where. **Never stored or logged:** any address from `file`, `redownload_urls`, `downloads`, `download_url`, `checkout_start`; the cookies; the cart's email, state and zip. `SchemaTest`'s
rule gets a sister that reads both files after a full run with planted addresses.

## Permissions

Entitlements, all with the sandbox and the hardened runtime on. The window's slice has the first only; the files' come with slice 4:

- `network.client`: Bandcamp and our server.
- `assets.music.read-write`: the Music folder, the default place for files.
- `files.user-selected.read-write` and `files.bookmarks.app-scope`: another folder, when the person picks one.
- `keychain-access-groups` (its own): the server's token. Waits for a provisioning profile, which the Mac asks for before it allows a group; until then `KeychainBox` uses the login keychain there (2026-12-17).

Not asked for: incoming connections, the Downloads folder, Apple events, the microphone and camera. No extension permission changes.

## Failure modes

| What fails | What the person sees |
|---|---|
| The owner's stream is refused | the ordinary one plays (AC-9); that release asks for the ordinary one for ten minutes |
| An add is refused or times out | the line goes back, with the reason; after a timeout the cart is read before the line is judged |
| An answer is out of step | the list becomes `cart_data`; the change counts |
| The purchase is not in the list after four reads | it is out of the cart and becomes Owned the next time the list is read (opening the collection, or the next start) |
| The browser is not logged in, or as another fan | Bandcamp's page says so; the cart here stays as it is |
| The web view's process dies | calls answer "no connection", as today; a file in flight fails and can be tried again |
| A file stops half way | it goes on from WebKit's resume data while the app runs; after a quit it starts again |
| The disk fills, the folder is gone or its grant is stale | the line fails in words, the folder is asked for once, nothing partial is left in it |
| The login lapses | AC-46a's band; the pacer's queue answers "log in" without a call |
| `tabs.json` cannot be read | one tab, Home. The bad file is kept aside as `tabs.bad.json` |

## Edge cases

- An artist on a domain of their own (`damswindle.com` in the person's wishlist): the login is not there, so Buy shows the digital rows and See on Bandcamp. Whether the subdomain still answers is looked at in slice 3.
- A package counts as bought when a purchase newer than the press on Check out has its release; a discography when one has its artist.
- A bundle's price in one currency beside lines in others: lines keep theirs, the totals are Bandcamp's strings, never added up here.
- A price under the minimum is stopped by `CartModel`, since the cart takes it. Yen has no decimals (`minorDigits`' rule, ported).
- An album and one of its tracks both owned: the album's files are the album's, the track's its own.
- A single-track purchase downloads as a bare file; an album as an archive. Told apart by content type, not by name.
- Space plays and pauses unless a text field has the focus. The same press on a focused button presses the button.
- The same list played from two tabs is two queues.
- Closing the last tab opens Home.

## Constitution

| | How |
|---|---|
| DEV-1 | the ladder below |
| DEV-3 | `decisions.md` gets: the second web view, the cookie on one native request, the sandbox's rights, `ditto` |
| QUAL-1, QUAL-3 | a first test a task; pure models for cart, downloads and tab queues so they need no web view |
| SEC-1 | text views only; names cleaned; nothing from a page reaches a shell (`zipinfo` and `ditto` get paths of ours as arguments) |
| BP-3 | the cookie goes to `https://bandcamp.com/stream_redirect` only, redirect not followed, value never in a type that prints |
| BP-4 | adapters and fixtures above |
| BP-5 | no code from the network; Permissions above |
| BP-6 | Data and sync above |
| Background work | no new task; the one repeated ask is AC-33's, only for a press |

## Reuse and skips

| New piece | Rung |
|---|---|
| Pages, filters, orders, radio, search, sync, the remote | already here: BandpassKit |
| The login view, the engine | already here, with an AppKit wrapper (`NSViewRepresentable`) |
| Menus, sheets, tables, drag, full screen, window restore | platform: SwiftUI on macOS 26 |
| Unpacking | platform: `zipinfo`, `ditto` |
| The owner's stream | built in slice 1's worktree: `OwnedPurchase` from the stored purchase second, `Collections.fetchOwn`, held ten minutes in `Resolver` |
| Saving big files, resuming | platform: `WKDownload` |
| Tabs | ours: the system's window tabs are whole windows, and cannot share one player bar and sidebar |
| `TabQueues`, `CartModel`, `Downloads` | new code, pure, tested alone |
| `ReleasePage`, `CartWire`, `DownloadPage`, `PageHost`, `FileFetcher` | new code; `src/host/cart.ts` is the port's source for add |

Left out: a `mac` device on the server. Tables for tabs and downloads (two small files do; trigger: a downloads file over 1 MB). Playing the downloaded files (they are the person's; the app streams). Resume after a quit (trigger: the person loses a big file twice). A watched downloads folder. Several windows.
Notarising and updates (the person's own Mac only; trigger: a second person). A currency table (Bandcamp's totals do it).

## Open, and when each is settled

| | Question | Settled | If no |
|---|---|---|---|
| P4 | Does the browser, logged in as the same fan, have the cart the app filled | **no**, 2026-12-17: the app's cart had one line, the person's Chrome, logged in as the same fan, none; the checkout address answered "Your shopping cart contents changed". Bandcamp's own button also sends a `client_id` | asked: a window of the app on Bandcamp's checkout (built the same day) |
| P6 | Follow a fan | slice 5, one fan, undone | opens their page |
| P7 | A gift in the cart | slice 3, one add and remove, with leave | opens the release |
| P8 | A large file by `WKDownload` from the sandbox, `ditto` writing there, and an album archive's contents | **yes**, 2026-12-17 | the person's browser downloads it |
| P9 | A release page in a web view with page scripts off has its data attributes | **no**, 2026-12-17 | a fetch and `DOMParser` instead (Web views) |
| P10 | Media keys and Now Playing from a Mac target | slice 2 | the menu's keys only |

None of the open calls at the bottom of `docs/tech/decisions.md` is needed here.

## The tech lead's review (2026-12-17), what was not taken

- *The owner's stream has no source in the code (1).* It has: the review read main, and slice 1 is in the worktree.
- *Ask the file's status natively with the cookie, if the page may not (3).* The page may: it was read that way on 2026-12-17.
- *No size before the item's page is read (4).* The person approved a button with a size; the lengths give one near enough without a call.
