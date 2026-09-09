# Chrome Web Store listing

Source for every field in the developer dashboard. Edit here first, paste there second.

## Store listing tab

**Name** (comes from the manifest, not the dashboard): `Bandpass on Bandcamp`, `short_name` `Bandpass`. No em-dash anywhere public. See `BRAND.md`, Naming and legal.

**Short description** (the manifest `description`, not a dashboard field; 132 max):

> A better way to dig on Bandcamp

**Detailed description:**

> Bandpass adds the controls bandcamp.com is missing for diggers, right in the website.
>
> There is a new player that can play your feed, your wishlist, your collection or the discover page end to end. A functioning queue lets you see and reorder. Listen to the whole album one press away, and playback that survives moving to another page. Plus you can now buy tracks without leaving the page.
>
> The personal feed is now sortable. Hide what you have already heard, what you own, what is not for sale, or everything but albums or new releases. Choose which fans' purchases you see. Reorder by newest, by the artists you follow, by supporters or by release date, over a day to a month, without losing Bandcamp's own order.
>
> Also every card on your wishlist, collection and discover page opens to its tracks. Buy in one press, straight into your Bandcamp cart.
>
> Bandpass is an independent project and is not affiliated with Bandcamp. It works only on bandcamp.com and only while you are logged in there.

**Category:** Entertainment. **Language:** English.

**Icon:** `design/bandpass-brand/png/mark-ochre-128.png`. **Screenshots:** at least one at 1280x800, see `publishing.md`. **Small promo tile** (440x280, optional): the lockup on paper, no Bandcamp marks.

## Privacy practices tab

**Single purpose:**

> Adds a player, feed filters and one-press buying to bandcamp.com for a logged-in fan.

**Permission justifications** (one box each in the dashboard):

- `storage`:

  > Keeps the extension's own state on the device: the on and background-fetching switches, which feed stories the fan has already heard, the filters and order chosen in the rail, and the player's queue, so all of it survives a page load. Every navigation on bandcamp.com is a full page load, so nothing can live in the page. Nothing in storage is sent anywhere.

- `unlimitedStorage`:

  > Three local caches can pass Chrome's default quota for an active fan: a reduced copy of the fan's own feed (ids, dates, prices and flags, no names or titles) for filtering and reordering, the buyer lists behind the "who bought" filter, and a cache of release track lists so nothing is fetched twice. Each is bounded by its own thirty-day window and byte budget with least-recently-used eviction; the permission avoids silent eviction of the whole store, not unbounded growth.

- `offscreen`:

  > Audio playback (reason AUDIO_PLAYBACK). A Manifest V3 service worker cannot play audio, and the player must keep playing while the fan moves between Bandcamp pages, so the single audio element lives in an offscreen document. It plays only stream URLs handed to it for the current track and stores nothing.

- Host permission `https://*.bandcamp.com/*`:

  > Bandpass works only on bandcamp.com and does nothing anywhere else. Its content script draws a player, filters and buying controls on the logged-in fan's feed, wishlist, collection and discover pages, and watches Bandcamp's own player on artist pages so the two never play at once. Any request it makes goes from the page to bandcamp.com with the fan's existing session, the same calls the page makes itself. The background worker makes no network requests. Nothing is sent to any other host.

**Remote code:** No. All code ships in the package. The content security policy allows scripts from the package only, and the only network origin it names is bandcamp.com (plus Bandcamp's media host for audio and art).

**Data usage.** Check:

- Website content: the extension reads the Bandcamp page and the fan's feed, wishlist and collection.
- User activity: it keeps a local record of which stories the fan has heard.

Leave the rest unchecked. All handling is on-device, but the form does not distinguish, so declare what is read. Certify all three statements: no sale or transfer to third parties, no use unrelated to the single purpose, no use for creditworthiness or lending.

**Privacy policy URL:** https://gist.github.com/menthas/cb8577ef190b4c2d67675b96613077de (the published copy of `privacy.md`; after an edit here, `gh gist edit cb8577ef190b4c2d67675b96613077de -f privacy.md docs/store/privacy.md`).

## Distribution tab

**Visibility:** Unlisted for the beta, Public later on the same item. **Regions:** all. **Pricing:** free.

## Test instructions for the reviewer (in the Privacy practices tab, "Provide instructions")

> Bandpass runs only on bandcamp.com and only for a fan who is logged in there. Without a logged-in Bandcamp fan account nothing is drawn. With one: open https://bandcamp.com/<fan-name>/feed. A filter rail appears in the left gutter and a player bar at the bottom; pressing play on any story starts playback. On https://bandcamp.com/<fan-name>/wishlist each card shows its tracks and a cart row. The popup has two switches, on and background fetching. The extension makes requests to bandcamp.com only.
