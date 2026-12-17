# 039 Bandpass for Mac: tech plan, first draft

Status: draft 2026-12-16, beside the prototype (`design/mac/prototype/`, private page
https://claude.ai/artifact/Jd3qwfW2yNL9aEtY9PxAAD). The feature spec, its reviews and the gate follow once the design is settled
(`/plan-feature`).

## Decided by the person, 2026-12-16

- A native Mac app with the phone's features, plus tabs, the cart and following.
- The cart is ours; paying happens on Bandcamp's own page, in the person's browser (2026-12-17; it was a sheet in the app until then).
- At the end of a tab's list the music stops.
- Owned music streams as MP3 V0, on the Mac and on the phones.
- What is owned can be downloaded, FLAC unless another format is picked, one or many at once (asked for after the prototype's Sync button had gone; the files are the person's, the app goes on streaming).
- Home is a mix: carry on and their own music first, then what is new to them.
- No play limit of ours on any client.

## Shape

A macOS target in `ios/Bandpass.xcodeproj`, SwiftUI, on `BandpassKit`. Not the iPhone app stretched: the window, sidebar, tabs, tables
and menus are the Mac's own. No third-party dependency.

| Part | Used as is | New for the Mac |
|---|---|---|
| BPModel, BPLogic, BPData, BPSync | all (they already build and test on macOS); the Mac says `phone` to the server, as the iPhone does | none |
| BPHost | adapters, parsers, pacer | the parked page in an AppKit window (`Engine` and `LoginWebView` are UIKit today); cart, follow and release-page adapters |
| BPPlay | resolver, player, now playing, remote control (038) | a queue per tab, volume, the owner's stream |
| BPTheme | colours, type, icons, map, covers | none |
| BPUI | rows, covers, filters where they fit | the pages of the prototype |
| `ios/App` | `AppModel`, `Holds`, `Picks` move to a shared folder, without their UIKit lines | window, menus, shortcuts |

## Tabs and the queue

- A window holds tabs. A tab has its history, its page's filters and scroll, and **a queue of its own**: the list it last played, in the
  order drawn at that press, and a place in it.
- One player, one **active tab**. Play in a tab makes its queue the active one; the tab left keeps its place, so playing there again goes on
  from it. Next and previous walk the active queue only.
- Closing the playing tab keeps its queue until something else plays.
- Tabs and queues are saved, and come back paused.
- For 038 the Mac's queue is the active tab's.

## Cart and paying

- Adding: `POST /cart/cb`, `req=add`, as the extension does. Removing: `req=del`. Both proven for a track, a vinyl and a discography, 2026-12-17.
- **Our list is a copy.** Bandcamp's cart is the truth: it is read from a release's page when the app opens, and again whenever an answer says it
  is out of step (P1).
- A new price is one add: it replaces the line. Below the minimum is refused here, because the cart takes it; a $0 item is a download, never a cart line.
- Check out opens Bandcamp's checkout in the browser. That the browser has the same cart is still to be seen (P4).
- Paid is never assumed: when the app comes to the front again, the collection's newest page is read, and only what is in it becomes Owned and leaves the cart.

## Owned music

- The stream is MP3 V0 with no play limit, from the person's own collection list, asked for the second the thing was bought
  (`research/fan/FAN_REFERENCE.md`, the owner's stream): one call, on bandcamp.com, every track of it. The signed address is never kept.
  It opens only with the login's cookies, so that one request carries them, to bandcamp.com and nowhere else.
- If it is not in the answer, the 128 stream plays.
- A download: the same answer has the purchase's download page, which has every format with its size and link; the link is asked until the file is
  ready. The page and the link need the login, so the fetch is the web view's own.

## Checked live, 2026-12-16 (reads only; `research/band/BAND_REFERENCE.md`, last section)

| # | Question | Answer |
|---|---|---|
| P1 | Can the cart be read? | **Yes** (2026-12-17): every release page carries it, and an add that is out of step answers with the whole cart. Without changing it, only a release page has it |
| P2 | Does an owner get a better stream? | **Yes: MP3 V0 and no play limit**, from the release's own page and, found 2026-12-17, from the person's own collection list, which is simpler. The call the apps use today gives 128 to everybody |
| P5 | Does a price above the minimum go through? Do vinyl and the discography go in by the same call? | **Yes**, both (2026-12-17) |
| P3 | Do the downloads give AAC? | **Yes**, and FLAC, ALAC, WAV, AIFF, 320, V0 and Vorbis, with a size and a link each. An album's FLAC was ready at the first ask; a file that has to be made first was not met |

## Still to find out

| # | Question | If no |
|---|---|---|
| P4 | Does the browser, logged in as the same fan, have the cart the app filled? | ask the person again |
| P6 | Does following a fan work (`fan_follow_cb`; written, never tried live)? | the button opens their page |
| P7 | Does a gift go into the cart by the same call? | the gift choice opens the release on Bandcamp |
| P8 | Does the web view save a file of hundreds of MB, and go on with a half one? | a stopped one starts again |

P7 adds a cart line and removes it. P4 is one add, a look and a remove. P6 follows one fan and undoes it.

## Buy, and buyers

- **Buy** opens what Bandcamp sells for a release: the track, the album, each physical format with what is left, the discography, each with its minimum and an amount to raise. It needs the release's page, so it is read on the press, not with the list.
- **Buyers** on an album page: the list is Bandcamp's (`tralbumcollectors`). Their order is ours: fans followed first, then by how many purchases are shared, which our server knows only for the fans it has crawled. The rest follow in Bandcamp's order.

## Order of building

1. **The limit's removal** on the three clients (done on a branch, below) and the owner's stream (P2) on the phones too.
2. **A window that plays**: the target, login, sidebar, tabs and their queues, Feed, the player bar.
3. **Wishlist and cart**: the audition page, cart panel, follow, checkout. P4 to P6 here.
4. **Collection, playlists and downloads**: shelves, grid, table, drag onto a playlist; one and many files.
5. **Radio, fans, search, For you, history**, and 038's remote strip.

Signing is by hand today, with a development profile for this Mac only. That is enough for the person's own use.

## Waiting: no play limit of ours

Built in the worktree `agent-a13a7ffd76ba44f41`, uncommitted. It waits for 038: that spec's move of a track carries the play count (its AC-11,
`Player.Moved.plays`), which goes with the limit. Then: apply, take the count out of 038, build both apps, commit with this entry in
`docs/tech/decisions.md`:

> **No play limit of ours, on any client (2026-12-16, the person's call).** Bandpass no longer counts plays a track or refuses one for
> Bandcamp's `streaming_limit`. If Bandcamp refuses a stream it is an ordinary failed track: one retry, skip, stop after three in a row. No client
> ever saw Bandcamp refuse. Kept: the heard mark, the listen log, the pacer. The old counts are left where they are, unread.
