# 006 The server, feature spec

Status: reviewed 2026-11-17 (project lead, UX, host page, security), the person's answers from two rounds folded in. Gate passed 2026-11-17 with BP-3 amended as worded at the end (the person accepted it). Product-level; the how is in `impl-spec.md`. Takes the slot reserved for "account and sync" since 2026-09-09. Builds on 011 (the heard record), 015 to 017 (Local and Your scenes, read from the laptop), 018 (the Android app and its playlists) and `ml/` (the crawl service and the nightly pipeline).

The host is Railway, the person's choice. That and the stack are the impl-spec's to record; it closes open item 2 in `docs/tech/decisions.md`.

## Why

Three things live on one Mac today and nowhere else.

- **The crawl.** 5.5 GB of answers in `~/bandpass-research-data/crawl.db`, weeks of rate-limited work, backed up only by the Mac's own backups.
- **What the person did.** What they heard is in one Chrome profile; their playlists are on the phone. The phone shows heard music as unheard, and the laptop has no playlists.
- **The recommender.** The full-crawl list (015) and the scene scores (016) are built by a 4 a.m. job on the Mac and served from `127.0.0.1`. Nothing off the Mac can read its answer.

A server gives each of them one home: an archive of the crawl, a copy of the person's Bandpass state that every device merges with, and the nightly lists built beside the data and read from anywhere.

## Who

The person now. A few others later, by a list the person keeps on the server. Nobody signs up and nobody signs in. Development build of the extension and the sideloaded phone app only; the store build never contacts the server.

## Five slices, each shipping alone

| Slice | What | Criteria |
| --- | --- | --- |
| **A** | The crawl mirrored to the server. Nothing removed from the Mac. | AC-1 to AC-7 |
| **B** | A token per fan, and the heard record on every device. | AC-8 to AC-19 |
| **C** | The nightly lists built on the server and read from it. | AC-20 to AC-26 |
| **D** | Playlists, Not for me and the listen log. | AC-27 to AC-31 |
| **E** | The Mac lets go of what the server holds. | AC-32 to AC-35 |

A comes first because it protects the one thing that cannot be made again. E comes last because the Mac's own planner and graph build still read those bodies until C has moved them.

## A. The crawl, kept in one place

- **AC-1** Crawling does not move: the Mac's service paces it and Chrome makes the calls. The server never requests anything from Bandcamp.
- **AC-2** The Mac's service sends every stored answer to the server in the order it was fetched, as stored (already trimmed), each under its own response id. The server keeps each id once however often it is sent, and several answers for one key stay several.
- **AC-3** Before an answer leaves the Mac it passes a field list per endpoint that removes every stream URL and everything about the viewer, and drops any item marked private or hidden. A body that still holds a stream address fails its batch, and a test says so. Those items and fields are never on the server.
- **AC-4** The server acknowledges each batch with a count and a checksum of what it stored. The Mac compares that with a checksum it computed itself over what it sent.
- **AC-5** The upload has its own credential, separate from every fan's token. It can add answers and read checksums and job reports. It cannot remove or change an answer and cannot reach a fan's state.
- **AC-6** The first upload of what exists today is resumable and ends with a printed report: answers on the Mac, answers on the server, checksums agreeing. With the server unreachable the Mac keeps crawling and nothing is lost; the upload resumes where it stopped. The crawl dashboard shows the last id acknowledged and how many wait.
- **AC-7** The archive is the operator's. No route gives one fan another fan's purchases, and nothing in it is public. The volume is backed up daily by Railway's own backups, and the archive has one private copy in the bucket (amended 2026-11-24 by spec 022, the person's call; until then "nowhere else").

## B. A token, and heard everywhere

### Who the server answers

- **AC-8** The server holds a list of fans: a Bandcamp username and its fan id, entered by the operator from their own machine. There is no public sign-up, no sign-in screen and no admin page on the internet.
- **AC-9** The operator makes one token per listed fan and reads it once. A device connects when the person pastes it into the Sync section of Bandpass's options page (the phone's admin screen) once. The server keeps only a hash of it; the device keeps it in the extension's local storage (the phone's encrypted store), never shows it again and never logs it.
- **AC-10** Every call carries the token, and the server takes the fan from the token, never from anything else in the request (SEC-2). A missing, unknown or replaced token is refused, and the device goes quiet until the next browser start or app open. Wrong tokens from one address are slowed, then refused for a while.
- **AC-11** A token whose fan is not the fan logged in on bandcamp.com syncs nothing: the stores are kept per fan, and the status line says "This token belongs to another Bandcamp account."
- **AC-12** The operator can replace a fan's token. Every device of that fan stops syncing, keeps its local data and says "Not connected. That token no longer works." until the new one is pasted.
- **AC-13** A device with no token sends the server nothing at all, whoever is logged in on Bandcamp.
- **AC-14** Nothing that authenticates to Bandcamp is ever sent: no cookie, crumb, signed stream URL or page HTML. Every request body a client sends is built from a named list of fields, and a test fails when a field outside it appears. The server checks every write: its size, its ids, its times, and that it is whole or refused whole.

### The heard record

- **AC-15** The heard record syncs: item keys and the time each was first heard, nothing else. A play or a press of the heard chip on any device marks the item heard on all of them. Nothing un-hears, so two devices that were apart always end with the union.
- **AC-16** Local first, as today: a mark is written on the device and shows at once, with the server reachable or not. A mark not yet sent is pending, never an error, and nothing the person presses waits for the server (BP-7).
- **AC-17** With both devices online, a mark made on one shows on the other the next time it is in use: within a minute of a bandcamp.com page load in the extension, or of the app coming to the front on the phone. Nothing is pushed.
- **AC-18** A mark arriving from another device lights the chip on a card already on screen, in place. It never re-sorts and never removes a card: one that Unheard only would now hide stays until the next filter change or Build, as the playing card does (BP-1).
- **AC-19** The Sync section, in the development build only, holds the token field ("Paste your token"), one status line and **Disconnect this device**, which forgets the token and keeps everything local. The status line reads one of:
  - "Not connected"
  - "That token was not accepted. Check it and paste it again."
  - "First sync running"
  - "Synced just now" / "Synced 2 min ago"
  - "3 changes waiting. Cannot reach the server."
  - the lines of AC-11 and AC-12.
  No toast and no badge on any Bandcamp page.

## C. The lists, built nightly on the server

- **AC-20** Every night the server builds a dataset release from its archive and, from that, one recommendation list and one set of scene scores per listed fan whose collection is in the archive. Training runs weekly. The served ranker still has to beat the blend on held-out fans (015's gate); otherwise the blend is served, and the list says which.
- **AC-21** A listed fan's collection is read from the crawl's copy of their public page, by the fan id on the list, never from an upload. The crawl asks for the newest page of each listed fan's collection and wishlist once a day while the Mac's crawler runs, and reads deeper only when that page holds items it has not seen. It is best effort: when the crawler is paused or off, the list is built from what the archive holds and says how old that is.
- **AC-22** A listed fan with nothing in the archive has no list, and their devices say "No list yet." (A private collection, an empty one and one not yet crawled look the same from outside.)
- **AC-23** The extension's Local list (015) and Your scenes (016, 017) read the server's answer for a connected fan, in place of the laptop's address. The answers have today's shape and are checked at the boundary as today; an answer that fails the check is dropped with a logged line holding ids and counts only.
- **AC-24** Each answer carries when it was built. A device keeps the last one it fetched, across restarts, and shows it with the server unreachable. A fresh one reads "Built on the server, 19 Nov" (2026-11-19, after the first live night). One older than three days reads "Last built 12 Nov"; shown because the server did not answer, "Last built 12 Nov, the server did not answer."
- **AC-25** A night that fails leaves yesterday's answers in place. The operator can read each job's last start, outcome and duration with the upload credential.
- **AC-26** Before this slice is called done, one full night has run on the server and its measured peak memory, run time and the month's projected bill are written into the impl-spec. A spending limit is set on the Railway project.

## D. Playlists, Not for me, the listen log

- **AC-27** Playlists sync (018): the name, the order, and for each track the fields the phone already keeps to draw it. A playlist's name and order take the change the server received last; tracks added on either side are all kept; a track removed on one side stays removed unless it was added again after; a deleted playlist stays deleted on every device, whatever older edits another device still holds. This needs the phone to keep a mark for a deleted playlist and a removed track, which it does not today.
- **AC-28** The extension has no playlist screen. It neither reads nor writes playlists; they wait on the server for the spec that draws them.
- **AC-29** The Not for me list syncs: entries from both sides are kept, and Clear on one device clears the others.
- **AC-30** The listen log is sent, never fetched: each play past the seen mark, as the item key, the time, the seconds played, how it ended and the list it came from. The server keeps the plays of every device, each once, as signal for later training. A device's own log, its caps and the per-source report (012) stay as they are.
- **AC-31** Titles, artists and playlist names travel only inside a playlist's own body and, for an album in a fan's own nightly list, that album's own catalogue fields (title, artist, art id, lead track id): never a fan's name, never a URL or a stream address, never anything naming whose page a field was read from, and nothing from an item marked private or hidden (amended 2026-11-19 by spec 021, the person's call). They are never in a log line, a metric or an error report, on a device or on the server (BP-6).

## E. The Mac lets go

- **AC-32** Nothing in A to D removes anything from the Mac. This slice starts only when all three are true: the crawl's planner and the graph build no longer read answer bodies on the Mac (they run on the server, or from what AC-33 keeps); a backup has been restored into an empty server once, end to end, and the restored archive's checksums matched; and the person has read AC-6's report.
- **AC-33** The Mac then removes the body of an answer only when the server acknowledged it more than 30 days ago with a matching checksum (AC-4). It keeps, per answer, what the queue needs to avoid asking twice and to carry on a paged read: the endpoint, the key, the time fetched, the outcome and the next page's cursor.
- **AC-34** Removing the backlog is a command the person runs by hand. It prints what it will remove and what it will keep before it does anything, and nothing runs it on a timer until the person has run it once.
- **AC-35** The operator can download the newest dataset release to the Mac, so research in `ml/research/` still has data to read (retired by spec 022 AC-26 when its slice C ships: research moves to cloud containers; the person, 2026-11-24). The restore of AC-32 is repeated every quarter.

## Switched off

**Disconnect this device** (AC-19) is the switch. Disconnected, with the server down, or with no token ever pasted, Bandpass behaves exactly as it does today: every store is local, Local and Your scenes read the laptop's address, and no request leaves for the server. Nothing in this spec draws on a Bandcamp page except the heard chip it already draws.

## Out of scope

- ~~A recommendations screen on the phone.~~ Built as spec 021 (`docs/specs/021-phone-for-you/`), 2026-11-19.
- Playlists in the extension (AC-28).
- Ranking on request, Like this from the server, any model in the request path (the person chose the nightly list).
- Settings, shortcuts and the volume. No merge rule was asked for, and the extension's keys mean nothing on the phone.
- The seen record, the impressions log, the Build log, and the per-source report counting another device's plays.
- A "Delete my data on the server" control. With one operator and a short list it is an operator command; it removes that fan's heard record, playlists, Not for me list, listens, lists and scene scores and the token, and it does not remove the crawl's copy of their public collection. A control arrives with the first listed person who is not the operator's friend, with sign-up, per-device keys and a privacy policy.
- The store build. Adding the server's address to its manifest would switch the extension off for every store user until they accepted it.
- Moving the crawl queue or the fetcher off the Mac.

## What the reviews changed, and what they did not

Changed: one spec became five slices; removal from the Mac moved last and is gated on time, a restore and the Mac's own readers (the queue, the planner and the graph build all read bodies today); stream URLs and private items are stripped before upload; the upload has its own append-only credential; the list carries fan ids; a token for the wrong account syncs nothing; heard is a union with no clocks; the listen log is sent only; settings sync, the delete control, the release-size gauges and the memory report per job were cut; the daily refresh became best effort; the private-collection message became "No list yet."

Not changed: one token per fan (the person's call), Railway's backups as the only backup (the person's call), development build only.

## Principles this spec amended

**BP-3 was the gate, amended 2026-11-17.** As it was written it said the server never receives "a copy of their collection, feed or purchases in bulk", and the registry reads it as keeping what the person played on the device. This spec does three things it forbids or was read to forbid:

1. The crawl archive is the public purchase history of every crawled fan, about 65,000 of them, on a hosted server. It includes each listed fan's own.
2. The heard record and the listen log are what the person played, by id.
3. The Not for me list and the playlists are the person's own choices, by id and, for playlists, by name.

The wording now in `docs/constitution/principles.md`, replacing BP-3's last two sentences: *"Our server receives Bandpass data only: identifiers, the person's own marks, plays and lists by id, their settings, and sync state. Their collection, feed and purchases never reach it from their session. The research crawl's copy of public fan pages is held there as an operator-only archive, with stream URLs and private items removed before it leaves the Mac, and is never served from one fan to another."* The session half is untouched: no cookie, crumb or signed URL leaves the browser.

The same change moves `heard:` out of the never-sync list, splits the Not for me key out of `recommend:`, and lifts the listen log's upload out of the graph database's entry, with the registry test.

**BP-5**: the development manifest gains the server's address in the two places the laptop's address is today. The store manifest does not change, and the build already fails if it does.

## Risks the person accepted

- **One provider will hold the only full copy of the crawl** once slice E runs. A closed Railway account or a lost volume with bad backups loses it.
- **One token per fan, not per device.** A leaked token reads and writes that fan's state until it is replaced, and replacing it disconnects every device.
