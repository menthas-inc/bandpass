# 003 The rail and the feed marks, feature spec

Status: shipped 2026-09-08 (implementation, three code reviews, live usability: six scenarios pass). Product-level; the how is in `impl-spec.md`.

## Why

The feed is unscrollable for the reason the design named: one fan buying forty records is most of it, and Bandcamp offers no way to reorder, filter or remember what you have already looked at. This spec ships the visible half of direction 1A: the filter rail in the left gutter, the receipt above a reordered list, and the story badge beside the track count. It replaces the scaffold's presence badge with the rail whose header it was. Underneath, it starts keeping who bought what, exactly, for every item that crosses the feed, because the person wants that record for later features as much as for this one.

## What

1. **The filter rail** (`FilterRail` from the kit), fixed in the left gutter where the presence badge stands today, 274 px wide from 1539 px up, 216 px (the kit's original width) between 1423 and 1539 px, absent below (2026-09-08: widened twice at the person's request, from 216; the 216 px floor added the same day as the narrower variant for smaller screens). **Unheard only** at the top (named "New only" until 2026-09-08 evening), beside it **New releases only** (added the same evening at the person's request: the feed mixes what fans you follow bought with what artists you follow released, and this keeps the releases; off by default); **Order** (Newest first, Bought by fans you follow, Supporters, Release date; Times bought and Price were removed on 2026-09-08 as duplicates of Supporters and as noise; Release date added the same evening at the person's request); **Range** (24h, 3d, 7d, 14d, 30d); **Only show** (Not in my collection, Purchasable, Albums only); **Who bought** (the fans behind the loaded stories ranked by how many, deselectable, solo, the tail folded into "Everyone else"); **Mark all as seen** on its own row; a **background row** (added 2026-09-08 at the person's request) that shows the background queue as one job, "Fetching buyer lists · 83 of 120" with a thin progress, "Waiting for this tab" while the page is hidden (the queue runs from a visible tab), "Paused · retrying in N min", "Done for this hour · N waiting", and nothing when idle or when background is off; a footer with **Reset** and the count-or-Rebuild button. Every control works from the keyboard.
2. **Rebuild.** Order and Range are the two choices that need more of the feed than the page holds, so changing either marks the rail dirty and nothing happens until **Rebuild feed**. Rebuild has three steps, one progress row above the list throughout. First it walks older stories as data, twenty per call, until the chosen range is covered; walked stories are stored per fan so a range is walked once and later rebuilds only extend it. Then it asks Bandcamp's own page to load the same stretch, the way scrolling to the bottom does, so that every story in the range is a real Bandcamp card with Bandcamp's controls. Then the list is reordered in place by moving those cards. **Bandcamp order** on the receipt puts them back exactly as they came.
3. **Filters apply live.** Only show, Who bought and New only hide and reveal loaded cards on the spot, no fetch, no dirty state.
4. **The receipt** (`FeedReceipt`) as the rail's first row whenever the order, range or filters differ from Bandcamp's own, so it stays in view: ordered by what, the range, how many stories (of how many, when filters hide some; older-than-range cards counted apart), the way back; and, during Rebuild, the progress in the same row. (Moved from above the list on 2026-09-08 after the first live use.)
5. **Who bought what.** For every item behind a loaded card, the background queue fetches the item's full supporter list once and keeps the fan ids per item. A track's supporters are the union of the track's own list and its album's, since Bandcamp keeps them apart. The queue's pace is tightened to two seconds between requests. Fans you follow ranks on what is stored when Rebuild runs and never reshuffles the page under the reader; when more lists arrive the receipt offers **Re-rank**.
6. **The story badge** (`StoryBadge`) on every story's art: total supporters at once, then how many of them you follow once the item's list is known. Laid out with 002's track count as one group across the art's top edge.
7. **Seen.** A story is seen once its track has played for ten cumulative seconds in the page's own player. **New only** hides seen stories; **Mark all as seen** marks every loaded story and offers an undo that stays until the next rail action.
8. **The persistent selection.** Order, range, filters, deselected fans and New only survive navigation and reloads. The page always loads in Bandcamp's order; the rail restores the selection, applies the live filters, and offers Rebuild for the rest.
9. **Bundle.** The rail takes the content script past the 200 KB line, so React is replaced by Preact through its compatibility layer, kit untouched.

Not in this spec: the player and its drawers, wishlist and follow toggles (004), the server (005), custom artist domains, Bandcamp's duplicated buyer comment (left for the designer), the collapsed rail below 1423 px (logged for the designer).

## Acceptance criteria

The rail:

- **AC-1** From 1539 px up on the feed, the rail stands where the presence badge did, 274 px wide; between 1423 and 1539 px it stands there 216 px wide, the width the kit was drawn at, and follows the viewport both ways live; the badge is gone. It never grows taller than the viewport below its top offset: the middle scrolls, the footer stays. Below 1423 px nothing of the rail mounts, the marks and the live filters still work, and the page is in Bandcamp's order because it always loads that way.
- **AC-2** Order and Range change the persisted selection and mark the rail dirty; the footer reads "Rebuild feed"; nothing fetches until it is pressed. Only show, Who bought, Unheard only and New releases only change the persisted selection and apply at once to the loaded cards with no fetch and no dirty state. The selection is restored on the next page load (a selection stored before the switch existed reads as off).
- **AC-3** Reset returns the selection to Bandcamp's default and the list to Bandcamp's order, with no fetch.
- **AC-4** Every rail control is a real button with a pressed or checked state, operable with Enter and Space; solo is reachable without hover; the rail's host comes first in the document's tab order; the progress row and the undo announce through a live region.

Rebuild:

- **AC-5** Rebuild first walks `olderStories` from the oldest stored story until the oldest is older than the range's start or the feed ends. It shares the background queue's single-request lease and its hourly budget, two seconds between calls, and never runs while the tab is hidden. Progress reads "Scanning · N of M days" in the receipt row, the footer button reads "Cancel scan", and either cancels. A rate limit or a network failure stops the walk with a cooldown and the row says so.
- **AC-6** Walked stories persist per fan in a reduced shape (ids, dates, prices, flags; no names, titles or URLs), thirty-day window, capped; the rail reads fan display names off the loaded cards and stores none. A second Rebuild for a covered range makes no walk request; a longer range extends from the oldest stored story.
- **AC-7** After the walk, Rebuild drives Bandcamp's own loader by scrolling to the bottom and waiting for cards, at least two seconds apart, until the list holds a card for every walked story in range, the loader reports the end, or the loaded count reaches the render cap; the row reads "Loading cards · N of M" and a Bandpass curtain covers the page for this phase (the page scrolls itself; the jitter is not for watching), with the progress and a Cancel on it. Then the list is reordered, the curtain drops, and the page is scrolled to the top.
- **AC-8** Reordering moves Bandcamp's own `li.story` elements, never clones or re-creates them; play, buy, wishlist, follow, tag links and "more…" work on a moved card; Bandcamp's own infinite scroll still fires afterwards; Bandcamp order restores the original element order exactly. If Bandcamp refills the list on its own, the receipt says the order was reset and offers Rebuild.
- **AC-9** Orders: Newest first by story time; Supporters by supporter count; Bought by fans you follow by the number of followed fans in the item's stored supporter list at Rebuild time, unknown lists after known ones. Lists arriving later never move cards; the receipt gains "Re-rank" and a count of lists known. (2026-09-08) Release date by the release's date from the release cache, newest first, unknown dates after known ones in Bandcamp's order; a track's date is its own release's, else its album's when the page knows it. Applying that order asks the background queue for one release per card without a date (a track's album when known), at the background priority, once; dates landing later never move cards; the receipt offers "Re-rank (N of M dates known)".
- **AC-10** Filters: Not in my collection uses the collection cache from 002; Purchasable and Albums only use the story; Who bought hides stories by the buying fan's id; Unheard only hides seen stories; New releases only keeps the cards whose story type is a release (`nr`, read off the card's own class) and hides the rest, including Bandcamp's compact "also bought" notices (`np`) and band posts, which are otherwise never touched; the switch shows the count of releases, and the receipt's count leaves the hidden notices out. The fan list shows the top twenty by count and folds the rest into "Everyone else".
- **AC-11** The receipt, inside the rail, states order, range and the count ("N stories", or "N of M stories" when filters hide some, with cards older than the range counted apart as "K older hidden"), names the active filters, says "Filtered" rather than "Reordered" when the order is Bandcamp's, and carries a note when the feed ended early, the render cap was reached, or the walk was cut short. The rail's footer always reads "Rebuild feed", filled when order or range changed.

Who bought what:

- **AC-12** Every item behind a loaded card enqueues one supporters task at priority 2, raised to 1 when its card is on screen; a track item also enqueues its album's task. One `initial` call asks for up to 500 supporters and pages with the `thumbs` call while more are available, up to a page cap; the stored record per item is `{fanIds, total, complete, writtenAt, lastUsedAt}` and nothing else. The response is projected inside the adapter; names, usernames, tokens, comments and image ids never leave it.
- **AC-13** The background queue's interval is two seconds and its hourly budget six hundred; the queue cap fits a full render cap of supporters tasks; the popup's line and the executor tests reflect the new numbers. (2026-09-08) The rail shows the queue as one job: its size is the queue when work appears and grows if more lands mid-job, its progress is done of that size, it resets when the queue empties; the label names the work by what is queued, the pause by its wait, the spent budget by what waits; the row is absent when idle or background is off.

Marks:

- **AC-14** One shadow host per story art holds both chips in a single row along the top edge, never overlapping; `StoryBadge` shows `supporters` from the story at once. Once the item's list is stored, the followed buyers beyond the story's own appear under Bandcamp's "supported by" block as "+N more you follow" (`FollowedNote`; nothing when the story's buyer is the only one), computed as stored fan ids intersected with the followed-fans set from the collection cache. The rail's Who bought rows show each fan's avatar as Bandcamp prints it, from Bandcamp's image host only, as an `<img>`.

Seen:

- **AC-15** When the page's player has played a story's track for ten cumulative seconds, that story is marked seen (key, time) in a per-fan seen record. New only hides seen stories live. Mark all as seen marks every loaded story and shows an undo that restores the previous set until the next rail action or navigation.

Gates:

- **AC-16** The content script is under 200 KB with Preact; every existing test passes without change beyond the runtime import.
- **AC-17** Switch-off unmounts rail, receipt, badges and chips, restores Bandcamp's element order, and cancels a running Rebuild. The persisted selection and stores are kept.
- **AC-18** Every new Bandcamp call and every new selector lives in `src/host/` with a fixture test; nothing new in storage carries a username, a URL, a title, a token or comment text; the walked-stories store, the supporters store and the seen store are marked local-only and never synced by a later spec. The manifest lock changes in two ways: `unlimitedStorage`, justified in `impl-spec.md`, and `minimum_chrome_version` 105 for the `:has()` story selector.

## The switch-off story

Off restores Bandcamp's element order, removes every Bandpass node, and stops any Rebuild in progress. Back on, the rail returns with its selection, applies the live filters, and offers Rebuild.

## Out of scope

The player, its drawers, wishlist and follow toggles, the server, track counts on track stories, custom artist domains, hiding Bandcamp's duplicated buyer comment, the collapsed rail under 1423 px, a collapse control on the rail itself.

## Decided at clarification (2026-09-08)

- Exact supporters through the background queue, kept per item, tracks combined with their album; queue interval two seconds (hourly budget raised to six hundred to match, a judgment call flagged in `decisions.md`).
- Ranges 24h, 3d, 7d, 14d, 30d, walked in full with progress; walked stories cached per fan.
- Bandcamp's duplicated buyer comment left as is, logged for the designer.
- Reordering moves Bandcamp's own cards.

## What the review changed

Four reviewers (project lead, host page, security, UX) on the clarified draft. Taken: the walk alone produced stories with no card to move, so Rebuild now has a second step that drives Bandcamp's own loader before reordering, and a render cap with a receipt note bounds how much page that is (the cap is a judgment call, set in `impl-spec.md`); Fans you follow ranks on what is stored and never re-sorts live, with Re-rank on the receipt; the walk shares the queue's lease and budget and stops on a rate limit instead of running unbounded beside it; supporters tasks are bounded by loaded cards, paging is capped, and the store has a byte budget with a stated eviction; `unlimitedStorage` is added rather than pretending the buyer lists fit in ten megabytes; walked stories lose names, titles and URLs, and all new stores are declared never-synced; the seen record is per fan; the supporters response is projected inside the adapter and the fixture redacted; node moves only, an observer suppression flag, a `resize` dispatch so Bandcamp's waypoints refresh, and a node-set check for Bandcamp's refresh; a `src/host/player.ts` adapter for the ten-second rule with cumulative time and passive listeners; the story selector keys on Bandcamp's own innards rather than the absence of a BES class; filters apply live and only Order and Range dirty the rail; the rail scrolls inside a viewport-bounded height with a sticky footer, its host is first in tab order, its controls are real buttons, Mark all as seen has its own row, "Scanning…" became "Cancel scan", the progress row and the receipt are one node, both chips share one host, the receipt names filters and carries a note, ink on the ochre fill for contrast. Deliberately not taken: the collapsed rail under 1423 px and a collapse control (the page always loads in Bandcamp's order, so the narrow case is not a trap; both logged for the designer); ranking the first pass on Bandcamp's six thumbs (the person chose exact lists); rendering our own story cards (004's player is what would make them work); requiring a visible tab for the ten-second rule (played is played). Recorded as risks in `impl-spec.md`: 600 per hour is unmeasured against Bandcamp's 429 threshold, and Bandcamp's own code reloads the page when its poll fails.

## Open, needing a call before the work it touches

None.
