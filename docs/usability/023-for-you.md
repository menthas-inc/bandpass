# 023 For you, usability scenarios

## S1 · Open For you and play from it

**Person:** a fan connected to the Bandpass server, who opens the feed daily on a laptop.
**Starts at:** https://bandcamp.com/<fan>/feed, on the Feed tab, Recommendations on.
**Wants to:** hear what Bandpass picked for them last night.
**Done when:** the For you tab shows the list with its built line, and a card plays from its lead track.
**Watch for:** whether "For you" is found without help, whether Refresh list reads as safe to press, whether the shorter rail block looks unfinished.
**Must not:** Bandcamp's feed must come back whole on the Feed tab, its own infinite scroll working.

## S2 · Only bands new to me

**Person:** the same fan.
**Starts at:** the For you tab with the list drawn.
**Wants to:** see only bands they have nothing from.
**Done when:** New to me is on, the count on the row equals the cards drawn, and none is by a band they own, wished or follow.
**Watch for:** how short the list is and whether that reads as broken; the empty line when Unheard only is on too.
**Must not:** the chips must not change Bandcamp's feed.

## S3 · Not connected

**Person:** a fan who has not pasted a token, or whose token was refused.
**Starts at:** the feed, Recommendations on.
**Wants to:** use the feed.
**Done when:** the rail offers Feed only: no For you, and since 027 slice 0 no Like this tab and no More like this on any card.
**Watch for:** whether the missing tabs are looked for; whether Options' Sync section explains it.
**Must not:** nothing is asked of the server.

## S4 · Recommendations off

**Person:** any fan.
**Starts at:** the feed, the Recommendations switch off in the popup.
**Done when:** no tabs are drawn and Bandcamp's feed is as Bandcamp draws it.
**Must not:** any Bandpass list or request for one.

## S5 · Beside Bandcamp's own controls

**Person:** the connected fan, For you open.
**Wants to:** wishlist a card, add one to the cart, follow a band from a card, then go back to the Feed tab.
**Done when:** each control answers as it does on Bandcamp's own story cards.
**Must not:** a real cart add is a real cart add: remove it after.

## S6 · A track sold on its own in the list (025 AC-18 to AC-20)

**Person:** the connected fan, on a night after `LIST_TRACKS=1` (both devices on builds that take such an item).
**Starts at:** the For you tab; on the phone, the For you screen.
**Wants to:** play a track that has no album, and treat it as any other recommendation.
**Done when:** the card is a track card under the track's own title and artist; it plays that track; More like this opens a list for it; Not for me takes it out and it stays out after a reload and on the other device; once played it carries the heard mark.
**Watch for:** whether a track card among album cards reads as a mistake; the count line ("N of M albums") when one of them is a track; an album and a track that share a number must not share a mark.
**Must not:** a device on an older build must not be left with no list: the setting goes on only after both are updated.
