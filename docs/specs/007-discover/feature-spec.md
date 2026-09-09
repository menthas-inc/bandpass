# 007 The discover page, feature spec

Status: agreed with the person 2026-09-09 (no design round: the treatment is the wishlist's, `kit/WishlistExtras`, `kit/FeedMarks`, `kit/PlayerBar`); research `research/discover/DISCOVER_REFERENCE.md`. Product-level; the how is in `impl-spec.md`.

## Why

Discover is where the person finds what they do not know yet. Bandcamp's page gives a grid of covers with a featured track behind a play control, a details column on the right that the person never uses, four columns of cards in a page that has room for five, and no way to hear an album through or buy without leaving. The wishlist treatment answers all of that already; this brings it to discover with the page's own filters left exactly as they are.

## What

1. **Where.** `https://bandcamp.com/discover` and every filter state under it (`/discover/<genre>…` with its query). Nothing on any other page changes.
2. **The details column goes.** The right-hand "focused result" column and its divider are hidden; the results grid takes the whole width.
3. **Five columns.** The card grid shows five columns whenever it is at least 1250 px wide; narrower, Bandcamp's own count. Cards and art scale with the column.
4. **The cards keep what is theirs.** The art carousel still flips through the cover and the package photos on hover; Bandcamp's round play icon stays on the art at rest; the title still opens the album in a new tab; the genre pill stays. Filters, sort, location, time and "View more results" work as before, and every card that arrives, by filter or by "View more", gets the treatment as it lands.
5. **Every card expanded**, as on the wishlist: under the card's title block, the artist line, the release's track list at the wishlist's height with a play and a buy per track, "Loading the rest of the tracks…" until the release is known, and a cart row with the release's price at the minimum. Owned releases (the results say so) get no cart row and no buys; preorders get no cart row but their released tracks' buys; free and name-your-price releases add at zero. No supporters chip: the page has no count.
6. **Play.** Bandcamp's play icon and a click on the art play the release in the Bandpass player from its first track, with the rest of the album queued and the run being the treated cards in grid order, top left to bottom right, as on the wishlist. While a card plays, Bandpass's cover with the pause glyph sits on its art; when it stops, Bandcamp's icon is back. A track row plays that track; a queued track pressed jumps the queue. The bar is the wishlist's: at the feed's width, centred on the grid, without an Album pill.
7. **Buy.** The cart row and the per-track buys go through the shared cart flow.
8. **Off.** Bandpass off restores the page exactly: the details column and divider back, the page's own column count, no Bandpass node, no inline style of ours.

## Acceptance criteria

- **AC-1** On `/discover` and its filter states, with Bandpass on, the focused-result column and the divider are hidden and the results grid spans the container; on any other bandcamp.com page nothing of this mounts.
- **AC-2** The card grid has five columns when its width is 1250 px or more and Bandcamp's own count below; the rule follows a window resize.
- **AC-3** Each card of the results grid gets the extras block under its title block and the art host on its art; cards appended by "View more results" or replaced by a filter change are treated as they land; a card that leaves is cleaned up.
- **AC-4** Card data comes from the page's own results call, asked once per page of results Bandcamp shows (the first page on load, one per "View more", one per filter state), joined to cards by item id; a card without a result is left as Bandcamp drew it (no takeover, no extras).
- **AC-5** The extras show the artist, the track list (the featured track from the results until the release call lands, then the whole list), a per-track buy where the track is sold on its own, and a cart row with the release's minimum in its currency from the results, in major units; owned: no row and no buys; preorder: no row, released tracks' buys; a name-your-price release at zero reads "free".
- **AC-6** A trusted click on Bandcamp's play control or on the art of a treated card plays the release from its first track in the Bandpass player with the album's remaining tracks queued and a run of the treated cards in grid order; Bandcamp's own player does not start; the card shows the playing cover; the art's hover carousel keeps working.
- **AC-7** A track row press plays that track; a queued track pressed jumps the queue; Next walks the album then the grid; the bar mounts at the feed's width centred on the grid with no Album pill.
- **AC-8** Add to cart and the per-track buys post through the shared cart flow at the price from the results (or the release call for tracks), once per press, "In cart" after.
- **AC-9** No Bandcamp request Bandpass makes here is unpaced: the results call is one per page of results the page itself shows (a person's action); release calls go through the enrichment dwell, cap and scheduler as on the grids; play is one release call per release reached.
- **AC-10** Switched off: every Bandpass node is gone, every inline style of ours is removed (the column, the divider, the grid template, the art container's position), and the page's own play control works again.
- **AC-11** Storage: nothing new; the release cache and the cart memory as on the grids; no url, no stream, no name from the results reaches storage beyond what the release cache already holds.
- **AC-12** When the results call fails or its shape changes, the cards stay as Bandcamp drew them and nothing else breaks; the failure is logged by kind only.

## The switch-off story

Off in the popup: the wiring stops, the column and divider styles are restored to what they were, the grid template too, hosts removed, the bar unmounted; Bandcamp's own play and the details column work again. On again: the page is re-read and treated afresh.

## Out of scope

- A toolbar row above the grid (the person: no).
- A supporters chip (the page carries no count).
- Wishlist and follow from the card (Bandcamp's own controls live in the details column, which is hidden; the results carry `is_wishlisted`, which the cards may show later).
- Merch-only result cards (category filters that show t-shirts and the like): untouched.
- Any change to the filters.

## Decided with the person (2026-09-09)

Cover with the pause glyph on the playing card; no toolbar row; art click plays; five columns when the grid is at least 1250 px wide, else the page's count.
