# Chrome Web Store listing

Source for every field in the developer dashboard. Edit here first, paste there second.

## Store listing tab

**Name** (comes from the manifest, not the dashboard): `Bandpass — for Bandcamp`, `short_name` `Bandpass`. See `BRAND.md`, Naming and legal.

**Short description** (132 max):

> A player, filters and one-press buying on top of bandcamp.com, for the fan who is logged in. Nothing leaves your browser.

**Detailed description:**

> Bandpass adds the controls bandcamp.com is missing for a fan who is logged in, and draws them next to the page rather than inside it.
>
> The player. Play your feed, your wishlist, your collection or the discover page end to end. A queue you can see and reorder, a scrubber, the whole album one press away, and playback that survives moving to another page.
>
> The feed. Hide what you have already heard, what you own, what is not for sale, or everything but albums. Choose which fans' purchases you see. Reorder by newest, by the artists you follow, by supporters or by release date, over a day to a month, without losing Bandcamp's own order. See who bought a release, and how many tracks it has, on the art.
>
> The grids. Every card on your wishlist, collection and discover page opens to its tracks. Buy at a release's minimum price in one press, straight into your Bandcamp cart.
>
> Bandpass calls Bandcamp's own endpoints as you, from your browser, at a spaced rate. It has no server, no account and no analytics. Everything it keeps stays in extension storage on your device. Stream URLs are fetched fresh for each play and never stored.
>
> Bandpass is an independent project and is not affiliated with Bandcamp. It works only on bandcamp.com and only while you are logged in there.

**Category:** Entertainment. **Language:** English.

**Icon:** `design/bandpass-brand/png/mark-ochre-128.png`. **Screenshots:** at least one at 1280x800, see `publishing.md`. **Small promo tile** (440x280, optional): the lockup on paper, no Bandcamp marks.

## Privacy practices tab

**Single purpose:**

> Adds a player, feed filters and one-press buying to bandcamp.com for a logged-in fan.

**Permission justifications:**

- `storage`: settings, the seen record, the rail selection and the player queue, so they survive a page load. Bandcamp is a full page load on every navigation.
- `unlimitedStorage`: the walked feed, buyer lists and release cache are bounded by their own byte budgets and thirty-day windows, but together can pass Chrome's default quota for an active fan. Nothing in them is unbounded.
- `offscreen`: audio playback. A Manifest V3 service worker cannot play audio, and the player must keep playing while the fan moves between Bandcamp pages, so the audio element lives in an offscreen document.
- Host permission `https://*.bandcamp.com/*`: the extension works on this one site and nowhere else. The content script draws the player and filters on Bandcamp pages, and the same origin is needed to call Bandcamp's fan endpoints with the fan's own session.

**Remote code:** No. All code ships in the package. The CSP allows scripts from the package only.

**Data usage.** Check:

- Website content: the extension reads the Bandcamp page and the fan's feed, wishlist and collection.
- User activity: it keeps a local record of which stories the fan has heard.

Leave the rest unchecked. All handling is on-device, but the form does not distinguish, so declare what is read. Certify all three statements: no sale or transfer to third parties, no use unrelated to the single purpose, no use for creditworthiness or lending.

**Privacy policy URL:** https://gist.github.com/menthas/cb8577ef190b4c2d67675b96613077de (the published copy of `privacy.md`; after an edit here, `gh gist edit cb8577ef190b4c2d67675b96613077de -f privacy.md docs/store/privacy.md`).

## Distribution tab

**Visibility:** Unlisted for the beta, Public later on the same item. **Regions:** all. **Pricing:** free.

## Test instructions for the reviewer (in the Privacy practices tab, "Provide instructions")

> Bandpass runs only on bandcamp.com and only for a fan who is logged in there. Without a logged-in Bandcamp fan account nothing is drawn. With one: open https://bandcamp.com/<fan-name>/feed. A filter rail appears in the left gutter and a player bar at the bottom; pressing play on any story starts playback. On https://bandcamp.com/<fan-name>/wishlist each card shows its tracks and a cart row. The popup has two switches, on and background fetching. The extension makes requests to bandcamp.com only.
