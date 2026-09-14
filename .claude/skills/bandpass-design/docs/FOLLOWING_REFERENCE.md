# Following (artists and labels) page reference

Probed 2026-09-09 from `https://bandcamp.com/<fan>/following/artists_and_labels`, logged in, own page. No DOM capture yet (the anatomy below was read live); a fixture is cut at implementation from a capture through the clipboard hand-off.

## What the page is

The fan page (the same `#fan-container.fan-container.mine > #grids` as the wishlist and collection, `research/wishlist/WISHLIST_REFERENCE.md`) with the `following` tab active. The tab holds sub-tabs and four grids:

| Region | Selector | Notes |
| --- | --- | --- |
| Wrapper | `div#following-grid.grid.follow-grid.active > div.inner` | the `#grid-tabs` tab is `li[data-tab=following]`. |
| Sub-tabs | `div.following-tabs-wrapper > ol#following-tabs.tabs.small > li[data-tab=following-bands|following-fans|following-genres][data-grid-id=…]` | "artists & labels N", "fans N", "genres N"; switching is in-page. |
| Artists and labels | `div.following-bands > div#following-bands-container.grid.active > div.inner > ol > li.followeer.followeer-item-container.following[id=follow-grid-item-band_<band_id>]` | 45 cards in the initial page (239 px wide, five per row); "view all 1035 artists & labels" loads the rest in batches. |
| Card | `div.fan-image > a[href=//<sub>.bandcamp.com/] > img`, `div.fan-info > div.fan-info-inner > a.fan-username` (the name), `div.fan-location`, `div.follow-unfollow-container > button.follow-unfollow.following[data-band-id][data-band-name]` (Follow / Following / Unfollow, Bandcamp's own control). | no release information of any kind on the card. |
| Fans, genres, suggestions | `#following-fans-container`, `#following-genres-container`, `#fan-suggestions-container` | untouched. |

## Page data

`#pagedata` (the fan page blob): `fan_data.fan_id`, `fan_data.is_own_page`, `identities.fan.id`, `following_bands_data {item_count (1035), batch_size (20), last_token, sequence[], pending_sequence}`, `item_cache.following_bands[<band_id>] {band_id, image_id, art_id, url_hints {subdomain, custom_domain}, name, is_following, is_subscribed, location, date_followed ("05 Sep 2026 23:20:25 GMT"), token}` for the first 45; the crumbs meta as on the wishlist (`collect_item_cb`, `fan_follow_band_cb`).

## Endpoints

| Call | Method and path | Body / params | Answer |
| --- | --- | --- | --- |
| The follow list, paged | `POST /api/fancollection/1/following_bands` (JSON, same-origin, cookie session) | `{fan_id, older_than_token: <last_token>, count: 20}` | `{followeers[{band_id, image_id, art_id, url_hints{subdomain, custom_domain}, name, is_following, is_subscribed, location, date_followed, token}], more_available, last_token}`; ~52 calls for 1 035 follows. |
| A band's releases | `GET /api/mobile/24/band_details?band_id=<id>` (same-origin) | query | `{id, name, bio, bio_image_id, bandcamp_url, sites, location, header_image_id, shows, navbar_titles, merch, artists, discography[{item_id, item_type ("album"|"track"), title, artist_name (null on an artist's own releases; the artist on a label's), band_name, art_id, release_date ("25 May 2026 00:00:00 GMT"), is_purchasable, band_id}]}`; about 120 ms; a label's discography can hold hundreds of entries; the whole discography every time, no "since" parameter. |
| Release details, buyer lists, cart, wishlist | as `research/feed/FEED_REFERENCE.md` | | `tralbum_details` for the track list (needs `band_id`, which the discography gives), `tralbumcollectors/2/initial` for the supporters count, `/cart/cb`, `collect_item_cb`. |

**There is no endpoint that lists recent releases across a fan's follows.** The only complete source is one `band_details` call per followed band. The feed's "new release" stories are a partial one (30 days, what the feed carried); the person chose the per-band lookup (2026-09-09).

## Cost of a full pass, as observed

1 035 follows → 52 follow-list calls once (then only the delta), 1 035 `band_details` calls (~120 ms each on the wire; one per second under the scheduler's person-driven interval, so about 17 minutes of calls; the 600-per-hour budget stretches a cold pass to about two hours), then one buyer-list call per release found in range (tens to low hundreds), then the track lists as cards come into view. A second pass reads every band from the cache and asks again only those checked longer ago than the band cache's freshness.

## Three things most likely to break an adapter here

1. `li.followeer[id=follow-grid-item-band_<id>]`: the id in the element id is the join to page data and to the follow-list call; if it goes, `button.follow-unfollow[data-band-id]` carries it too.
2. `band_details.discography[].release_date` is a formatted string ("25 May 2026 00:00:00 GMT"), not a number; parsed as a date, in UTC, and refused when it does not parse.
3. The follow-list call's `last_token` is opaque; paging stops on `more_available: false` or on a repeated token.
