# Chrome Web Store listing

Source for every field in the developer dashboard. Edit here first, paste there second. Rewritten 2026-09-14 for the public 2.1.1 release from the person's answers in `listing-questionnaire.md`.

## Store listing tab

**Name** (comes from the manifest, not the dashboard): `Bandpass - Bandcamp digging tools`, `short_name` `Bandpass`. A plain hyphen; no em-dash anywhere public. See `BRAND.md`, Naming and legal.

**Short description** (the manifest `description`, not a dashboard field; 132 max):

> A better player, filters, navigation and recommendations

**Detailed description:**

> Bandpass adds the tools bandcamp.com is missing for diggers, right in the website.
>
> Your feed becomes sortable. Hide what you have already heard, what you own, what is not for sale, or everything but albums or new releases. Choose which fans' purchases you see. Reorder by newest, by the artists you follow, by supporters or by release date, over a day to a month, and Bandcamp's own order is one press away.
>
> A real player plays your feed, your wishlist, your collection or the discover page end to end. A queue you can see and reorder, an album drawer with every track and a heart and a cart button per track, playback that survives moving to another page, and one volume everywhere. Three seconds of play marks a story as heard.
>
> Recommendations: a second feed in the rail, built on your own device from who bought what. Bandpass reads the buyer lists of what is in your feed and the public collections of fans who bought the same things, and a small model turns that into releases and fans for you, with a reason on every card and a thumbs-down to hide. Three exploration levels. Nothing is uploaded and nothing is downloaded; the graph and the model live in your browser.
>
> Your wishlist, collection and discover pages get the same player bar, and every card opens to its tracks. Keyboard shortcuts for play, next, previous and seek, with an options page to change them.
>
> Bandpass is an independent project and is not affiliated with Bandcamp. It works only on bandcamp.com and only while you are logged in there. It has no server, no account and no analytics; everything it learns stays in your browser.

**Category:** Entertainment. **Language:** English.

**Icon:** `design/bandpass-brand/png/mark-ochre-128.png`. **Screenshots:** five at 1280x800, in this order: (1) the feed with the rail and the player bar, a story playing; (2) the recommendations tab; (3) the wishlist grid with a card's tracks and the album drawer open; (4) the discover page playing, the queue drawer open; (5) the price picker open on a card. Taken from the live page at 1440 wide, no profile header showing, other fans' names and avatars blurred, cropped to 16:10 and scaled (`publishing.md`). **Small promo tile** (440x280): the lockup on paper, no Bandcamp marks. No marquee.

**Homepage URL:** none. **Support URL:** none (the store's own support tab).

## Privacy practices tab

**Single purpose:**

> Adds a player, feed filters, one-press buying and on-device recommendations to bandcamp.com for a logged-in fan.

**Permission justifications** (one box each in the dashboard):

- `storage`:

  > Keeps the extension's own state on the device: the switches (on, background fetching, recommendations, buy at the minimum), the keyboard shortcuts, which feed stories the fan has heard and a local listen log the recommendations model reads, the filters and order chosen in the rail, the player's queue, and the recommendations result. Every navigation on bandcamp.com is a full page load, so nothing can live in the page. Nothing in storage is sent anywhere.

- `unlimitedStorage`:

  > Four local stores can pass Chrome's default quota for an active fan: a reduced copy of the fan's own feed (ids, dates, prices and flags, no names or titles) for filtering and reordering, the buyer lists behind the "who bought" filter and the recommendations, a cache of release track lists so nothing is fetched twice, and, with recommendations on, a graph in IndexedDB of other fans' public purchases from their public Bandcamp pages. Each is bounded by its own window and byte budget with least-recently-used eviction, and the popup's "Forget collected data" deletes the graph; the permission avoids silent eviction of the whole store, not unbounded growth.

- `offscreen`:

  > Two reasons, AUDIO_PLAYBACK and WORKERS. A Manifest V3 service worker cannot play audio, and the player must keep playing while the fan moves between Bandcamp pages, so the single audio element lives in an offscreen document; it plays only stream URLs handed to it for the current track. The same document hosts the recommendations model in a dedicated worker, which computes from data already on the device and writes only a progress marker (a stage name and counts) to storage.

- Host permission `https://*.bandcamp.com/*`:

  > Bandpass works only on bandcamp.com and does nothing anywhere else. Its content script draws a player, filters, buying controls and recommendations on the logged-in fan's feed, wishlist, collection and discover pages, and watches Bandcamp's own player on artist pages so the two never play at once. Any request it makes goes from the page to bandcamp.com with the fan's existing session, the same calls the page makes itself: release details, buyer lists, the fan's own collection summary, and, with recommendations on, other fans' public collection pages, one at a time, seconds apart, under an hourly ceiling. The background worker makes no network requests. Nothing is sent to any other host.

**Remote code:** No. All code ships in the package. The content security policy allows scripts and workers from the package only, and the only network origin it names is bandcamp.com (plus Bandcamp's media host for audio and art).

**Data usage.** Check:

- Website content: the extension reads the Bandcamp page, the fan's feed, wishlist and collection, and, with recommendations on, other fans' public collection pages.
- User activity: it keeps a local record of which stories the fan has heard and a local listen log.

Leave the rest unchecked. All handling is on-device, but the form does not distinguish, so declare what is read. Certify all three statements: no sale or transfer to third parties, no use unrelated to the single purpose, no use for creditworthiness or lending.

**Privacy policy URL:** https://gist.github.com/menthas/cb8577ef190b4c2d67675b96613077de (the published copy of `privacy.md`; after an edit here, `gh gist edit cb8577ef190b4c2d67675b96613077de -f privacy.md docs/store/privacy.md`).

## Distribution tab

**Visibility:** Public, on the same item as the unlisted beta (same id, testers keep their state). **Regions:** all. **Pricing:** free.

## Test instructions for the reviewer (in the Privacy practices tab, "Provide instructions")

> Bandpass runs only on bandcamp.com and only for a fan logged in there; nothing is drawn otherwise. With one: open https://bandcamp.com/<fan-name>/feed. A rail appears in the left gutter with Feed and Recommendations tabs, and a player bar at the bottom; play on any story starts playback. On https://bandcamp.com/<fan-name>/wishlist each card shows its tracks and a cart row. The popup has four switches: on, background fetching, recommendations, and buy at the minimum. All requests go to bandcamp.com; nothing leaves the browser.
