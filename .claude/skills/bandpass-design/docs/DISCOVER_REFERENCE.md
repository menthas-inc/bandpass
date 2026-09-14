# Discover page reference

Captured 2026-09-09 from `https://bandcamp.com/discover`, logged in, desktop layout at 3008 px (the person's window is 2056 px; the page is fluid inside a `page-wrapper` that measured 1656 px here). Files: `capture/discover-dom.html` (the whole DOM, scripts and blobs stripped, ids and username replaced), the fixture `src/host/__fixtures__/discover.html` (the app container with six of the sixty cards). No screenshots kept; the renders were looked at live.

## What the page is

A Vue 3 app (`div#DiscoverApp[data-ssr-rendered][data-blob]`), server-rendered once, then client-driven. There is no `#pagedata`; the blob on `#DiscoverApp` holds `appData` (the filter option lists and defaults) and `pageContext` (identity, cart, crumbs, sentry). Results come from one JSON endpoint and are rendered into a card grid; filters and "View more results" call it again. Navigation between filter states is `pushState` (no page load); the state is encoded in the URL (below).

## Anatomy

| Region | Selector | Notes |
| --- | --- | --- |
| Filters banner | `div#filters.filters-banner` | tag search, genre chips (`div#multiselect-genres.list-box` with `li.list-box-option`), subgenre row (`div.subgenre-filter`), category radios (`ul.radio-group` in `div.category-filter`), sort dropdown (`div.sort-filter-dropdown button.filter-button`, options `li.radio-item`), location dropdown, time dropdown ("fresh"), "artists and labels I follow". Leave it alone. |
| Results container | `div.page-wrapper.results-container` | CSS grid, computed `grid-template-columns: 1022.69px 1px 504.312px`: the results grid, a `div.divider`, and `div.focused-result.sticky` (the selected item's details: big art, thumbnails, play, "Go to album", "Wishlist", "Follow"). |
| Results grid | `div.results-grid > ul.card-grid.max-columns-5.min-columns-2.items` | `display: grid`, `gap: 32px 28px`, four columns of 235 px at 1023 px wide. With the container forced to one column and the details hidden it laid out seven columns of 201 px at 1576 px: the page does not cap at five by itself. |
| Card | `li.card-item.tralbum-card.results-grid-item[data-test="results-grid-item-<item_id>"] > div.card` | `data-test` carries the **item id**; nothing else is on the element (no band id, no type). Merch results, when the category asks for them, are cards without `tralbum-card`. |
| Card art | `div.image-container > section.image-carousel[role=group][aria-label="Purchase options for <title>"]` | a tablist of slides (cover first, then package photos), `button.nav.prev/next`, `img.g-image.card-image-carousel-cover-fade[src="//f4.bcbits.com/img/a<art_id>_2.jpg"]`, `div.carousel-hover-shield`, `div.focus-target[data-test=hover-image]` (hover flips the slides; click selects the item into the details column). |
| Card play | `button.play-pause-button.play-button.g-button.icon-only.round[aria-label=Play]` | Bandcamp's own round play control, plays the featured track in the details column's player. |
| Card genre | `div.g-pill.info-pill` | text, e.g. "metal". |
| Card text | `div.content > div.header > a.stretch-link[href="//<band>.bandcamp.com/(album|track)/<slug>"][target=_blank] > div.title, div.attribution-meta` | title, "by <artist>". The link's path says album or track. |
| View more | `button` with text "View more results" under the grid | appends the next batch of 60. |

## URL grammar (observed 2026-09-09)

`/discover[/<genre>[+<subgenre>]][/<category-slug>]?s=<slice>&t=<time>` — e.g. `/discover/electronic+house/vinyl?s=new&t=this-week`. Slugs and ids come from `appData.initialState`: `genres[{id, label, slug}]` (27), `subgenres[{id, label, slug, parentSlug}]` (237), `categories[{id, label, slug}]` (all 0, digital 1, vinyl 2, cd 3, cassette 4, tshirt 5), `slices[{id, label, slug}]` (top "best-selling", new "new arrivals", rand "surprise me"), `times[{id, label, slug}]` (fresh -1, today 0, this-week 1, 1w 2 … 6w 7), `locations[{id, label, slug}]` (geoname ids). The other query keys, read from the page's bundle: `loc=<geoname id>` (location), `fb=1` (artists and labels I follow), `tags=<custom tag slugs>`; `s` and `t` as above. The path carries genre, `+`-joined subgenre and the category slug; everything else is a query parameter.

## Endpoints

| Call | Method and path | Body | Answer |
| --- | --- | --- | --- |
| Results | `POST /api/discover/1/discover_web` (JSON, same-origin, cookie session) | `{category_id, tag_norm_names: [<genre slug>, <subgenre slug>], geoname_id, slice: "top"|"new"|"rand", time_facet_id: null|<time id>, cursor: "*" first then the answer's cursor, size: 60, include_result_types: ["a","s"], followed_bands: bool}` | `{result_count, batch_result_count, cursor, discover_spec_id, is_following_discover_spec, results[]}` |

A result: `{result_type ("a"), item_type ("a"|"t"), item_id, item_url, title, band_id, band_name, band_url, band_location, band_genre_id, band_image{image_id,is_art}, primary_image{image_id,is_art} (the art id), addl_images, album_artist, duration, track_count, release_date (string), featured_track{id, title, duration, band_id, band_name, stream_url (signed)}, price{amount, currency, is_money}, is_set_price, is_free_download, is_album_preorder, is_owned, is_wishlisted, is_following_band, package_info[{package_id, format, title, price, image_id, is_preorder, is_set_price, is_digital_included, type_id}]}`. `item_id` equals the card's `data-test` id, which is the join. **`price.amount` is in minor units** (900 with `currency: "USD"` is $9.00; the cart wants 9.00): divide by the currency's minor digits, the same table `src/host/cart.ts` uses to post. `is_money` false means name-your-price at zero or free. `stream_url` is a signed stream and is never kept (BP-3). The page's own bundle calls this with `size: 40` in one place and the page renders 60 per batch.

Other calls in the bundle, not used by Bandpass: `/api/location/1/geoname_search`, `/api/stream/1/refresh`, `/api/tracker/1/record`, `/api/genrepreferences/1/*`, `/api/internationalization/1/update_locale`.

`GET /api/mobile/24/tralbum_details` without `band_id` answers `{"error":true,"error_message":"band_id required"}` (200): the band id must come from the results call.

## Page data

`#DiscoverApp[data-blob]`: `appData{curatedGenres[], fanUsername, includeResultTypes ["a","s"], initialState{categories, customTags, genres, locations, slices, subgenres, times}, originalPageUrl, shouldRenderFollowedBandsFilter}` and `pageContext{banners, cart{clientID, id, numItems, state}, colorScheme, crumbs{collect_item_cb, uncollect_item_cb, fan_follow_band_cb, …}, identity{fanId, fanUsername, isLoggedIn, userId, …}, isMobile, languages, pageBand, pageFan, recaptchaPublicKey, sentryConfig}`. Bandpass reads `pageContext.identity.fanId` and `isLoggedIn`, and `appData.initialState` for the slug-to-id tables; nothing else.

## Three things most likely to break an adapter here

1. The `data-test="results-grid-item-<id>"` attribute is a test hook, not a contract; if it goes, the card's id has to be parsed from the `a.stretch-link` href plus a results-call lookup by url.
2. The results call's body: a renamed field (`slice`, `time_facet_id`) or a new required one makes every page of results empty for us while the page still works; the adapter fails closed and the cards stay untreated.
3. The card grid's class names (`card-grid`, `results-grid-item`) are Vue scoped-style hooks (`data-v-*` alongside); a redesign renames them wholesale.
