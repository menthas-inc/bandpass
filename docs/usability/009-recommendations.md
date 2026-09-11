# 009 Recommendations, usability scenarios

Run with `/usability-test` on the live feed with the extension loaded, BES installed, logged in as the test fan. Both switches start off.

## S1 · Turn it on and get a first list

**Person:** a fan with 1,600 items who opens the feed daily on a laptop.
**Starts at:** https://bandcamp.com/<fan>/feed, top, rail visible, both recommendation switches off.
**Wants to:** see what fans like them are buying, without reading a manual.
**Done when:** they find the popup's Recommendations switch, turn it on, see the two tabs appear in the rail, open the Recommendations tab (the rail turns moss and Bandcamp's stories give way to our cards or the "Build feed" prompt), press Build feed, and cards with the moss edge fill the column.
**Watch for:** whether the tabs are noticed; whether the colour change reads as "a different feed"; the first thing they press in the tab; whether the header's two lines are read or skipped; whether scrolling to the next twenty feels like the feed's own loading.
**Must not:** switching back to the Feed tab shows Bandcamp's list exactly as before, order and all; the receipt returns; the player keeps its colours in both tabs.

## S2 · Hear, wishlist and buy from a card

**Person:** the same fan, a list generated.
**Starts at:** the feed with the block showing six cards.
**Wants to:** play a card, add it to the wishlist, then add it to the cart.
**Done when:** the Bandpass bar plays the card's track, the heart reflects Bandcamp's own wishlist state, the cart row confirms the add, and "Not for me" on another card removes it with focus landing on the next card.
**Watch for:** confusion between the card's play and Bandcamp's story play below; whether the reason line ("14 fans who own 6 of yours") reads as a reason; whether Undo in the header is found after a "Not for me".
**Must not:** Bandcamp's own play on the first story below still works; buy now on a story still opens the item; the bar's transport still steps through the block as a run.

## S3 · Follow a fan from a row, and Bandcamp's own follow beside it

**Person:** the same fan.
**Starts at:** the block expanded to the fan rows.
**Wants to:** follow one suggested fan, then open their page and confirm.
**Done when:** the row reads "Following" after the press, the fan's page shows Bandcamp's own button as following, and pressing Bandcamp's follow on a feed story's sidebar (`a.follow-fan`) still works and updates.
**Watch for:** whether "owns 23 of yours · 3,918 items" makes the suggestion credible; the failure copy if the follow is refused; whether the row's link opens in the same tab (it should) and the way back.
**Must not:** Bandcamp's own follow control on any story regresses; the menubar's Vue writes to that button are not fought.

## S4 · The pass at work, and the loud stop

**Person:** the same fan with Collect on, a tab left open on the wishlist page.
**Starts at:** the wishlist page, visible, twenty minutes.
**Wants to:** nothing; they are browsing. Then they return to the feed.
**Done when:** the rail row reads "Collecting · N fans" with the job idiom while the pass runs, the popup's line shows it, and after the return the header's "extended N min ago" is fresh. If a rate limit occurs, the rail row and receipt say so with the resume time and the popup shows the event.
**Watch for:** whether the pass ever competes with on-screen cards (chips or track lists waiting); the interval by eye (never faster than five seconds in the network tab); whether the row's progress means anything to the person; whether they find Exploration on the options page from the panel's header link, and whether the cost lines make the levels a real choice.
**Must not:** a page reload caused by Bandcamp's own poll failing; the grids' enrichment starved.

## S5 · Off, and Forget

**Person:** the same fan.
**Starts at:** the feed with a list showing.
**Wants to:** switch Show off, then on again, then Forget everything.
**Done when:** off removes the row, panel and block with the feed exactly as before; on restores the same list without a request; Forget asks inline with the size, then the rail row reads "Off" and Generate says the graph is empty with the control to turn collecting on.
**Watch for:** any Bandpass residue after off (an inline style, a gap above the list); whether the Forget confirmation is understood as permanent; whether the freed size is believed.
**Must not:** Bandcamp's feed, rail-independent, keeps every control; the player keeps playing across the switch.
