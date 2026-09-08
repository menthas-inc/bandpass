# 003 The rail and the feed marks, feature spec

Status: clarified 2026-09-08, in review. Product-level; the how is in `impl-spec.md`.

## Why

The feed is unscrollable for the reason the design named: one fan buying forty records is most of it, and Bandcamp offers no way to reorder, filter or remember what you have already looked at. This spec ships the visible half of direction 1A: the filter rail in the left gutter, the receipt above a reordered list, and the story badge beside the track count. It replaces the scaffold's presence badge with the rail whose header it was. Underneath, it starts keeping who bought what, exactly, for every item that crosses the feed, because the person wants that record for later features as much as for this one.

## What

1. **The filter rail** (`FilterRail` from the kit), fixed in the left gutter where the presence badge stands today, from 1423 px up. **New only** at the top; **Order** (Newest first, Fans you follow, Times bought, Supporters, Price); **Range** (24h, 3d, 7d, 14d, 30d); **Only show** (Not in my collection, Purchasable, Albums only); **Who bought** (the fans behind the loaded stories ranked by how many, deselectable, hover to solo, the tail folded into "Everyone else"); a footer with **Reset**, **Mark all as seen**, and the count-or-Rebuild button.
2. **Rebuild.** Changing order, range or filters marks the rail dirty. **Rebuild feed** walks older stories, twenty per call, paced like the background queue, until the whole chosen range is covered, showing progress as days scanned of days asked in a row above the list. Walked stories are stored per fan, so a range is walked once and later rebuilds only extend it. Then the story list is reordered in place: Bandcamp's own cards, moved, every control on them still Bandcamp's. **Bandcamp order** on the receipt restores the page exactly as it loaded.
3. **The receipt** (`FeedReceipt`) above the list whenever order, range or filters differ from Bandcamp's own: ordered by what, the range, shown of total, the way back.
4. **Who bought what.** For every item that appears in a loaded story, the background queue fetches the item's full supporter list once and keeps the fan ids per item. A track's supporters are the union of the track's own list and its album's, since Bandcamp keeps them apart. The queue's pace is tightened to two seconds between requests.
5. **The story badge** (`StoryBadge`) on every story's art, top-right: total supporters at once, then how many of them you follow once the item's list is known. Laid out with 002's track count as one group across the art's top edge.
6. **Seen.** A story is seen once its track has played for ten seconds in the page's own player. **New only** hides seen stories; **Mark all as seen** marks every loaded story and offers an undo for eight seconds.
7. **The persistent selection.** Order, range, filters, deselected fans and New only survive navigation and reloads; the rail restores them on mount and, when they differ from Bandcamp's default, offers Rebuild rather than rebuilding on its own.
8. **Bundle.** The rail takes the content script past the 200 KB line, so React is replaced by Preact through its compatibility layer, kit untouched.

Not in this spec: the player and its drawers, wishlist and follow toggles (004), the server (005), custom artist domains, Bandcamp's duplicated buyer comment (left for the designer).

## Acceptance criteria

The rail:

- **AC-1** From 1423 px up on the feed, the rail stands where the presence badge did, same geometry; the badge is gone. Below 1423 px nothing of the rail mounts and the marks still work.
- **AC-2** Every rail control changes the persisted selection and marks the rail dirty; nothing fetches until Rebuild. The selection is restored on the next page load and the footer reads "Rebuild feed" when it differs from Bandcamp's default.
- **AC-3** Reset returns the selection to Bandcamp's default and the list to Bandcamp's order, with no fetch.

Rebuild and the walk:

- **AC-4** Rebuild walks `olderStories` until the oldest loaded story is older than the range's start, two seconds between calls, stopping early only when the feed ends; it runs outside the background queue's budget but never concurrently with it (one Bandcamp request in flight, ever). Progress shows as "Scanning · N of M days" in a row above the list and the footer button reads "Scanning…"; either can cancel.
- **AC-5** Walked stories persist per fan; a second Rebuild for a range already covered makes no request; a longer range extends from the oldest stored story rather than starting over. Stored stories carry only the normalised shape.
- **AC-6** Reordering moves Bandcamp's own `li.story` elements and nothing else; play, buy, wishlist, follow, tag links and "more…" work on a moved card; Bandcamp order restores the original element order exactly. If Bandcamp refills the list on its own (its refresh), the receipt says the order was reset and offers Rebuild.
- **AC-7** Orders: Newest first by story time; Times bought by how many loaded stories share the item; Supporters by supporter count; Price by price; Fans you follow by the number of followed fans in the item's stored supporter list, with items whose list is not yet known sorted after those that are.
- **AC-8** Filters: Not in my collection uses the collection cache from 002; Purchasable and Albums only use the entry; Who bought hides stories by the buying fan's id; New only hides seen stories. Filters apply to the loaded set without a fetch.
- **AC-9** The receipt states order, range, shown of total; when the feed ended before the range, it says so.

Who bought what:

- **AC-10** Every item in a loaded story enqueues one supporters task at priority 2, raised to 1 when its card is on screen; a track item also enqueues its album's task. One `initial` call asks for up to 500 supporters and pages with the `thumbs` call while more are available. The stored record per item is `{fanIds, total, complete, writtenAt}` and nothing else, with a thirty-day window and a cap with least-recently-used eviction.
- **AC-11** The background queue's interval is two seconds and its hourly budget six hundred; the popup's line and the executor tests reflect the new numbers.

Marks:

- **AC-12** `StoryBadge` mounts on every story's art container in the top-right, in the same host layer as the track count, never overlapping it; `supporters` from the entry at once, `following` once the item's list is stored, computed as stored fan ids intersected with the followed-fans set from the collection cache.

Seen:

- **AC-13** When the page's player has played a story's featured track for ten cumulative seconds, that story is marked seen (key, time) in local storage. New only hides seen stories live. Mark all as seen marks every loaded story and shows an undo for eight seconds that restores the previous set.

Gates:

- **AC-14** The content script is under 200 KB with Preact; every existing test passes without change beyond the runtime import.
- **AC-15** Switch-off unmounts rail, receipt, progress row, badges and chips, restores Bandcamp's element order, and cancels a running walk. The persisted selection and stores are kept.
- **AC-16** Every new Bandcamp call lives in `src/host/` with a recorded-fixture test; nothing new in storage carries a name, a URL or text from Bandcamp beyond the story shape 002 defined; the manifest lock is unchanged.

## The switch-off story

Off restores Bandcamp's element order, removes every Bandpass node, and stops any walk in progress. Back on, the rail returns with its selection and offers Rebuild.

## Out of scope

The player, its drawers, wishlist and follow toggles, the server, track counts on track stories, custom artist domains, hiding Bandcamp's duplicated buyer comment.

## Decided at clarification (2026-09-08)

- Exact supporters through the background queue, kept per item, tracks combined with their album; queue interval two seconds (hourly budget raised to six hundred to match, a judgment call flagged in `decisions.md`).
- Ranges 24h, 3d, 7d, 14d, 30d, walked in full with progress, no cap; walked stories cached per fan.
- Bandcamp's duplicated buyer comment left as is, logged for the designer.
- Reordering moves Bandcamp's own cards.

## Open, needing a call before the work it touches

None.
