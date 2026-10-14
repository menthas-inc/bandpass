# 012 Learned recommendations, usability scenarios

Run with `/usability-test 012-learned-recommendations` on the live feed, the extension loaded, Recommendations on, at least one pass run since 012 (fan pages at a hundred items, the person's own collection read). Read-only on the account: never press a cart, wishlist or follow control for real.

## S1 · Three sources

**Starts at:** the feed, the Recommendations tab, the rail's What.
**Done when:** What reads Albums · Labels · Fans with Albums chosen; each press and Build feed shows one kind of card only; Labels shows at most three records per label, each reading "on <label>"; Fans shows person cards only.
**Watch for:** a person expecting Both; a label card read as a band card.

## S2 · The score in the popup

**Starts at:** a Build of Albums, then the popup.
**Done when:** under the Recommendations line two muted lines read "Albums model · recall@20 … ±… · @100 … · N test fans" and "close fans … · you … (trained on) · reached … %"; after a Labels build they name Labels; after Fans, "ranked by closeness, no learned score"; before any scored build, "not scored yet".
**Watch for:** the figures read as an error or a progress count; the lines pushing the switches out of view.

## S3 · How long a Build takes

**Starts at:** the tab on the person's full graph, Build feed pressed with music playing from the Bandpass player.
**Done when:** the rail shows Building and the feed lands; note the seconds. In the release build playback is undisturbed; in the development build note whether the audio stalls (the model runs inline there).
**Watch for:** a stall long enough to read as broken.

## S4 · Reasons read true

**Starts at:** the Albums feed.
**Done when:** the reasons vary ("more from <band> · N fans like you buy from them", "on <label> …", "N fans like you", "shares tags with N of yours") and a card drawn by its track before its album loads shows its art and artist, then its title once the release loads.
**Watch for:** an empty name in a reason; an album card with no art.
