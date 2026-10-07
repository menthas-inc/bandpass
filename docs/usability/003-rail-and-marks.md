# 003 The rail and the feed marks, usability scenarios

Feature: `docs/specs/003-rail-and-marks/`. Protocol: `docs/usability/README.md`.

## S1 · Find the rail and hide one buyer

**Person:** a fan who follows ~90 artists and opens the feed daily on a 1440 px laptop, extension on, Bandcamp Enhancement Suite installed.
**Starts at:** the feed, top, freshly loaded.
**Wants to:** stop seeing the one fan who bought forty records this week.
**Done when:** they untick that fan under Who bought and their stories vanish at once, no Rebuild needed, and the receipt reads "Filtered".
**Watch for:** whether they look for an Apply button; whether the fan they mean is in the top twenty; whether the receipt appearing above the list moves the page under them.
**Must not:** play, buy now, wishlist and "more…" on any remaining card; the rail must not cover any Bandcamp control at 1440 px with a scrollbar.

## S2 · Rebuild seven days by fans you follow

**Person:** same.
**Starts at:** the feed, rail visible, default selection.
**Wants to:** see the last seven days ordered by what people they follow bought.
**Done when:** they pick Fans you follow and 7d, press Rebuild feed, watch "Scanning · N of 7 days" then "Loading cards · N of M", and the list reorders with the receipt on top and the page scrolled to it.
**Watch for:** whether the page scrolling itself during Loading cards reads as loading or as a bug; how long the whole thing takes (record it); whether "Cancel scan" is understood; whether the Re-rank affordance appears later and what they make of it.
**Must not:** more than one Bandpass request in flight (network panel); the walk continuing while the tab is hidden; any 429 (record the first one with the rate); Bandcamp's page reloading on its own.

## S2b · The other way round (2026-10-07)
**Person:** the same, after S2.
**Starts at:** the reordered list, Supporters chosen.
**Wants to:** see the least supported records first.
**Done when:** pressing Supporters again turns its arrow up and the footer reads "Rebuild feed"; after Rebuild the fewest-supported card leads and the receipt reads "Reordered by fewest supporters first"; a reload comes back in the order's own direction.
**Watch for:** whether a person expects the flip to apply without Rebuild; whether the arrow reads as a control.

## S3 · Bandcamp order, and Bandcamp's own scroll afterwards

**Person:** same, after S2.
**Starts at:** the reordered list.
**Wants to:** get the original feed back, then keep scrolling as before.
**Done when:** Bandcamp order restores the list, scrolling to the bottom loads older stories through Bandcamp's own loader, and play works on a card that was moved and moved back.
**Watch for:** any card whose art, lazy image or play hilite is wrong after the round trip; BES decorations surviving.
**Must not:** infinite scroll dead after a reorder (waypoints); duplicate cards.

## S4 · New only, Mark all as seen, undo

**Person:** same.
**Starts at:** the feed with New only off; they play one track for fifteen seconds through Bandcamp's own player.
**Wants to:** hide what they have already heard, then clear the slate.
**Done when:** New only hides the played story; Mark all as seen empties the list with "0 of N · all seen"; Undo brings it back.
**Watch for:** whether an empty list reads as a bug; whether Undo is found; whether the ten-second threshold feels right when Bandcamp auto-advances.
**Must not:** a story marked seen before ten seconds; seen written for a different account's key space.

## S5 · Off means gone, still

**Person:** same, after a Rebuild.
**Starts at:** the reordered feed.
**Wants to:** switch Bandpass off.
**Done when:** the list is back in Bandcamp's order, rail, receipt and every chip are gone without a reload, and any Rebuild in progress stops.
**Must not:** any `data-bandpass` node left; any request after the switch; Bandcamp's own scroll broken.

## S6 · Keyboard only

**Person:** same, mouse unplugged.
**Starts at:** the feed, focus on the address bar.
**Wants to:** reach the rail, turn on Albums only, and get back to the feed.
**Done when:** the first Tab lands in the rail, Space toggles the filter, the live region announces the count, and Tab continues into Bandcamp's page.
**Must not:** a focus trap; a control that only responds to click.
