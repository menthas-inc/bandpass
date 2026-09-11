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
**Starts at:** the Recommendations tab with twenty cards drawn.
**Wants to:** play a card, wishlist it, add a track to the cart, then press Next in the bar.
**Done when:** the card's play control flips at the press and the Bandpass bar plays the card's first track; wishlist on the card reads "in wishlist" and the bar's heart follows; a track recommendation's "Add track" (or an album's per-track control in its list) confirms the add; Next moves to the next card down the feed and that card's control reads Pause; "Not for me" removes a card with focus landing on the next card and Undo in the rail's row.
**Watch for:** whether the card reads as Bandcamp's own with the moss edge the only tell; whether "117 fans who own 122 of yours" reads as a reason; whether the supporter thumbs and the band's photo arrive within a minute; whether buy now is understood as Bandcamp's own link.
**Must not:** Bandcamp's own feed, back in the Feed tab, keeps its play and buy now; the bar's transport steps through the recommendations as a run.

## S3 · Follow a fan from a row, and Bandcamp's own follow beside it

**Person:** the same fan.
**Starts at:** the Recommendations tab, a person card in view (after every fourth release).
**Wants to:** follow one suggested fan from the card, play their purchases, then open their page and confirm.
**Done when:** Follow on the card reads "Following" after the press, the fan's page shows Bandcamp's own button as following, Play queues their known purchases as a run (the bar steps through them), and Follow under a release card's band photo follows the band the way the feed's sidebar link does.
**Watch for:** whether "owns 23 of yours · 3,918 items" makes the suggestion credible; the failure copy if the follow is refused; whether the person's photo is there (it arrives once a list has carried it).
**Must not:** Bandcamp's own follow control on any story in the Feed tab regresses; the menubar's Vue writes to that button are not fought.

## S4 · The pass at work, and the loud stop

**Person:** the same fan with Collect on, a tab left open on the wishlist page.
**Starts at:** the wishlist page, visible, twenty minutes.
**Wants to:** nothing; they are browsing. Then they return to the feed.
**Done when:** the rail row reads "Collecting · N fans" with the job idiom while the pass runs, the popup's line shows it, and after the return the header's "extended N min ago" is fresh. If a rate limit occurs, the rail row and receipt say so with the resume time and the popup shows the event.
**Watch for:** whether the pass ever competes with on-screen cards (chips or track lists waiting); the interval by eye (never faster than five seconds in the network tab); whether the row's progress means anything to the person; whether they find Exploration on the options page from the panel's header link, and whether the cost lines make the levels a real choice.
**Must not:** a page reload caused by Bandcamp's own poll failing; the grids' enrichment starved.

## S5 · Off, and Forget

**Person:** the same fan.
**Starts at:** the Recommendations tab with a feed showing.
**Wants to:** switch Recommendations off in the popup, then on again, then Forget everything.
**Done when:** off removes the tabs, the receipt line and our feed with Bandcamp's list and heading exactly as before; on brings the tabs back and the same feed without a request; Forget (offered only while the switch has been on) asks inline with the size, frees it (the buyer lists included), turns the switch off and leaves the tab reading that there is nothing to recommend yet.
**Watch for:** any Bandpass residue after off (an inline style, a gap above the list, the heading still hidden); whether the Forget confirmation is understood as permanent; whether the freed size is believed.
**Must not:** Bandcamp's feed, rail-independent, keeps every control; the player keeps playing across the switch.
