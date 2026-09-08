# 002 Feed data, usability scenarios

Feature: `docs/specs/002-feed-data/`. Protocol: `docs/usability/README.md`.

## S1 · Notice the track count

**Person:** a fan who opens the feed daily on a 1440 px laptop, extension on.
**Starts at:** the feed, top, freshly loaded.
**Wants to:** tell, for an album someone bought, how much music is behind the one track shown.
**Done when:** they read "N tracks" on an album story's artwork without help.
**Watch for:** how long until the first chip appears; whether the chip reads as ours (ink chip, mark, mono digits) or as Bandcamp's; whether they notice that track stories have no chip and what they make of it.
**Must not:** the chip must not block the play control or the art; play, buy now and wishlist work as before on that card.

## S2 · Scroll and let it fill

**Person:** same.
**Starts at:** the feed, then scrolling steadily for two minutes, loading older stories.
**Wants to:** keep reading while counts appear.
**Done when:** chips on newly visible album stories appear within a few requests of coming into view.
**Watch for:** flicker or layout movement when a chip lands; counts appearing on stories far below the fold before the ones on screen.
**Must not:** more than one request in flight; requests while the tab is hidden (switch to another tab for a minute and check the popup's line has not moved).

## S3 · The background line

**Person:** same.
**Starts at:** the feed with a few album stories not yet counted; then the popup.
**Wants to:** understand what the extension is doing in the background and stop it.
**Done when:** they read the background line, flip "Background fetching" off, see the line say off, and see no new chips appear while cached ones stay.
**Watch for:** whether "waiting" and "idle" mean anything to them; whether the second switch reads as related to the first.
**Must not:** the line must not tick or change while the popup is open; no name, title or URL anywhere in the popup.

## S4 · Off means gone, still

**Person:** same.
**Starts at:** the feed with chips showing.
**Wants to:** switch Bandpass off.
**Done when:** every chip and the badge disappear without a reload; the popup's background row is dimmed.
**Must not:** any Bandpass node left in the page (`data-bandpass`); any request after the switch.
