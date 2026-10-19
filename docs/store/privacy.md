# Bandpass privacy policy

Last updated 2026-10-15 (for the next version; 2.4.0's text was dated 2026-10-14). Applies to Bandpass version 2.1 and later until replaced.

Bandpass is a Chrome extension that adds a player, feed filters, one-press buying and recommendations on top of bandcamp.com for a fan who is logged in there. It is not made by or affiliated with Bandcamp.

## The short version

Nothing Bandpass learns about you leaves your browser. It has no server, no account, no analytics and no remote code. It stores what it needs in Chrome's extension storage and in an IndexedDB database on your own device, and Chrome deletes all of it when you remove the extension. The popup's "Forget collected data" button deletes the recommendations data at any time.

## What Bandpass reads

Bandpass runs only on pages under `bandcamp.com`. On those pages it reads what the page already shows you as a logged-in fan: your feed, your wishlist and collection, other fans' pages you open, the discover page, artists' and labels' own pages, and a release's track list, including which track Bandcamp's own player is on when you play it there. To fill in what the page does not show, it calls the same Bandcamp endpoints the page itself calls, with your existing session, from the page: a release's details, the list of fans who bought a release ("supported by"), your own collection summary, the public collection of a fan whose page you open (a hundred items per call, on its own for a collection under 500 items, larger ones only when you press "Read all"), and, with Recommendations on, the public collection pages and public follow lists of other fans who bought the same things you did, and the public discographies of bands and labels you buy from and of bands those fans buy from (one call per band, at most 300 a day). Those calls run one at a time, a few seconds apart, only while a Bandcamp tab is open, under an hourly ceiling, and they stop when Bandcamp asks them to.

Bandpass never reads your cookies, your password or anything outside bandcamp.com.

## What Bandpass stores, on your device only

- **Settings.** The on switch, background fetching, Recommendations and its exploration level, "Buy at the minimum", and your keyboard shortcuts.
- **Your seen record.** Which feed stories you have heard, as ids and times.
- **Your heard record.** Which releases and tracks you have played for a few seconds, in Bandpass's player or in Bandcamp's own player on the feed or on a release's page, as ids and times; it draws the heard mark on the cards. Filled once from the listen log when it first appears, and deleted by "Forget collected data".
- **Your listen log.** For each play: the item's id, how long it played, whether it ended or was skipped, which list it was started from (a recommendation source or the feed), and a week later whether you wishlisted or bought it. The recommendations model and the metrics read it; nothing else does.
- **Research tools (development build only).** A research fetcher, off unless you switch it on in that profile's options page, and an export of what Bandpass keeps locally to a file on your device. Neither exists in the store build.
- **Your action log.** When you added an item to your wishlist or your cart, as the item's id and a time, and your wishlist's ids as last seen; it measures which recommendation source leads to a wishlist or a purchase. Deleted by "Forget collected data".
- **Your walked feed.** A reduced copy of feed stories, as ids, dates, prices and flags, for filtering and reordering. No names or titles. Thirty days, capped.
- **Buyer lists.** For releases in your feed, on your wishlist, collection and discover pages, and for recommendation seeds: the ids of fans who bought them. Thirty days, or seven for a release under two weeks old; capped.
- **Release projections.** For releases you have seen: the title, the artist, the track titles, counts and durations, the prices, the tags, the label's name and id, and the release's page address, so they are not fetched twice. Thirty days, or one day for a release under two weeks old; capped. They expire on their own rather than with "Forget collected data", since the player and the feed use them too.
- **Your collection summary.** A six-hour cache of the same summary Bandcamp's page loads on every visit.
- **Your rail selection.** Which filters and order you chose, on the feed and on a fan's collection tab.
- **A fan's collection you opened.** When you open another fan's collection tab, the public items of their collection as Bandcamp shows them (each item's ids, title, artist, art id, release page address, supporters count, album, label and genre ids, whether it is for sale), so it can be sorted and filtered and need not be read again. Never a private or hidden item, never the fan's name or their purchase dates. Thirty days, then deleted whether or not you return; capped at 20 MB, the least recently opened fan first; deleted by "Forget collected data".
- **The player record.** What is queued and playing, with titles, artists, art ids and durations, so the player survives a page change.
- **The recommendations graph** (IndexedDB, with Recommendations on). Other fans' public ids, usernames and photo ids, the hundred items each bought most recently (for a fan whose collection you opened, its newest hundred) with those items' titles, artists, albums, labels and genres, the ids of the fans a close fan follows, when each fan's page was last read, your own collection's items with their albums, labels and genres, the recent releases of bands the model reached (titles, artists, art ids and dates) and, once shown to you, who bought them, and the items and fans you marked "Not for me". It is bounded, refreshed every one to thirty days, and deleted by "Forget collected data".
- **The band cache.** For bands and labels you buy from and bands the model reached: the band's name, whether it is a label, and its last twenty releases with their titles, artists, art ids and dates; at most 2,000 bands, deleted by "Forget collected data".
- **The recommendations result.** The last list of recommendations, on this device: each card's item id, title and artist, the band or label name its reason names, and the list's score.
- **Housekeeping.** Where the collection pass stopped, Bandcamp's last rate limit, and the stage the model reached, as counts and times.

Your own records (the seen record, the heard record, the listen log, the walked feed, the collection summary, the rail selection, the graph, the result and the housekeeping) are keyed to your Bandcamp fan id so that two fans in one profile do not mix. The catalogue caches (release projections, buyer lists and the band cache) describe public releases, not you, and are shared within the Chrome profile. Stream URLs are fetched fresh for each play and are never stored.

## Recommendations run on your device

The recommendations are computed on your device, in a worker inside the extension, from the graph above: which bands, labels and tags you buy, which of those fans like you buy, and what those bands put out lately. Nothing is uploaded, no model is downloaded, and no one else sees what you bought or heard. The graph holds public information about other fans, the same information their public Bandcamp pages show, and it never leaves your browser.

## What Bandpass never does

- Sends any of the above, or anything else, to a server of ours or anyone else's.
- Records what you listen to anywhere except in the local seen record, heard record and listen log above.
- Adds to your cart, wishlists, follows or buys anything without your press. With "Buy at the minimum" off, the amount you type is what Bandpass adds to your cart; it never completes a purchase, Bandcamp's own checkout does that.
- Loads code from the network.
- Sells or shares data. There is no data to sell.

## Bandcamp

Every request Bandpass makes goes to Bandcamp under Bandcamp's own terms and privacy policy, exactly as if you had clicked the page. Bandcamp counts a stream fetch as a play, the way its own player does, and Bandpass honours a release's streaming limit the same way.

## Changes

If a later version adds an optional account or sync, this policy will say what is sent, and the Chrome Web Store listing's data disclosure will be updated before that version is published.

## Contact

Questions and requests go through the Support link on the Bandpass listing in the Chrome Web Store, which reaches the developer directly.
