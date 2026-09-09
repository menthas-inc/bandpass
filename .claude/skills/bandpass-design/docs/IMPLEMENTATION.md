# Implementing Bandpass

Handoff notes for building the extension from this design system.

- **Fan feed** — direction **1A** (`explorations/feed-directions.html`): Bandpass stays in
  the margins, Bandcamp's 975 px block never moves.
- **Wishlist and collection grids** — treatment **2C**
  (`explorations/wishlist-directions.html`): no container and no ochre edge inside the card,
  only a hairline and the type switch, with ochre spent on what you can click.

## Mount points — fan feed

Zones refer to `surfaces/injected-zones.html`.

| Component | Zone | Mount |
|---|---|---|
| `FilterRail` | A · left gutter | Container appended to `body`, `position: fixed`, `left: 8px`, top aligned to `#dash-container`. 216 px wide, sticky. |
| `PlayerBar` | F · fixed bottom bar | Container appended to `body`, `position: fixed`, full width. 104 px tall (3 border + 56 transport + 45 scrubber). Reserve it with `padding-bottom` on `#pgBd` so the last story is reachable. |
| `QueueDrawer` / `AlbumDrawer` | inside `PlayerBar` | Passed as `children`; opens upward, so the feed never reflows. |
| `FeedReceipt` | above `ol#story-list` | Inserted before the `h2` "Fan Activity", 595 px wide, offset 50 px to clear the story sidebar. |
| `StoryBadge`, `TrackCount` | on `.collection-item-art` | The art element needs `position: relative`; chips absolutely position into its corners. |

The rail hides itself below about 1250 px of viewport — there is no gutter to sit in.
Collapse it to a single ochre button that opens it as an overlay.

## Mount points — wishlist and collection

Zones refer to `research/wishlist/zones.html`. Same markup on `/<fan>`, `/<fan>/wishlist`,
`/<fan>/hidden` and the search grids, so one mount covers all of them.

| Component | Zone | Mount |
|---|---|---|
| `WishlistToolbar` | B · between the tabs and the grid | Inserted before the owner row inside `.fan-container`, the grid's width. There is no gutter for the rail at 1440 (the grid needs 1256 and the rail 274 more), so this row is where ordering goes if it ever comes here. |
| `WishlistExtras` | C · inside each card | One root per `li.collection-item-container`, mounted **inside** `.item-details-container` in place of `.collection-item-fav-track` (the featured-track tagline the full list supersedes), with the container unhidden. Uniform `listHeight` across every card in the grid — that is the C2 decision, and it is what keeps a row of five even. |
| `StoryBadge` (supporters only), `NowPlayingCover` | D · on the art | Into `.collection-item-art-container`, which already has `position: relative`. Pass `supporters` and leave `following` unset. |
| `PlayerBar` | E1 · fixed bar | `width={774}`, centred on the grid — the component centres itself when `fixed`. Reserve the height on `.fan-container`. |

Unhiding `.item-details-container` is the one host style Bandpass overrides, and it pays for
itself twice: the tracks are visible without hovering (which is what was asked), and
`.collection-item-actions` — wishlist · buy now · send as gift — stops being hover-only.
**That row's wishlist item is how an item comes off the wishlist**, so Bandpass adds no toggle
of its own and no item to the row; our cart control lives in the card's flow, where the price
can be read without hovering. The only element we remove is the featured-track tagline, and
only because the list that replaces it contains that track.

The grid grows in place from "view all N items" and from search, so the per-card mount must be
idempotent and driven by an observer, not a one-shot pass.

## Where each value comes from

Everything below is in `docs/FEED_REFERENCE.md` with the exact endpoint shapes.

| Prop | Source |
|---|---|
| `track`, `position`, `playing` | `#pagedata[data-blob].track_list` plus the page's own `Player` / `playerview` globals. Stream URLs are signed and expire — re-fetch before play. |
| `StoryBadge.supporters` | `also_collected_count` on the story entry. |
| `StoryBadge.following` | Intersect `story_collectors[tralbum_key]` against `collection_summary.follows.following`. |
| `TrackCount.count` | Not in the feed payload. Read from the tralbum page or cache it per release; render nothing until known. |
| `FilterRail.orders[].count` | Computed client-side over the loaded story set. |
| `FilterRail.fans` | Group the loaded stories by `fan_id`, rank by count, keep the top 10–20, fold the rest into `otherFans` / `otherCount`. |
| `FilterRail.filters` | `collection_summary.tralbum_lookup` for owned and wishlisted state. |
| `FilterRail.newCount` | Our own seen/played store (below). |
| `WishlistExtras.tracks` | `GET /api/mobile/24/tralbum_details` per item, through the scheduler as each card scrolls into view, cached thirty days. Until it lands, pass the featured track from `tracklists.wishlist` plus `loading`. |
| `WishlistExtras.price`, `track.price` | The same details call. For a name-your-price item `price` **is** the minimum (verified 2026-09-08: `minimum_price` 2.0 = `price` 2.0, `is_set_price: false`); for a set price it is the price. |
| `WishlistExtras.cartState` | `purchased` → owned, `is_preorder` → preorder, `is_purchasable: false` → unpurchasable; otherwise our own cart store. The first three render **no** cart row — Bandcamp's actions row states each of them already, and the collection tab is 1 646 owned items where the duplicate would be on every card. |
| `WishlistExtras.artistUrl` | `band_url` on paging items, or `https://<url_hints.subdomain>.bandcamp.com` on cached ones. `label` is text only — the page hands over no label url. |
| `StoryBadge.supporters` (wishlist) | `also_collected_count`, already on the page. No request. |
| `WishlistToolbar.trackCount` | Summed over the items whose details call has landed; `loadedFor` says how many that is. |

## Removing from the wishlist

Bandcamp's, not ours. The actions row's wishlist item already posts `uncollect_item_cb` and
already reads "in wishlist" / "you own this" correctly, so the only requirement on Bandpass is
to leave it in place and visible. Re-check it is hittable whenever the card's layout changes.

## Buying

Both controls are the same `POST /cart/cb` (form-encoded, `x-requested-with: XMLHttpRequest`),
differing only in what they name:

- **Release** — `item_type` `a`/`t` from `tralbum_type`, `item_id` the tralbum id, `unit_price` the
  details call's `price`.
- **Single track** — `item_type=t`, the track's own id and minimum. Since the track list already
  waits on the details call, per-track prices cost no extra request.

Verified live from the fan page 2026-09-08: the add went through with no crumb, no recaptcha and
no `client_id` (`window.ClientID` is null on this page), and `req=del` removed it. Resync when
`sync_num` disagrees. The cart is server-side, so the count in `<menu-bar>`'s shadow DOM updates
on the next page draw — do not try to write it.

Reordering by anything other than recency means walking `POST /fan_dash_feed_updates`
backwards with `older_than` — 20 stories a call. Do it on an explicit user action,
show progress, and stop at the chosen range. Bandcamp's terms forbid bulk automation
and the site returns 429; never prefetch the whole history in the background.

## State Bandpass has to own

Bandcamp stores none of this, so it lives in `chrome.storage.local`:

- **Seen / played** — what `New only` filters on. Needs a rule for what marks a story
  seen (see the open decisions), keyed by `tralbum_type + tralbum_id`.
- **Filter selection** — order, range, filters, deselected fan ids, `newOnly`.
  Each navigation is a full page load, so this must be restored on mount.
- **Queue** — track ids plus enough metadata to render rows before streams resolve.
- **Cart** — which releases and tracks we added this session, so the controls can show "In cart"
  before a page reload makes Bandcamp's own cart visible.

## Constraints to build against

- The menubar is a Vue app in shadow DOM. Add next to it, never inside it.
- Every navigation re-mounts everything. Keep mount idempotent and cheap.
- POSTs need the crumb: reuse the page's `Crumb` from the main world, or replay it.
- **Bandcamp Enhancement Suite** is a likely co-installed extension (`.bes-drawer`,
  `button.findmusic-floating-button`, `data-bes-preview`). Avoid those names, and expect
  a second floating player to be present.
- Kit components style themselves inline and ship no class names or stylesheet, so
  Bandcamp's 291 KB of CSS cannot reach them and they cannot leak into the page.
  Keep it that way — do not add a stylesheet to the kit.

## Open decisions

1. **What marks a story seen.** Scrolled past, played, or explicit dismissal. Scrolled-past
   is the least work for the user and the easiest to get wrong.
2. **Resetting the baseline.** `New only` degrades without a "Mark all as seen" action.
   The rail footer, beside Reset, is the natural home. Not built.
3. **Where the ranking window ends.** `Fans you follow` is only meaningful over a range
   we have actually fetched. The receipt should say so when the range exceeds what is loaded.
4. **Album track counts.** Worth a per-release cache, or drop `TrackCount` on stories whose
   release has not been visited.
5. **A track whose album is already in the cart.** The per-track control currently offers it
   anyway. Suppressing it needs the cart's contents expanded to track level; the alternative is
   to say so on the row. Not decided.
6. **The collections line is now always visible.** With the details block unhidden,
   Bandcamp's "appears in N collections" sits under every card, restating the supporters chip
   we put on the artwork. Drop the chip, drop nothing, or hide that one line — not decided.
7. **Ordering on the wishlist.** The toolbar renders the chips disabled. Enabling them means
   either sorting only what is loaded, or walking `wishlist_items` to the end first — the same
   trade as the feed's range, and the same scheduler.
