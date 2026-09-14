# Store listing, 2.2.0: the questionnaire

Every field the Chrome Web Store dashboard asks for, with a proposed answer and the choice behind it. Edit in place, or answer in chat by number. Nothing here is pasted into the dashboard until you say so; `listing.md` is rewritten from your answers.

## 1. Name (from the manifest, 45 characters max)

Proposed: keep **Bandpass on Bandcamp** (`short_name` Bandpass). The store shows the full name in search and on the tile; the "on Bandcamp" tells a searcher what it is for, and it is the descriptor form BRAND.md allows.

- [ ] Keep "Bandpass on Bandcamp"
- [ ] "Bandpass for Bandcamp"
- [ ] "Bandpass" alone (loses the search term)
- [ ] Other: ______

## 2. Short summary (manifest description, 132 characters max; shown under the name everywhere)

Current: "A better way to dig on Bandcamp".

- [ ] A. Keep it
- [ ] B. "A player, feed filters, one-press buying and private recommendations for Bandcamp fans" (names the four things)
- [ ] C. "Play your whole feed, filter it, buy in one press, and get recommendations built on your own device" (verbs)
- [ ] D. "Dig Bandcamp faster: a real player, a sortable feed, and recommendations that never leave your browser"
- [ ] Other: ______

## 3. What leads the detailed description

The first two lines decide whether anyone reads on. Pick the lead:

- [ ] A. The player (play your feed, wishlist, collection or discover end to end)
- [ ] B. The recommendations (a second feed built on your own device from who bought what; nothing leaves the browser)
- [ ] C. The feed filters (hide what you have heard or own, reorder by newest, followed artists, supporters or release date)
- [ ] D. Privacy first (no server, no account, no analytics), then the features

## 4. Which features get a paragraph (tick what should be in; the rest is left out)

- [ ] The player: feed, wishlist, collection and discover end to end; the queue drawer, reorder, skip; the album drawer with every track, a heart and a cart button per track; playback survives page changes; a global volume; the seen record (three seconds of play marks a story heard)
- [ ] Feed filters and order: hide heard, owned, not for sale, everything but albums, everything but new releases; choose whose purchases you see; newest, followed artists, supporters, release date over a day to a month; Bandcamp's own order kept
- [ ] Buying: one press into your Bandcamp cart from any card or the bar, at the minimum by default, or name your price with the picker (the "Buy at the minimum" switch)
- [ ] Recommendations: a second feed in the rail, built on the device from the buyer lists of what is in your feed and the collections of fans who bought the same things; three exploration levels; every card says why; thumbs down hides; nothing is sent anywhere
- [ ] Supporters: the fans you follow first among a story's supporter thumbs, the counts on the art
- [ ] Keyboard shortcuts with an options page
- [ ] Wishlist, collection and discover pages: every card opens to its tracks, with the same player bar as the feed
- [ ] The background fetching switch and the hourly budget (the honest line about Bandcamp's terms: one request at a time, a few seconds apart, only while a Bandcamp tab is open)

## 5. The independence line

Proposed, last paragraph: "Bandpass is an independent project and is not affiliated with Bandcamp. It works only on bandcamp.com and only while you are logged in there. It has no server, no account and no analytics; everything it learns stays in your browser."

- [ ] Keep as proposed
- [ ] Move the privacy sentence to the top
- [ ] Other: ______

## 6. Category and language

Proposed: Entertainment, English. (The store has no Music category. Shopping would be honest for the cart but wrong for the rest.)

- [ ] Keep
- [ ] Other: ______

## 7. Screenshots (1280x800 PNG, up to five; the four in `screenshots/` predate the recommendations tab and the new bars)

Proposed set, in order: (1) the feed with the rail and the player bar, a story playing; (2) the recommendations tab with its moss cards; (3) the wishlist grid with a card's tracks and the album drawer open; (4) the discover page playing, the queue drawer open; (5) the price picker open on a card.

- [ ] Take these five (I retake them from the live page, at 1440 wide, no profile header showing; you look before they go up)
- [ ] Keep the existing four and add only the recommendations one
- [ ] Other order or set: ______

## 8. Promo tile (440x280, optional) and marquee (1400x560, optional; needed for any store feature)

Proposed: the lockup on paper for the small tile; skip the marquee.

- [ ] Small tile only
- [ ] Both
- [ ] Neither

## 9. Links

- Homepage URL: [ ] the GitHub repo (github.com/menthas-inc/bandpass_extension) [ ] none [ ] other: ______
- Support URL: [ ] the repo's issues page [ ] a form [ ] none (the store's own support tab) [ ] other: ______
- Privacy policy URL: [ ] keep the gist [ ] a page on a domain of yours: ______

## 10. Single purpose statement (privacy tab; one sentence)

Proposed: "Adds a player, feed filters, one-press buying and on-device recommendations to bandcamp.com for a logged-in fan."

- [ ] Keep
- [ ] Other: ______

## 11. Privacy policy and data disclosure

The policy at `privacy.md` predates 2.0. It must gain: the recommendations graph (buyer lists and the public collection pages of other fans, stored in IndexedDB on the device), the listen log the model reads, the model itself running in the offscreen document, the buyer lists of items you engaged with, and the price picker (nothing new stored). The data-use boxes stay "Website content" and "User activity". The permission justifications for `unlimitedStorage` and `offscreen` grow a sentence each.

- [ ] Rewrite it, publish the gist, and update the justifications (I draft; you read before the gist is edited)
- [ ] Rewrite only; you publish

## 12. Reviewer test instructions (privacy tab)

Proposed: "Bandpass runs only on bandcamp.com and only for a fan logged in there; nothing is drawn otherwise. With one: open https://bandcamp.com/<fan-name>/feed. A rail appears in the left gutter with Feed and Recommendations tabs, and a player bar at the bottom; play on any story starts playback. On https://bandcamp.com/<fan-name>/wishlist each card shows its tracks and a cart row. The popup has four switches: on, background fetching, recommendations, and buy at the minimum. All requests go to bandcamp.com; nothing leaves the browser."

- [ ] Keep
- [ ] Other: ______

## 13. Distribution

Proposed: visibility Public, all regions, free, on the same item as the unlisted beta (same id, testers keep their state).

- [ ] Keep
- [ ] Stay unlisted one more version

## 14. Version

The v2.1.0 tag and zip exist already, and if the store holds 2.1.0 it rejects an equal number. Proposed: this release is **2.2.0**.

- [ ] 2.2.0
- [ ] 2.1.1 (only if the store item is still on 2.0.0)
