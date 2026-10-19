# 014 What the research recommends, usability scenarios

Run with `/usability-test 014-research-rankers` on the live feed, the extension loaded, Recommendations on, a graph built (Normal or above). Read-only on the account: never press a cart, wishlist or follow control for real.

## S1 · An album starts where the fans start

**Starts at:** the Recommendations tab, What Albums, Build feed pressed.
**Done when:** pressing play on several multi-track album cards starts some on a track other than 1; the playing row lights in the card's track list and is in view without scrolling; a screen reader hears "Starting on track N"; pressing a row plays that row; a card whose tracks are all owned starts on its featured track.
**Watch for:** a person reading a non-first start as a bug; the lit row hidden below the list's fold; the announcement doubling the player's own.

## S2 · New to me under Albums

**Starts at:** the same feed, then the rail's New to me chip.
**Done when:** the list changes rather than only shrinking (new cards appear), every card is by a band the person has never bought, wished or followed; the chip's count equals the cards drawn; turning it off restores the Albums list; with Labels chosen and rebuilt, the chip filters the label list as before.
**Watch for:** the swap read as breakage; a count that does not match what is drawn; Unheard, Purchasable and Albums only counts drifting from what they would keep.

## S3 · An empty New to me

**Starts at:** a small graph, or a person who owns most of what the walk reaches.
**Done when:** New to me on draws "Nothing new to recommend…" with the usual guidance, and the chip reads 0.
**Watch for:** a blank feed with no words.

## S4 · The random card

**Starts at:** the Albums feed, the first three pages of twenty.
**Done when:** the person cannot point to the randomised card in a page (the Build log in storage says where it is); its reason line reads true; Not for me on it works like any other.
**Watch for:** a card that looks off-topic in its page.

## S5 · Bandcamp's own feed and the switch

**Starts at:** the Feed tab, then Recommendations switched off in the popup mid-session.
**Done when:** Bandcamp's story list, its play buttons and its own featured tracks behave exactly as before (they never take the lead-track rule); with the switch off nothing of the tab remains and no impressions are logged (`metrics:imp:<fanId>` does not grow).
**Watch for:** a Bandcamp card starting on an unexpected track.
