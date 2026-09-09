# Bandcamp fan wishlist — grounding reference

Captured 2026-09-08 from `https://bandcamp.com/examplefan/wishlist` while logged in (fan_id 9000001, username redacted to `fan` in the capture). Ten items in the wishlist that day, so paging was observed on the collection tab (1646 items), which shares the page, the markup and the endpoints. Everything below is what the live page did that day; Bandcamp's fan endpoints are undocumented and change without notice, and the acceptable-use policy forbids automated collection, so the extension calls them only for what a person asked for, through the scheduler.

## Page anatomy (desktop; the fan page is centred and wider than the feed's 975 px block)

| Region | Selector | Size (px, at 2056 wide unless said) | Notes |
|---|---|---|---|
| Menubar | `<menu-bar>` shadow DOM | full width x 106 | same as the feed |
| Fan banner | `#fan-banner.fan-banner` | full width x 100, y 106 | grey band; "set banner image" on the owner's page |
| Fan container | `.fan-container` | full width, from y 206 | holds bio, tabs and every grid; not fixed width |
| Bio | `.fan-container .fan-bio-wrapper` | 965 centred (base rule); wider at ≥ 1232 | avatar 176 px, name, location, "Your profile has N views and M plays" |
| Tabs | `.fan-container ol.tabs` | 1214 x 54 at x 421, y 408 | collection 1646 · playlists · **wishlist 10** (active) · followers · following; "not seeing a purchase?" at the right |
| Owner row | above the grid | y ~470 | "Your wishlist is: [public ▾]" (owner only) |
| Wishlist grid wrapper | `#wishlist-items.collection-items` | 1234 wide at x 411, y 523 | siblings: `#collection-items`, `#hidden-items`, `#wishlist-search-items`, `#collection-search-items` (empty grids for the other tabs and for search) |
| Grid | `#wishlist-items > ol.collection-grid` | 1256 (the −10 px side margins) | `font-size: 0`, inline-block children; 5 columns at ≥ 1232 px, the CSS has breakpoints at 981–1231 and ≤ 980 (4 and fewer columns; not measured) |
| Item | `li.collection-item-container.track_play_hilite` | 230 x 366 (taller with a two-line title), `margin: 0 10px 15px 11px` | `inline-block`, `vertical-align: top`, `position: relative`; every child has `margin: 9px`. Dataset: `trackid, itemid, itemtype ("album"/"track"), tralbumid, tralbumtype (a/t), bandid, ispurchasable, title, index, token` (`<unix>:<id>:<type>::`, the paging cursor) |
| Art | `.collection-item-gallery-container > .collection-item-art-container > a.track_play_auxiliary[data-trackid] > img.collection-item-art` | 210 x 210 | the anchor is Bandcamp's play trigger (the featured track); `span.item_link_play` is its hover play widget; a "Pre-order" ribbon for preorders |
| Title block | `.collection-title-details > a.item-link` | | `.collection-item-title` 14 px/700 rgb(80,89,88); `.collection-item-artist` 12 px "by <artist>", not a link on its own |
| Details | `.item-details-container` | | **revealed on hover**: `span.item-link-alt`, `.collection-item-fav-track` (featured track name + `span.track_play_time[data-trackid]`), `.collection-item-actions.wishlisted > ul` = `li.first` (wishlist / in wishlist / you own this) · `li.buy-now > a` "buy now" · `li.send-as-gift`; then `.collected-by` |
| Supporters | `.collected-by > .collected-by-header > a.item-link.also-link` | text "N collections", shown as "appears in N collections" | `.deets` under it loads lazily (`tralbumcollectors/2/initial`, the same call as the feed) |
| Loader | `#wishlist-items > div.expand-container` (hidden) and `button.show-more.g-button` "view all N items" | | the button exists when `item_count > batch_size` (20); the grid grows in place |
| Audio | one `body > audio` | | Bandcamp's player for the featured tracks, like the feed |

Fonts: Helvetica Neue stack throughout. Page container ids differ from the feed: no `#dash-container`; the grid's anchor is `.fan-container`.

## Page data (`#pagedata[data-blob]`)

Keys: `fan_data {fan_id, location, bio, photo, website_url, is_own_page, followers_count, following_bands_count, following_fans_count, following_genres_count, subscriptions_count, fav_genre, trackpipe_url, …}`, `active_tab`, `collection_count`, `identities`, `currency_data`, `wishlist_data {last_token, item_count, batch_size (20), hidden, sequence[], pending_sequence[]}`, `collection_data {redownload_urls, last_token, item_count, batch_size, hidden_items_count, small_collection, small_wishlist, purchase_infos, collectors, sequence, pending_sequence}`, `hidden_data`, `gifts_given_data`, `followers_data`, `following_bands_data`, `following_fans_data`, `following_genres_data`, `item_cache {collection, wishlist, gifts_given, hidden, followers, following_bands, following_fans, following_genres, fan_suggestions}`, `tracklists {collection | wishlist | gifts_given | hidden → item key → [track]}`, `embed_data`, `banner_data`, `fan_suggestions_data`, plus recaptcha keys and signup noise.

`item_cache.wishlist["a<tralbum_id>"]` (the first page's items): `item_id, item_type ("album"|"track"), tralbum_id, tralbum_type, album_id, item_title, band_id, band_name, featured_track, featured_track_title, featured_track_url, featured_track_is_custom, also_collected_count, why, url_hints {subdomain, custom_domain, custom_domain_verified, slug, item_type}, item_art_id, item_url, package_details, num_streamable_tracks, is_purchasable, is_private, is_preorder, is_giftable, is_subscriber_only, is_subscription_item, hidden, gift_*, sale_item_id, sale_item_type, band_image_id, band_location, release_count, message_count, service_name, service_url_fragment, download_available, purchased`. **No price on the cached items.** `also_collected_count` is the supporters number the page prints.

`tracklists.wishlist["a<id>"]` holds **one** track per item, the featured one: `{id, title, artist, track_number, duration, file {mp3-128}}` (stream url, signed, never stored). The full track list needs the release call below.

## Endpoints

| Purpose | Call | Params | Response (observed) |
|---|---|---|---|
| Next page of the wishlist | `POST /api/fancollection/1/wishlist_items` (JSON) | `{fan_id, older_than_token, count}` (`count` ≤ 20 in the page's own use; 5 accepted) | `{items[], more_available, last_token, tracklists{key→[featured track]}, item_lookup{key→{item_type, purchased}}, purchase_infos, collectors}`. Items carry everything the cache entry has **plus** `fan_id, added, updated, index, item_art_url, item_art, band_url, genre_id, featured_track_number, featured_track_duration, album_title, is_set_price, price, currency, label, label_id, require_email, releases, discount, token, …` (70 keys) |
| Next page of the collection | `POST /api/fancollection/1/collection_items` | same | same shape (this is where paging was observed: 3 items, `more_available: true`) |
| Search inside a tab | `POST /api/fancollection/1/search_items` | `{fan_id, search_key, search_type}` (from the bundle) | items in the same shape |
| Release details (track list, prices) | `GET /api/mobile/24/tralbum_details?band_id&tralbum_type&tralbum_id` | | as in `FEED_REFERENCE.md`. **Verified 2026-09-08 on a name-your-price track (`I. 2`, naff recordings): the item page's `TralbumData.current.minimum_price` = 2.0 and `tralbum_details.price` = 2.0 with `is_set_price: false`.** So for a name-your-price item the details call's `price` is the minimum; for a set price it is the price. Works without a session (public) |
| Supporters | `POST /api/tralbumcollectors/2/initial`, `…/thumbs` | as in the feed | the `.deets` block |
| Wishlist toggle | `POST /collect_item_cb`, `/uncollect_item_cb` (crumb) | as in the feed | |
| Follow | `POST /fan_follow_band_cb` (crumb) | as in the feed | |
| Hide / unhide an item | `POST /api/collectionowner/1/hide_unhide_item` | (owner) | not used |
| Wishlist privacy | `POST /api/collectionowner/1/wishlist_private` | (owner) | not used |
| **Add to cart** | `POST /cart/cb` (form-encoded, `$.ajax`) | `req=add, local_id (random), item_type (a/t/p), item_id, unit_price, quantity, discount_id, discount_type, purchase_note, notify_me, notify_me_label, band_id, releases, ip_country_code, associated_license_id, checkout_now, shipping_exception_mode, is_cardable, cart_length, client_id, sync_num, req_id` (+ gift and shipping fields when gifting) | `{req: "add", id, local_id, req_id, sync_num, currency, country, country_name, subtotal, has_additional_contribution, additional_contribution_total, has_shipping, shipping, has_tax, tax, us_state, us_zip, localize_page, locale, help_center_url}`; the client resyncs when `sync_num` disagrees. Read from `trackpipe/tralbum-*.js` (`add_to_cart` → `request`) and **observed live 2026-09-08 from the wishlist page, with the person's leave**: a name-your-price album (details `price` 0.5 GBP, `is_set_price` false) added with `req=add, local_id, item_type=a, item_id, unit_price=0.5, quantity=1, band_id, cart_length=0, is_cardable=false, sync_num=1, req_id` and **no `client_id`** (it is null on this page) answered 200 with `id` and a subtotal in the person's currency (USD 0.68); `req=del` with that `id` and `sync_num=2` answered 200. No recaptcha, no crumb, no session token beyond the cookies the browser sends. The `x-requested-with: XMLHttpRequest` header was sent as Bandcamp's own `$.ajax` does |
| Checkout | `GET /cart/checkout_start?return_url=<item url>&from=dialog` | | Bandcamp's own checkout, opened top-level |

`client_id` comes from `window.ClientID`, which `global_head` sets from its own script tag's `data-client-id-and-key` on item pages; on the fan page that attribute is absent and `ClientID` is `null`, and the add above went through without it. Item pages run `FraudReCaptcha.execute("click_buy_track")` before their buy dialog, but `/cart/cb` itself accepted the add with no recaptcha token. The cart is server-side (session), so the item shows in Bandcamp's own cart on the next page that draws it; the menubar's count lives in shadow DOM and is not ours to update.

## Image URL conventions

Same as the feed: `https://f4.bcbits.com/img/a{art_id}_{size}.jpg`; the grid art is `_9` (210 px) with `_2` retina; fan photos `/img/{image_id}_{size}.jpg`.

## Files in this folder

- `capture/wishlist-dom.html` — full DOM snapshot with declarative shadow DOM (scripts, the data blob and the crumbs stripped; the username replaced)
- `wishlist-snapshot.html` — the same, rewired to the local stylesheets, the other extension's nodes and the capture overlay removed; renders offline (art still from Bandcamp's image host)
- `design_system.css`, `global_new.css`, `collection.css`, `collection_owner.css` — the page's own stylesheets
- `screens/` — headless renders at 1440 px: `wishlist-fold-1440@2x.png`, `wishlist-full-1440.png`, `preview-*.jpg`, `zones-1440.jpg` (the placement zones for design)
- `probes/` — the bundles read for the endpoints (`fan_2017`, `collection_owner`, `tralbum`, `tralbum_head`, `global_head`, `global_foot1`) and the public item page used for the price check
- `PLACEMENT_OPTIONS.md` — where Bandpass could draw on this page, measured, for the designer

## `tralbum_details` and buyability (observed 2026-09-09)

The mobile API's `is_purchasable` is not the web's answer. `a650999448` (Asa Tone, *Live at New Forms*, `has_discounts: true`, `is_bonus: true` on its page) came back `is_purchasable: false` on the release and on every track, while the album page sells it whole (minimum 10 USD) and track by track ("buy track", 1.50 each). The same call for the person's other wishlist albums gave `is_purchasable: true`. The web signal is `has_digital_download` (release and track) together with a `price`: DJ Sprinter's tracks have `has_digital_download: false, price: null` and are not sold on their own; a preorder's tracks have `has_digital_download: true, is_purchasable: false, is_streamable: false`. Bandpass reads buyability as `has_digital_download !== false` plus a price, and falls back to `is_purchasable` only when the download flag is absent. The page's own `item_cache[].is_purchasable` and the card's `data-ispurchasable` agree with the web and stay as vetoes.

## The collection tab's card (observed 2026-09-09)

Not the wishlist card. `li.collection-item-container` (`data-tralbumtype`, `data-tralbumid`, `data-bandid`, `data-ispurchasable`; classes `initial-batch active editing` on the own page) > `div.drag-thumb`, `div.collection-item-gallery-container` (`> .collection-item-art-container > a.track_play_auxiliary > span.item_link_play`, `img.collection-item-art`; `> .collection-title-details > a.item-link > .collection-item-title, .collection-item-artist`), then **`div.collection-item-details-container`** (there is no `.item-details-container`) > `span.item-link-alt` (title and artist again), `span > div.knockout-container` (holding `.collection-item-fav-track` and the owner's "why do you love this" edit box: `label.collection-item-why`, `.why-edit-box`, `.item-save-buttons`, `.save-error`), `div.collection-item-actions.signup-tooltip-parent > ul > li.hear-more-alt`, `div.collected-by > (.collected-by-header > a.also-link "N other collections", .deets)`, `div.bottom-owner-controls` (edit, download, hide). The list is `#collection-items.collection-items > ol.collection-grid.editable`; `button.show-more` under it ("view all N items") loads the next batch of 20 and stays until the last; a synthetic click on it does nothing, a real one loads. The page data's `item_cache.collection` covers the first batch only; later batches have no page-data entry (supporters come from the card's own line, the artist url from the item link).

Addendum (research agent, 2026-09-09, four albums compared against their album pages): the album page's per-track buy control is `.track_list td.download-col .dl_link a[href$="?action=download"]` ("buy track"); it is present exactly where `trackinfo[i].is_downloadable === true` and absent where it is `false`/`null` (`unreleased_track: true` on a preorder's unreleased tracks). The page carries no per-track price anywhere, so the details call is the only source of amounts. From the details call alone, a track is sold on its own when `price` is a number, `has_digital_download !== false` and `is_streamable !== false`: DJ Sprinter Vol.2's tracks fail the first two (album-only on the web too); Skimask Funk 8 (a preorder) has `price: 1.5, has_digital_download: true` on all six tracks but `is_streamable: false` on the four unreleased ones, and the page sells the other two; Live at New Forms passes on all ten with `is_purchasable: false` throughout. Bandcamp Enhancement Suite rewrites `.download-col` on some album pages (`button.one-click-button`, `input.currency-input`), so count "buy track" on the server HTML, not the live DOM, in the dev profile.

