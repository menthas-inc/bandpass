# 004 The player, usability scenarios

Feature: `docs/specs/004-player/`. Protocol: `docs/usability/README.md`.

## S1 · Press play on a card

**Person:** a fan who follows ~90 artists and opens the feed daily on a 2056 px display, Bandpass on, BES installed.
**Starts at:** the feed, top, nothing playing.
**Wants to:** hear the track on the second card.
**Done when:** the bar appears at the bottom with that track playing, the card carries the now-playing mark, Bandcamp's own player did not start, and the rail's footer is still reachable above the bar.
**Watch for:** whether pressing Bandcamp's play icon and getting a Bandpass bar reads as one thing; a second press (pause? or nothing?); the first-play delay while the stream is fetched and whether the fetching state shows.
**Must not:** two players at once; the story list moving when the bar mounts.

## S2 · Let it run, then queue

**Person:** same.
**Starts at:** S1 playing, feed reordered by Bought by fans you follow.
**Wants to:** let it play through, then push one card to the front.
**Done when:** the next track starts on its own in the reordered order and the live region announces it; pressing Queue on a card lower down plays it next; the Queue pill shows the count; the drawer lists it.
**Watch for:** an album card reached by the run (does it play through the release, does the Album pill light up); the end of the feed ("End of the feed", next disabled).
**Must not:** more than one Bandpass request in flight while the run fetches; a stream URL anywhere in the popup or the page.

## S3 · Leave and come back, close and reopen

**Person:** same.
**Starts at:** playing on the feed.
**Wants to:** open an artist page from a card, browse, come back; later quit Chrome and reopen.
**Done when:** music keeps playing on the artist page with the popup showing it and pausing it; back on the feed the bar shows the same track and position; after a restart the bar is restored paused and play resumes after a stream fetch.
**Watch for:** pressing Bandcamp's play on the artist page (Bandpass should pause); the popup's copy when no feed tab is open.
**Must not:** Bandcamp's own player and Bandpass playing at once.

## S4 · Wishlist from the bar

**Person:** same.
**Starts at:** playing a track not in the wishlist.
**Wants to:** wishlist it without leaving the feed.
**Done when:** the heart goes pending then filled, the card's own wishlist control reads "in wishlist", and after a rail Rebuild with "Not in my collection" the card is hidden.
**Watch for:** the crumb round trip's delay; pressing again to remove.
**Must not:** a page reload; the card's control left contradicting the heart.

## S5 · Drawers and keyboard

**Person:** same, mouse unplugged after opening the Album drawer.
**Starts at:** an album playing.
**Wants to:** pick another track from the album with the keyboard and close the drawer.
**Done when:** focus lands in the drawer when it opens, arrow/tab reach the rows, Enter plays, Escape closes and returns focus to the pill; the scrubber shows focus and arrows seek.
**Must not:** a focus trap; a row that only responds to a mouse.

## S6 · Off means gone, still

**Person:** same, playing.
**Starts at:** the feed with the bar, a queue, and a card queued.
**Wants to:** switch Bandpass off, then on.
**Done when:** audio stops, the bar, spacer, marks and Queue controls are gone, Bandcamp's play on a card works on the first click and plays through Bandcamp's player; back on, the bar returns paused where it was.
**Must not:** a leftover `data-bandpass` node; a leftover offscreen document; media metadata left on the OS widget.

## S7 · Follow the artist from the bar (added 2026-09-08)

**Person:** same.
**Starts at:** playing a track by an artist the person does not follow.
**Wants to:** follow them without leaving the feed, then undo it.
**Done when:** the pill goes pending then reads "Following" and is pressed; the artist's page shows them followed; pressing again reads "Follow" again; the album drawer's button agrees throughout.
**Watch for:** the crumb round trip's delay; an artist already followed reading "Following" on the first load.
**Must not:** a page reload; a state that contradicts Bandcamp's own page.

## S8 · Play from the sidebar (added 2026-09-08)

**Person:** same.
**Starts at:** the feed, nothing playing, four tiles under "New releases from artists you follow".
**Wants to:** hear the second tile, then the rest of them.
**Done when:** the bar shows the tile's track with its art, the tile's art carries the playing cover, Next moves to the third tile, and after "show more" a press on a newly shown tile runs through the shown ones; Preview on a tile plays it and opens the album drawer, no iframe.
**Watch for:** the cover's fit on the 135 px art; a tile whose release has one track (no drawer on Preview).
**Must not:** Bandcamp's embedded player appearing; two players at once; the tile's remove control or buy now taken.
