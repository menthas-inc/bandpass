# 005 The wishlist and collection grids, feature spec

Status: draft 2026-09-09, for review. Product-level; the how is in `impl-spec.md`. Design: treatment 2C, `kit/wishlist-overview.html`, `kit/WishlistExtras`, `kit/WishlistToolbar`; research: `research/wishlist/`; the person's decisions: `research/wishlist/PLACEMENT_OPTIONS.md` and the clarifications below.

## Why

The wishlist is the list of things the person meant to come back to, and Bandcamp's page for it is a grid of covers: one featured track behind a hover play widget, the buy and wishlist controls hidden until the pointer lands, the track list a page away, the supporters count a line that appears on hover. The person wants to hear the whole list in order, see every release's tracks in place, buy a track or a release in one press at the minimum price, know how many people have each item, and get to the artist. The collection tab is the same grid with 1 646 items the person already owns; everything but buying applies there too.

## What

1. **Where.** The fan page's **wishlist** and **collection** tabs (`bandcamp.com/<fan>/wishlist`, `bandcamp.com/<fan>`), the person's own page only, including the search results grid on those tabs. Not the hidden, playlists, followers or following tabs.
2. **Every card expanded** (`WishlistExtras`, inside Bandcamp's own details block, which is unhidden so nothing waits on hover): the artist as a link to the artist's page (new tab), "on <label>" when the release has one, the release's track list at a uniform height across every card (a 130 px list that scrolls inside), each row a track number, title and duration, the playing row marked. Until the release is known the list shows the featured track and "Loading the rest of the tracks…"; the release is fetched once per card as it comes into view, through the background queue, and kept for thirty days.
3. **The player is the feed's.** The same bar, drawers, popup, offscreen audio and record, the bar a fifth wider than the feed's story column (774 px) centred under the grid. Play on a card's art or on a track row plays through Bandpass; Bandcamp's own player is paused. The run is the grid in reading order, top left to bottom right, **through every track of every release** (unlike the feed, where a card is one track: the person asked for the whole wishlist to play through). Pressing a track row starts the run at that track. The playing card's art carries a cover with pause/play; the bar's Album drawer lists the release as on the feed.
4. **The toolbar** (`WishlistToolbar`) in the row between the tabs and the grid: **Play all** (Pause all while the run plays) starting at the first card, and the counts: "N items · M tracks", "playing i of M" while playing, "tracks loaded for k of N". No order chips yet: the design draws them disabled as a promise; the person chose to leave them out until ordering works here.
5. **Buying.** Under each card's track list, a cart row: "Add to cart · $7" (the minimum price, "free" at zero), "Adding…" while it goes, "In cart · $7" after. On hover, a track row's duration gives way to "+ $1" for that track alone, "In cart" once added. Both add to Bandcamp's own cart at the minimum through the page's own call; the cart is Bandcamp's, so the total appears on Bandcamp's cart page. Items the person owns show "You own this" and no cart row; preorders show "Pre-order · on Bandcamp" (a link); unpurchasable items "Not for sale · on Bandcamp". Once a release is in the cart its track rows offer no per-track buy. What was added is remembered locally for a day so a navigation keeps "In cart".
6. **Supporters on the art.** A bare ink chip on the art's top edge with the item's supporters count (the page has it; no request). Bandcamp's own "appears in N collections" line under the card is hidden, the one host line Bandpass hides, restored on switch-off.
7. **Bandcamp's own controls stay.** The details block's row (wishlist / in wishlist / you own this · buy now · send as gift) is left in place and always visible now; removing an item from the wishlist is Bandcamp's control, not ours. The featured-track tagline is the one line our list replaces, kept aside and put back on switch-off.
8. **The grid grows.** "View all N items" and a search refill or extend the grid in place; every card that appears gets the same treatment, once.

Not in this spec: ordering and filters on these grids (the toolbar's chips), the hidden and playlists tabs, other fans' pages, reconciling with Bandcamp's server-side cart (what Bandcamp's cart already holds before Bandpass added anything), gifting, a wishlist toggle of our own.

## Acceptance criteria

Where and what:

- **AC-1** On the person's own fan page, the wishlist and collection tabs and their search grids get the treatment; nothing mounts on another fan's page, on the other tabs, or on any other bandcamp.com page (the feed keeps its own). The page loads and works as before with Bandpass off.
- **AC-2** Every card gets, inside Bandcamp's details block: the artist link (the item's band url, or the subdomain from the page's own hints, opening in a new tab), the label as text when known, the track list at the grid's uniform height, the cart row per AC-9. The details block is visible without hover. The featured-track tagline is removed from the flow and Bandcamp's actions row is untouched and hittable.
- **AC-3** Tracks come from the release call, one per card, asked through the background queue when the card is in view (priority 1) and never for cards that have not been seen (the collection tab has 1 646), cached thirty days; the card shows the featured track and a loading line until then, and the list, prices and count when it lands. A release that fails shape or fetch leaves the featured track and no loading line after the retries.
- **AC-4** The supporters chip on the art shows `also_collected_count` at once, with no request; Bandcamp's "appears in N collections" line is hidden while Bandpass is on and visible again when off.

The player:

- **AC-5** The bar, drawers, popup and record are 004's; the bar's host is 774 px centred on the grid, re-measured on resize; the spacer keeps the last row reachable. Playback started here continues across navigation exactly as on the feed.
- **AC-6** A click on a card's art play control or on a track row is taken in the capture phase, Bandcamp's handler never runs, Bandcamp's audio is paused, and the run is built from the grid's cards in DOM order with every release expanded to all its tracks when reached; the run's cursor is the pressed card and the start track the pressed row (the featured track from the art). Pressing the playing row or art toggles pause and resume. The listener is removed on switch-off and Bandcamp's play works on the first click after.
- **AC-7** When a track ends, the next explicitly queued track plays, else the next track of the same release, else the first track of the next card; the end of the grid is the end. "Play all" starts the run at the first card; while the run plays it reads "Pause all" and pauses.
- **AC-8** The playing card's art carries the cover (pause while playing, play when paused; pressing it toggles), its track row is marked, and the toolbar reads "playing i of M" where M is the tracks known so far.

Buying:

- **AC-9** The cart row's state comes from the item: owned → "You own this" and nothing else; preorder → "Pre-order" with an "on Bandcamp" link; not purchasable → "Not for sale" with the link; otherwise "Add to cart · <minimum>" where the minimum is the release call's price and "free" at zero; until the release call lands the row is absent.
- **AC-10** Pressing "Add to cart" posts Bandcamp's own cart call once with the release's type, id, band and the minimum as the unit price and quantity one; the row reads "Adding…" then "In cart · <price>"; a failure returns the row to "Add to cart" with a word. A second press on an in-cart release does nothing. What was added is remembered per fan, locally, for 24 hours; the row reads "In cart" on the next load within that window.
- **AC-11** Hovering a track row replaces its duration with "+ <track minimum>"; pressing adds that track alone and the row holds "In cart"; a track already owned shows "Owned"; when the release is in the cart no track offers a buy. Keyboard: the buy control is reachable by Tab on the row and reads the same.

Toolbar and counts:

- **AC-12** The toolbar mounts once above the grid, the grid's width: Play all, "N items · M tracks" (M summed over the releases known), "tracks loaded for k of N". It carries the Bandpass mark. No order chips.

Gates:

- **AC-13** Switch-off removes the toolbar, every card's block, chip and cover, restores the details block's hover behaviour, the featured-track tagline and the collections line, removes the listeners, and stops the player as on the feed; the release cache and the cart memory stay.
- **AC-14** Every new selector and call lives in `src/host/` with a fixture from the wishlist capture; the cart call is the 004 adapter; nothing new in storage carries a URL, a token, a name or a title beyond what the release cache already keeps; the manifest is unchanged.
- **AC-15** The content script stays under its size line with the two new kit components; the feed's tests pass unchanged.

## The switch-off story

Off: the toolbar, the blocks, the chips and the covers go; the details block is hidden again the way Bandcamp's stylesheet has it; the tagline and the collections line are back; the art's play control is Bandcamp's; audio stops as 004 says. On: everything returns, releases from the cache, "In cart" from the day's memory.

## Out of scope

Ordering and filters on these grids, the hidden and playlists tabs, other fans' pages, gifting, a wishlist toggle of our own, reading Bandcamp's cart back, removing from the cart, checkout.

## Decided at clarification (2026-09-08 and 2026-09-09)

- Wishlist and collection tabs; C2 uniform track lists with an inner scroll; add to cart under the card, always visible, with the price, zero adds at zero; the bar at the feed's 774 px centred on the grid; a toolbar row with Play all and the counts.
- Chip on the art only; Bandcamp's collections line hidden.
- Order chips left out until ordering is built here (the design draws them disabled).
- Per-track buys hide when the release is in the cart.
- The whole wishlist plays through: every track of every release, in grid order (the feed stays one track per card).
- The live cart probe ran with the person's leave: no client id, no recaptcha, add and remove both 200.

## Open, needing a call before the work it touches

None.
