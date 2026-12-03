# 027 Like this: a list a request, usability scenarios

One pass a slice: S5 with slice 0, S1 and S2 with A, S3 with B. Slice C (the second engine) gets its scenario with
its impl-spec. The phone is checked by hand on the device.

## S1 · Three lists at once

**Person:** a fan connected to the Bandpass server, digging on a laptop.
**Starts at:** https://bandcamp.com/<fan>/feed, the Feed tab.
**Wants to:** open "more like this" from three different cards and flip between them.
**Done when:** three browser tabs each show their own list under their own heading; reloading one asks again and draws the same seed; none changes another.
**Watch for:** the wait on each open and on a reload; whether a Back that redraws at once and a later one that asks again read as inconsistent; whether the heading arriving with the answer (not before) reads as slow.
**Must not:** Bandcamp's feed comes back whole on the Feed tab in each; a reload calls Bandcamp for nothing but the cards.

## S2 · Come back to one from yesterday

**Person:** the same fan, the next day.
**Starts at:** the feed's Like this tab with no seed.
**Wants to:** reopen the list they liked yesterday, then clear the history.
**Done when:** the column shows the recent requests with title, artist and when; a row opens that list in a new tab and it is asked again; "Recent: 12 · Clear" empties the view, and Undo brings it back.
**Watch for:** whether a row opening a new tab is expected or grating; whether "5 h ago" beside "Built on the server, 2 Dec" reads as two clocks; whether the view is found at all without a seed chosen; what they expect Reset on a list to do.
**Must not:** the paste field still works above it; nothing of the history is shown on the Feed or For you tab.

## S3 · The same list, three orders

**Person:** the same fan, with a list open from an album they know well.
**Starts at:** that list, List order.
**Wants to:** hear whether Blended or Your taste gives a better first ten than the list's own order.
**Done when:** each order re-orders the list without the column blanking, the scored count is said, and a play from each plays.
**Watch for:** whether "Blended" is understood before pressing; whether the mark moving only when the list re-orders reads as honest or as lag; whether Blended having no reverse is noticed; whether the first page changes enough to be worth three choices.
**Must not:** the engine is not asked again by an order press (no "Finding similar…"); the Feed tab's own orders are untouched.

## S4 · A thin seed opened from a link

**Person:** the same fan, reopening a list for a release the server barely knows.
**Starts at:** a recent row for that release.
**Wants to:** see the list.
**Done when:** the list says the release is new to Bandpass and offers Read who bought it; nothing is read from Bandcamp until that press; after it the list arrives.
**Watch for:** whether the button is understood; whether the person wonders why it did not just do it.
**Must not:** the load makes no Bandcamp call for the list.

## S5 · Not connected, and after the removal

**Person:** a fan with no token; then the same fan connected, after slice 0's update.
**Starts at:** the feed, then a band page and a wishlist.
**Wants to:** use the pages as before.
**Done when:** not connected, there is no Like this tab and no More like this on any card, and nothing else on the cards moved; connected, Like this works with no "Use this browser instead" anywhere, the popup shows no collection pass, and the options page's play metrics still list every earlier play.
**Watch for:** whether the missing link leaves a gap in a card; whether anything still mentions building or collecting; the tab row flickering on load.
**Must not:** the heard marks and the play counts from before the update are all still there; cards still show their tracks and supporters.
