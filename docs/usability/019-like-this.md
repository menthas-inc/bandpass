# 019 Like this, usability scenarios

Run with `/usability-test 019`, the development build loaded, Recommendations on, Bandcamp Enhancement Suite installed. Rail visible: window at least 1,540 px wide, and once at 1,423 to 1,539 px (the 216 px rail).

## S1 · Music like an album from a friend's link

**Person:** a fan with ~1,600 items who follows ~90 artists and digs on the feed most evenings on a laptop.
**Starts at:** https://bandcamp.com/<fan>/feed, Feed tab, nothing playing; a release link copied from another tab (one the person does not own).
**Wants to:** "Give it this album and listen through things like it."
**Done when:** the Like this tab shows the seed line naming the right album, at least one page of cards, and a card plays from its lead track with the album's rest queued before the next card.
**Watch for:** whether the third tab is found without help; whether the field reads as a field; the seed line read as confirmation; the cold read's count and how long it feels; the deep-blue edge beside Bandcamp's blue buy now and tag links: does the card still read as Bandpass's?
**Must not:** Bandcamp's own story list come back hidden on Feed; a Bandcamp link on a card stop working.

## S2 · Keys while typing, keys while listening

**Person:** the same fan, a track playing from the Recs tab.
**Starts at:** the Like this tab, field empty, music playing.
**Wants to:** "Paste a new link without breaking what's playing, then step through the new list with the keys."
**Done when:** typing `3`, `<`, `>`, Space and the arrows into the field only types (the track keeps playing where it was); after Find similar and a play, → steps a track, ↓ steps a card, 2 plays track 2 of the playing album.
**Watch for:** paste by keyboard and by the context menu; Escape; focus after Enter; BES's own shortcuts.
**Must not:** a digit typed in the field change the track; the player bar's own keys stop working once the field loses focus.

## S3 · Links that are not seeds, and an artist

**Person:** the same fan.
**Starts at:** the Like this tab with a list from S1.
**Wants to:** "Try a fan page link by mistake, then an artist's page on their own domain."
**Done when:** the fan link says "Paste a link to an album, a track, an artist or a label." with no call (network panel), the S1 list still drawn; the artist link names the artist and draws a list with none of that artist's releases in it.
**Watch for:** whether the error line is noticed and understood; the band-limit line if the day's cap is reached; Reset.
**Must not:** the previous list vanish on an error; any request to the pasted custom domain.

## S4 · The neighbouring Bandcamp controls

**Person:** the same fan.
**Starts at:** the Like this tab with a list.
**Wants to:** "Wishlist one, add one to the cart, follow an artist, then go back to the feed and buy something from a story."
**Done when:** the heart, the cart add and the follow on a Like card work and match Bandcamp's state on a reload; on Feed, Bandcamp's own story list, its play, wishlist, buy now and infinite scroll work as without Bandpass.
**Watch for:** the scroll position on each tab switch; the menubar's own search (its autocomplete still answers while Like this is in use).
**Must not:** the story list's infinite scroll stall after visiting Like this; a cart add land twice.

## S5 · Switched off

**Person:** the same fan.
**Starts at:** the popup, Recommendations switched off, then the feed page reloaded.
**Wants to:** "Turn it off and have plain Bandcamp back."
**Done when:** no tabs in the rail, no field, Bandcamp's story list as without Bandpass; switching Recommendations on again shows the last Like list and seed unchanged.
**Watch for:** any leftover blue edge, hidden list or dead control.
**Must not:** any Bandpass request in the network panel while off; a Bandcamp control left dead.
