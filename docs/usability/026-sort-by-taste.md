# 026 Sort by your taste, usability scenarios

One pass a slice: S1 and S5 with slice A, S2 with B, S3 and S4 with C. The phone (slice D) is checked by hand on the
device, by the person.

## S1 · Sort another fan's collection by my taste

**Person:** a fan connected to the Bandpass server, with a few hundred purchases, looking at a stranger's collection.
**Starts at:** https://bandcamp.com/<another fan>, the collection tab, purchase order, nothing filtered.
**Wants to:** see what in this collection is closest to what they like, without reading 1,200 covers.
**Done when:** Your taste is the chosen order, the heading says how many of the collection were scored, and pressing it again puts the furthest first.
**Watch for:** whether "Your taste" is found where Your scenes was; whether the mark moving only once the grid is sorted reads as slow or as honest; whether "N of M scored" is understood; what they make of unscored albums at the end.
**Must not:** Bandcamp's own grid comes back exactly on "Show Bandcamp's grid"; a card's play, heart and cart work in taste order.

## S2 · The feed by my taste

**Person:** the same fan, on their own feed at the 7-day range.
**Starts at:** https://bandcamp.com/<fan>/feed, Newest first.
**Wants to:** hear the releases of the week that fit them first.
**Done when:** Your taste is chosen in the rail, Rebuild feed is pressed, the receipt says "by your taste", and the first cards play.
**Watch for:** whether choosing the order without Rebuild feed reads as broken; the share of cards scored (AC-12's number, written into the log); whether the unscored tail of new releases reads as a second, unsorted feed; whether Fans like you is missed once it is gone.
**Must not:** Bandcamp's infinite scroll still appends; the feed returns to Bandcamp's order when the rail's order is put back and rebuilt.

## S3 · A wishlist and a discover page by my taste

**Person:** the same fan.
**Starts at:** their own wishlist tab, then https://bandcamp.com/discover with a genre chosen.
**Wants to:** decide what to buy next from the wishlist; then skim a genre for what fits.
**Done when:** on the wishlist the row offers to read all of it, then shows it sorted in Bandpass's grid with the count scored, and Show Bandcamp's grid puts Bandcamp's back; on discover Your taste is chosen, "View more results" sorts the next sixty in, and changing Bandcamp's genre puts the row back on Bandcamp's order.
**Watch for:** whether the discover row is mistaken for Bandcamp's own sort menu; cards jumping when a batch is sorted in; with the keyboard, whether Tab moving in Bandcamp's order while the eye follows ours reads as broken (the gate on discover: if it does, it does not ship this way); lazy art that never loads on a moved card.
**Must not:** Bandcamp's wishlist search, its "view all", discover's own filters and its "View more results" all work as before, sorted or not.

## S4 · Like this, list order against my taste

**Person:** the same fan, with a Like this list open from an album they know well.
**Starts at:** the feed's Like this tab with a list drawn.
**Wants to:** compare the list as the engine ordered it with the same list by their taste.
**Done when:** the rail's Order group offers List order and Your taste, each press re-orders the same cards, and a play from the sorted list plays.
**Watch for:** whether the two orders feel different enough to be worth the switch; whether the Order group appearing only on this tab is noticed or confusing.
**Must not:** For you offers no order; the Feed tab's orders are unchanged by a press here.

## S5 · Off, away and not connected

**Person:** a fan whose token was removed on the options page; then the same fan connected, with the server unreachable; then with Recommendations off.
**Starts at:** another fan's collection tab.
**Wants to:** use the page as before.
**Done when:** not connected, a press on Your taste changes nothing and the row says it needs the Bandpass server; with the server away the row says it did not answer, with Try again, and the grid keeps its order; with Recommendations off the order is not offered; with Bandpass off the row is gone.
**Watch for:** whether the not-connected line says where to go; whether a stored Your taste choice silently drawing purchase order confuses (on another fan's collection it is now drawn so until pressed, the owner's decision of 2026-12-03: not a question for the pass).
**Must not:** nothing is asked of the server while not connected; no overlay or half-sorted grid is left behind by a failure.
