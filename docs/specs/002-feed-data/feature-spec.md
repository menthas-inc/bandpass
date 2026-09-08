# 002 Feed data, feature spec

Status: reviewed 2026-09-08 (project-lead, host-page, security, ux). The how is in `impl-spec.md`.

## Why

Everything the rail, the marks and the player will show comes from data the feed page does not hand over in its markup: the story entries as JSON, the fan's own collection and wishlist, and, for any release, its track list. The scaffold reads the page's DOM. This spec reads the page's data the way Bandcamp's own JavaScript does, and puts the one background mechanism the product will lean on, the scheduler, in place with its first real task. It also puts the first tier-3 mark on the page. On a feed where nine of ten stories are tracks that mark is rare by design (albums only, per the kit), so the visible proof of the pipeline is the popup's background line as much as the chip; the real payoff of the release fetch is 004's album drawer, which needs the same cached record.

## What

1. **Page data.** Read the feed's embedded data blob once per page load, through the adapter, into a typed projection of exactly what Bandpass needs: the fan's id, the page's track list (ids, titles, durations, never its stream URLs), the followed-bands map, the supporter thumbs the page rendered per story, and which rendered items are owned or wishlisted. The blob carries no story entries (the page renders those server-side; they come from the DOM and from the older-stories fetch). The rest of the blob is released, never held, logged or forwarded.
2. **Feed entries as data.** Fetch older stories the way the page does, on an explicit call from a feature, never on its own. Normalise every entry into one Bandpass story shape that 003 and 004 build on, merging the fan and band sidecars. The in-page store that holds loaded stories for the life of the page (`feedData`) ships with 003, its first caller; 002 ships the adapter and its tests.
3. **Collection summary.** Fetch the person's owned and wishlisted items and followed fans, cache it in extension storage keyed by fan id with a freshness window, and expose it as lookups. Bandcamp's page fetches the same 1,600-item payload on every load; Bandpass must not double that.
4. **Release details.** Fetch a release's record on demand and keep a projection: track count, track list (ids, titles, durations, numbers), label, release date, art id. Stream URLs are stripped at the adapter boundary and never stored; the player fetches them fresh at play time.
5. **The background scheduler.** One queue whose state lives in extension storage and whose work is executed by the content script of the visible Bandcamp tab, one tab at a time under a lease. It runs every Bandcamp request a person did not directly trigger, release details first. Its defaults are the moderate preset in `docs/tech/decisions.md`. The popup gains its switch, disabled when Bandpass is off, and one status line. No service worker and no new manifest line: the queue needs none.
6. **The first mark.** `TrackCount` from the kit on every album story's artwork: "N tracks", filled as counts arrive, nothing shown until known, nothing on track stories. It never intercepts a click meant for Bandcamp's play control.

Not in this spec: wishlist and follow toggles (004), the rail, the receipt, the badge's replacement (003), the player (004), the server (005).

## Acceptance criteria

Page data:

- **AC-1** On the feed, the adapter parses `#pagedata[data-blob]` in the isolated world, without touching any window global, and yields only the projection named above (fan id, track list without stream URLs, followed bands, rendered supporter counts, owned and wishlisted keys). A blob that fails to parse or lacks the keys degrades to "page data absent": no throw, one dev-only line, features that need it stay off.
- **AC-2** Every entry, from the page or from a fetch, normalises to one story shape: story type, story time, fan (id, name from the sidecar or a blank), item (type, id, title, url as a string never rendered as a link in 002), band (id, name), album id, featured track (id, title, duration), art id, price and currency, purchasable and preorder flags, supporter count, tags (name, is location). Ids, counts and durations are coerced to bounded non-negative integers; unknown fields are ignored; a missing field defaults.
- **AC-3** The page-data read and the normaliser are fixture-tested against a redacted capture of the real blob (stream URLs, emails, names and locations removed), and the tests fail if a key the adapter reads moves.

Feed fetch:

- **AC-4** `olderStories(before)` performs one call and returns the normalised stories plus the response's own `oldest_story_date` as the next cursor; an empty page means the end. Dedupe by tralbum key belongs to the store that holds pages, in 003. 002 never calls it except from tests: no timer, no scroll listener, no auto-walk.
- **AC-5** A 429, a non-2xx or a network failure from any Bandcamp call returns a typed failure `{kind, status, retryAfterMs}` carrying no URL, body or header, and never throws to the page.

Collection summary:

- **AC-6** `collection()` returns owned and wishlisted lookups keyed `${type}${id}` and the followed-fans set. It reads the storage cache first (per fan id, six-hour freshness), fetches at most once when stale, and is invalidated by 004's own writes. The cached value is validated on read and treated as a miss when corrupt.

Release details and the scheduler:

- **AC-7** The scheduler accepts tasks `{kind: "release", tralbum_type, tralbum_id, band_id, priority}`; duplicate keys collapse to the higher priority; a task's priority can be raised later. At most one request is in flight across all tabs (a storage lease with a timeout); at least 5 seconds pass between requests; at most 120 run per rolling hour; on 429 or failure it pauses with exponential backoff, honouring `Retry-After` and adding jitter; it runs only from a visible Bandcamp tab; it drains nothing when either switch is off. The queue holds at most 200 tasks and drops the lowest priority first.
- **AC-8** Release results are stored as the projection only, with a written-at time and a thirty-day freshness window, at most 500 entries with least-recently-used eviction; a fresh hit never enqueues a request; a corrupt entry is a miss. A test asserts that after a full run no value in extension storage contains `streaming_url`, `stream_redirect`, an `http` scheme or the fan's username.
- **AC-9** The popup shows a second row, "Background fetching", with a switch that is disabled and dimmed while Bandpass is off, and one line rendered once on open, not ticking: "Background · idle" / "Background · N waiting" / "Background · paused, retrying in about a minute" (or "in N minutes") / "Background · done for this hour" / "Background · waiting for a Bandcamp tab" / "Background · off". It reads storage, never a live worker.
- **AC-10** Rates, limits, freshness windows and caps live in one settings object with the defaults from `decisions.md`, readable by tests.

Track count mark:

- **AC-11** On the feed, every album story's art container (`.story-innards .tralbum-art-container`) gets a `TrackCount` chip in its top-left corner once the count is known: its own shadow root, `pointer-events: none`, `aria-hidden`, nothing else in the card touched, the play control unaffected. Track stories and one-track releases get no chip. Mounting is idempotent per story key and follows the list as Bandcamp empties and refills it. The top-right corner is left for 003's `StoryBadge`.
- **AC-12** Albums whose cards are in the viewport are enqueued first and at a higher priority; albums below the fold are enqueued as they scroll in. A cached count renders without a request.
- **AC-13** With Bandpass off: no chip, no request, no lease taken, and chips already on the page unmount on the storage change without a reload. With only the scheduler off: chips render from cache, the queue holds, the popup says "off".

Gates:

- **AC-14** Every Bandcamp call lives in `src/host/`, each with a recorded-fixture test for its response shape (redacted real responses, not hand-written); feature code never builds a Bandcamp URL; the manifest lock is unchanged from 001.
- **AC-15** Nothing from the page or the API is logged, stored or sent beyond what AC-1, AC-6 and AC-8 name. Dev-only `debug()` is the only logger, and it never receives a title, a name, a URL or an id.

## The switch-off story

Bandpass off: chips unmount, no requests, no lease, no scheduler. Scheduler off: chips from cache only, the queue holds, the popup says so. Either way the page is Bandcamp's.

## Out of scope

Wishlist and follow toggles. The rail, the receipt, the badge's replacement. Any player. Track counts for track stories. Any server. A service worker.

## What the design does not answer

- `TrackCount` on track stories from an album (logged for the designer).
- The chip's silence: not fetched yet, scheduler off, budget spent and "not an album" all look the same on the page. 002 accepts the popup line as the only explanation; 003's receipt is where the page itself can say more.

## What the review changed

Moved the scheduler out of a worker into storage plus the visible tab, which removed the worker, the alarms permission and the cookie question in one step; corrected the mount target from the sidebar's `.collection-item-art` to the story's `.tralbum-art-container`; made the release projection explicit and banned stream URLs from storage with a test; allowlisted the page-data projection; fixed followed bands versus followed fans; moved the collection summary to a keyed cache with a freshness window; typed failures without URLs; paging by the response's own cursor with an empty page as the end; caps and eviction for both caches; chip `pointer-events: none` and `aria-hidden`; no chip under two tracks; live unmount on switch-off; the six popup strings with the separator the popup already uses; enqueue-on-intersection instead of live re-prioritising everything. Deliberately not taken: track counts on track stories (the person chose albums only; logged for design). Moved to 003 after the code review: the in-page story store, since nothing in 002 reads it (DEV-1).
