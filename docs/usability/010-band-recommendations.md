# 010 Band-level recommendations, usability scenarios

Run with `/usability-test 010-band-recommendations` on the live feed, the extension loaded, Recommendations on, at least one pass run. Read-only on the account: never press a cart, wishlist or follow control for real.

## S1 · The reasons vary

**Person:** a fan with a large collection and a day of collecting behind them.
**Starts at:** the feed, the Recommendations tab.
**Wants to:** see why each card is there.
**Done when:** the top twenty draw from several bands and several fans; the reasons read "more from <band> · 3 fans like you", "on <label> · 4 fans like you", "3 fans like you" or "Shares tags with 12 of yours"; no two adjacent cards carry the same fan count for the same reason form; a long name wraps under the count rather than pushing it out, and the count stays whole.
**Watch for:** a band name that reads as a fan's name; a reason that wraps under the count; whether a person tries to click the name.

## S2 · A tag-only card beside fan-backed ones

**Starts at:** the tab scrolled to a card whose reason is "Shares tags with N of yours".
**Done when:** its story line reads "Close to what you buy.", it carries no supporters note and no thumbs, and it reads as a differently sourced card, not a broken one.
**Watch for:** the card looking weaker than its neighbours for the wrong reason (missing pieces rather than a lighter claim).

## S3 · Before any band is asked

**Person:** a fresh install with Recommendations just switched on, background fetching off.
**Starts at:** the tab, empty band cache.
**Done when:** the feed still builds from the walk and tags, the rail reads "No band asked yet · reasons improve after the next pass", and the empty feed's text and action are 009's.
**Watch for:** an empty tab with no explanation; a status count of zero bands read as an error.

## S4 · Off

**Starts at:** the tab, a built feed, then the popup's Recommendations switch off.
**Done when:** the tab is gone, Bandcamp's list is exactly restored, no band call is made (the popup's job row shows nothing of ours), and switching on again shows the last result until the next Generate.

## S5 · Bandcamp's own "supported by" beside ours

**Starts at:** a fan-backed card.
**Wants to:** open Bandcamp's supporters list from the card and follow the artist through Bandcamp's link.
**Done when:** Bandcamp's "supported by" header and thumbs sit above our note unchanged, the more… link opens Bandcamp's list, the artist line is Bandcamp's link, and our reason line never intercepts either.
**Watch for:** the moved supporters count (now in the UI face) misaligning with Bandcamp's header; a hit test on the reason landing on Bandcamp's thumbs.
