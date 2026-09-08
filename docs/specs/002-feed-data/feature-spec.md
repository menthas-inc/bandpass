# 002 Feed data, feature spec

Status: clarified 2026-09-08, in review. Product-level; the how is in `impl-spec.md`.

## Why

Everything the rail, the marks and the player will show comes from data the feed page does not hand over in its markup: the story entries as JSON, the fan's own collection and wishlist, the fans they follow, and, for any release, its track list. The scaffold reads the page's DOM. This spec reads the page's data, the way Bandcamp's own JavaScript does, and puts the one background mechanism the product will lean on, the scheduler, in place with its first real task. It also puts the first tier-3 mark on the page so the pipeline can be seen end to end.

## What

1. **Page data.** Read the feed's embedded data blob once per page load, through the adapter: the fan's id, the stories already rendered (as entries, not DOM), the track list the page player uses, the fans the person follows, and which rendered items they already own or wishlisted.
2. **Feed entries as data.** Fetch older stories the way the page does, twenty per call, on an explicit call from a feature, never on its own. Normalise every entry into one Bandpass story shape that 003 and 004 build on, and keep what is loaded in memory for the life of the page.
3. **Collection summary.** Fetch the person's owned and wishlisted items and followed fans once per page load when a feature asks, cache it for the session, and expose it as lookups.
4. **Release details.** Fetch a release's full record on demand: track count, track list, label, release date, artwork id, and the stream URLs the player will need. Cache per release with a freshness window.
5. **The background scheduler.** One queue in the worker that runs every Bandcamp request a person did not directly trigger. It exists for release details first and for whatever later specs enqueue. Its defaults are those decided in `docs/tech/decisions.md` (priorities, one in flight, a fixed low rate, backoff on 429 or failure, prefer what is on screen, an hourly budget, only while a Bandcamp tab is open, an off switch). The popup gains that off switch and a one-line status for the queue.
6. **The first mark.** `TrackCount` from the kit on every album story's artwork: "N tracks", filled by the scheduler as counts arrive, nothing shown until known. Singles show nothing, as the kit specifies.

Not in this spec: wishlist and follow toggles (they land with the surfaces that use them), the rail, the receipt, the badge's replacement, the player, the server.

## Acceptance criteria

Page data:

- **AC-1** On the feed, the adapter yields the fan id, the rendered story entries, the page's track list and the followed-fans map from the page's embedded data, without touching any window global and without leaving the isolated world.
- **AC-2** Every entry, whether from the page or from a later fetch, is normalised to one story shape carrying: story type, story time, fan (id, name), item (type, id, title, url), band (id, name), album id, featured track (id, title, duration), art id, price and currency, purchasable and preorder flags, supporter count, tags. Unknown fields are ignored; a missing field defaults rather than throws.
- **AC-3** The page-data read is fixture-tested against a redacted capture of the real blob, and the test fails if the keys the adapter reads move.

Feed fetch:

- **AC-4** `olderStories(before)` performs one call for twenty entries and returns normalised stories plus the new oldest time; it is never called by 002 itself except from a test hook, and there is no timer, no scroll listener and no auto-walk.
- **AC-5** A 429 or a network failure from any Bandcamp call surfaces as a typed failure to the caller, never as an exception on the page.

Collection summary:

- **AC-6** `collection()` returns owned and wishlisted lookups keyed by item type and id, and the followed-fans set; it is fetched at most once per page load and only when first asked.

Release details and the scheduler:

- **AC-7** The scheduler accepts tasks with a priority and a key; duplicate keys collapse; it runs at most one request at a time; it waits at least the configured interval between requests; it pauses with exponential backoff on 429 or failure; it stops for the hour when the budget is spent; it runs only while some Bandcamp tab is open and visible; it drains nothing when switched off.
- **AC-8** Task results are cached in extension storage with a written-at time and a freshness window; a fresh cache hit never enqueues a request.
- **AC-9** The popup shows the scheduler switch and one line: "Background: N waiting" / "Background: paused, retrying in Ns" / "Background: off" / "Background: idle".
- **AC-10** The scheduler's rates and limits live in one settings object with the defaults from `decisions.md`, readable by tests and by the host-page reviewer.

Track count mark:

- **AC-11** On the feed, every album story's artwork gets a `TrackCount` chip once its count is known, mounted per the marker convention (one ink chip in the top-left corner of `.collection-item-art`, its own shadow root, nothing else in the card touched); track stories get no chip.
- **AC-12** Counts for albums on screen are requested before counts for albums below the fold, and a count that is already cached renders without a request.
- **AC-13** With Bandpass off, no chip is mounted and no task runs. With only the scheduler off, chips render from cache and nothing is fetched.

Gates:

- **AC-14** Every Bandcamp call lives in `src/host/`, with a recorded-fixture test for its response shape; feature code never builds a Bandcamp URL.
- **AC-15** Nothing from the page or the API is logged, stored or sent beyond what is named here; stream URLs are held in memory only and never written to storage.

## The switch-off story

Bandpass off: no chips, no requests, no scheduler. Scheduler off: chips from cache only, the queue holds, the popup says so. Either way the page is Bandcamp's.

## Out of scope

Wishlist and follow toggles. The rail, the receipt, the badge's replacement. Any player. Track counts for singles or for the album behind a track story (see the open question). The server.

## What the design does not answer

The kit's `TrackCount` renders nothing for a track story, yet nine of the ten stories on the captured feed are tracks, most of them from an album with a track count behind them. The feed entry carries the album id, so the count is one release fetch away. Whether the chip should read "1 of 9" on a track story is a design call; 002 follows the kit and asks.

## Decided at clarification (2026-09-08)

- Track counts on album stories only, as the kit draws it. The track-story question is logged for the designer in `design/decisions.md`.
- Scheduler preset: moderate. At least 5 seconds between requests, at most 120 per rolling hour, one in flight.
- The wishlist toggle waits for 004, where the player bar first uses it.

## Open, needing a call before the work it touches

None.
