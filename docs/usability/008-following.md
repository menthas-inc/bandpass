# 008 New releases from the artists and labels you follow, usability scenarios

Run on `https://bandcamp.com/<fan>/following/artists_and_labels` with the extension loaded and the person signed in. The tester's tab is hidden, so a screenshot must front it before the pass runs.

## S1 · The first Look up
**Person:** a fan following about a thousand artists and labels who wants to know what they missed this month.
**Starts at:** the artists and labels sub-tab, nothing pressed.
**Wants to:** see who released something in the last 14 days.
**Done when:** rows with release cards are on screen and the state line reads "Checked N of 1 035 …" with a Cancel.
**Watch for:** whether the resting line's cost ("about two hours the first time") is read before the press; the time to the first row; whether the person understands the rows are arriving in the order checked, not sorted; the "Sort now" discovery; the Paused line at the budget stop and whether the person waits or leaves.
**Must not:** any request before the press; Bandcamp's tab strip or sub-tabs stop switching; the page scroll jumps as rows arrive.

## S2 · Hear, buy, wishlist from a row
**Starts at:** a page with results, a pass finished or cancelled.
**Wants to:** hear an artist's new album, buy one track, wishlist another release.
**Done when:** the bar plays the album from track 1 with the rest queued, one track is "In cart · price", one card shows wishlisted.
**Watch for:** the art click (does it play or navigate); the per-track buy fill; the wishlist control's pending state; whether "You own this" reads as a state and not a button.
**Must not:** two posts for one press; a post from an owned card; Bandcamp's own player starting.

## S3 · Change the range and the order
**Starts at:** results on screen, 14 days.
**Wants to:** widen to 60 days and sort by most releases.
**Done when:** rows re-filter and re-sort at once with no state-line change to "Checking".
**Watch for:** the network panel (no request), the playing card staying where it is and still highlighted, the "60 days needs N artists rechecked" line when the cache is narrower.
**Must not:** a request on the range change; the run rebuilt.

## S4 · Bandcamp's own grid and its follow buttons
**Starts at:** results on screen.
**Wants to:** unfollow one label from Bandcamp's grid.
**Done when:** the Show control brings the grid back in place, the label's Following button toggles, and "view all" pages more cards.
**Watch for:** whether the Show control is found; the scroll position after the swap; the results reachable again after.
**Must not:** a follow button unresponsive; the grid shown in a different place than before Bandpass.

## S5 · Off in the middle of a pass
**Starts at:** a pass running ("Checked 120 of 1 035").
**Wants to:** switch Bandpass off from the popup, then on again.
**Done when:** off: no Bandpass node, no inline style of ours, the grid back, no further request within a minute; on: the block returns with the partial line ("Checked 120 of 1 035 · … · Look up again to continue") and no request until Look up is pressed.
**Must not:** a request after off; the pass restarting on its own.

## S6 · Keyboard through three rows
**Starts at:** results on screen, focus on the range chips.
**Wants to:** reach the third artist's second card and play it, by keyboard.
**Done when:** the card plays and focus is visibly on its play.
**Watch for:** the Tab count; the "Skip to the next artist" link; arrows across the strip; the screen reader's announcements during a running pass (the counter must not be read every second).
**Must not:** focus trapped in a track list; the progress counter in the live region.
