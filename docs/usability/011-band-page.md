# 011 The artist and label page, and the heard mark, usability scenarios

Run on `https://robsoulrecordings.bandcamp.com/music` (a label, dark page, 424 releases) and `https://jialing.bandcamp.com/music` (an artist, red page) with the extension loaded and the person signed in.

## S1 · Dig through a label
**Person:** a fan who follows ~90 artists, opening a label's page from an artist name.
**Starts at:** the label's `/music`, top.
**Wants to:** see which of these releases they have heard, and hear one they have not.
**Done when:** heard releases show the chip, a cover press plays an unheard one in the Bandpass bar, the chip appears on it after a few seconds.
**Watch for:** whether the chip reads at 12 px on busy art, dark page; whether the play control is found without a label; track titles legible at 168 px; the loading line, the queue note and "Tracks load when played" past the cap; scroll feel down a 29 000 px page.
**Must not:** the album page opening on a plain cover press; a cmd-press on the cover failing to open the album in a new tab; the title's link changed.

## S2 · Buy from the grid
**Starts at:** an artist's `/music`.
**Wants to:** add one release and one track to the cart without leaving.
**Done when:** "In cart · price" on the row and the track, the cart page shows both lines at the minimum; the release is then removed through Bandcamp's own cart.
**Watch for:** the price picker inside a 168 px column when "Buy at the minimum" is off; the cart row's wrap; the first add on a subdomain (record the answer in the reference).
**Must not:** two posts for one press; a row on an owned release.

## S3 · The album page counts
**Starts at:** a release's own album page on the subdomain, Bandpass idle.
**Wants to:** play it with Bandcamp's own player, then go back to the grid.
**Done when:** after three seconds the chip is on that release's card on the grid, in another tab already open and on a fresh load; the feed's story card for the same release, if any, shows it too.
**Watch for:** a step to the next track with Bandcamp's control, and whether the count leaks across the two audio elements; the playing row's class.
**Must not:** Bandpass's own player starting; any request from the watcher.

## S4 · Mark all as seen draws nothing
**Starts at:** the feed, Unheard filter on.
**Wants to:** press Mark all as seen, then visit the wishlist.
**Done when:** the feed hides the stories as before and no new heard chips appear on the wishlist or the feed.
**Must not:** a chip on a release that was never played.

## S5 · Off means the page back
**Starts at:** the label's `/music` with a card playing.
**Wants to:** switch Bandpass off in the popup.
**Done when:** no Bandpass node, no inline style of ours, the cover a plain link again, audio stopped, the chips gone from the feed and the wishlist in their tabs; on again the grid treated afresh and the chips back.
**Must not:** a dead cover; a leftover position style on `div.art`.
