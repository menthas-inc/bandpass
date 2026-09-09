# 007 The discover page, usability scenarios

Run on `https://bandcamp.com/discover` with the extension loaded and the person signed in.

## S1 · Five columns, no details column
Open the page. Expect: no right-hand details column, five columns of cards, the art carousel still flipping on hover, Bandcamp's play icon on each card, the genre pills, and under each card the artist line, a track list and a cart row with a price. Must not: the page's filters changed in any way; a card without a price where the results have one.

## S2 · Hear an album through, then the grid
Press the play icon on the first card. Expect: Bandpass's bar appears at the feed's width centred on the grid, without an Album pill; the card shows the pause cover; the queue holds the album's remaining tracks; Next walks the album, then the next card. Press a track row on another card: it plays from that track. Must not: Bandcamp's own player starting; the details column reappearing.

## S3 · Filter, view more
Pick a genre, then press "View more results". Expect: the new cards get the treatment as they land (the first batch within a few seconds, the next batch after the press), old cards gone cleanly. Must not: duplicate hosts; a card whose play does nothing.

## S4 · Buy from the grid
On a priced card press Add to cart; on another press a per-track buy. Expect: "Adding…" then "In cart · price" with the View cart link; the cart page shows the lines at the minimum. Must not: two posts for one press; a post from a card marked owned.

## S5 · Off means the page back
Switch Bandpass off in the popup. Expect: the details column and divider back, Bandcamp's column count, no Bandpass node, no inline style of ours, Bandcamp's play icon working. On again: treated afresh.
