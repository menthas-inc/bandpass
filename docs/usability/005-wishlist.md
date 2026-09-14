# 005 The wishlist and collection grids, usability scenarios

Feature: `docs/specs/005-wishlist/`. Protocol: `docs/usability/README.md`.

## S1 · Hear the wishlist through

**Person:** a fan with sixteen items in the wishlist and 1 646 in the collection, on a 2056 px display, Bandpass on, BES installed.
**Starts at:** `bandcamp.com/<fan>/wishlist`, top, nothing playing.
**Wants to:** press one thing and hear the whole list, in order. (Amended 2026-09-14: the toolbar and Play all left with the design entry that dropped the row; the one thing is the first card's play control, which starts the grid as a run.)
**Done when:** Play all starts the first card's first track, the bar appears 774 px wide under the grid, the playing card's art carries the cover under its supporters chip, its row is marked, the toolbar reads "playing 1 of k", and the next release starts on its own after the last track of the first.
**Watch for:** whether Play all reads as ours; the first-play delay; the cover's size on a 210 px art next to a preorder ribbon; whether the drawer covers cards the person needs.
**Must not:** Bandcamp's own player and Bandpass at once; the grid reflowing when the bar mounts.

## S2 · Buy a track, then a release

**Person:** same.
**Starts at:** the wishlist, a purchasable release loaded with its prices.
**Wants to:** put one track in the cart, then the whole release.
**Done when:** hovering a row shows "+ £1", pressing it reads "In cart" and stays; pressing the release's "Add to cart · £7" reads "Adding…" then "In cart · £7 · view cart"; the other rows stop offering buys; "view cart" opens Bandcamp's cart with both lines; nothing under the row moved.
**Watch for:** the pointer landing on a buy that appeared under it (the dwell); the price versus what Bandcamp's cart shows in the person's currency; a second press doing nothing and whether that reads as broken.
**Must not:** a duplicate cart line; focus lost after a press; the wishlist toggle or buy now in Bandcamp's row moving or dying.

## S3 · The collection tab and back

**Person:** same.
**Starts at:** the wishlist, a run playing.
**Wants to:** look at the collection, scroll a while, come back.
**Done when:** the collection grid gets the treatment as cards come into view, no cart rows anywhere (all owned), the toolbar's counts follow the visible grid, the run keeps playing untouched, and "view all 1 646 items" followed by a fast scroll leaves the page responsive with the background row bounded.
**Watch for:** cards mid-load ("Loading the rest of the tracks…" against "Tracks load when played" after the cap); the "tracks loaded for k of N" readout absent on the big grid; scroll performance after view all.
**Must not:** a frozen tab; hundreds of queued release calls; the run restarting on a tab switch.

## S4 · Keyboard only

**Person:** same, mouse unplugged.
**Starts at:** the wishlist, top.
**Wants to:** reach a card's third track, play it, and add it to the cart.
**Done when:** Tab reaches the toolbar, then a card's rows in order, the focused row scrolls into view inside the 130 px list, Enter plays it, Tab reaches that row's buy, Enter adds it, focus stays on the button now reading "In cart", the live region announced the add.
**Must not:** a focus trap in the list; a control that only exists on hover.

## S5 · Bandcamp's own controls beside ours

**Person:** same.
**Starts at:** a treated card.
**Wants to:** remove the item from the wishlist with Bandcamp's control, and open the collectors list from our chip.
**Done when:** "in wishlist" in Bandcamp's row is visible without hover and removes the item as before; the chip's press opens Bandcamp's collectors list under the card; "buy now" opens the item page.
**Must not:** Bandcamp's row hidden or moved by our block; the collectors control dead.

## S6 · Off means gone, still

**Person:** same, a run playing from the wishlist.
**Starts at:** the wishlist.
**Wants to:** switch Bandpass off, then on.
**Done when:** the toolbar, blocks, chips and cover are gone, the tagline and the collections line are back, the actions row is hover-only again, Bandcamp's play on the art works on the first click, audio stopped; back on, everything returns with the lists from the cache and "In cart" from the session.
**Must not:** a leftover `data-bandpass` node or inline style; a second player.
