# Bandcamp fan feed — grounding reference

Captured 2026-09-07 from `https://bandcamp.com/examplefan/feed` while logged in (fan_id 9000001, username `examplefan`).
Everything below is what the live page actually does today. Bandcamp's fan-side endpoints are
**undocumented internal APIs**; they can change without notice and the acceptable-use policy
prohibits automated collection, so the extension should only call them in response to user actions.

## Page anatomy (desktop, layout is fixed-width and centered)

| Region | Selector | Size (px) | Notes |
|---|---|---|---|
| Menubar | `<menu-bar>` (Vue app in **shadow DOM**) | full width x 106 (53 top bar + 53 sub-nav) | Logo 120x19 svg, search input 312x38, icons: feed (bolt), collection (bag), avatar 30x30. Sub-nav: Digital music, Vinyl, Compact discs, Cassettes, T-shirts, Gift cards, Editorial, Radio |
| Corp banner | `.corpbanner` | full width x 42 | black, white 14px text |
| Page container | `#centerWrapper > #propOpenWrapper > #pgBd > #dash-container` | 975 wide, centered | |
| Stories column | `#stories-vm > #stories > h2 + ol#story-list` | 645 wide | h2 "Fan Activity" 12px/700, color rgb(60,90,101) |
| Story | `li.story.fp` | 645 x ~521 | one per feed entry |
| Story sidebar | `.story-sidebar` | 50 x 85, left of card | fan avatar 42px `a.pic > img.thumb`, hover tooltip, `a.follow-fan.following` (Follow / Following) |
| Story card | `.story-innards.collection-item-container` | 595 wide, white | `data-trackid data-itemid data-itemtype data-tralbumid data-tralbumtype data-bandid` |
| Story body | `.story-body` | 595 x 442 | `.story-title` (14px, `a` 700 #333, "OpenLab Radio bought a track."), `.story-date` right (11px, #ccc) |
| Item art | `.collection-item-art` | 300 x 300 (`_4.jpg`) | big play button overlay bottom-left |
| Item title | `.collection-item-title` | 12px/700 rgb(80,89,88) | `.collection-item-artist` 12px/400 |
| Preview button | 300 wide x 25 | grey outline, "Preview" | |
| Actions | `.collection-item-actions .collect-item ul` | | `li.buy-now a` (14px/700), `.wishlist-msg` / `.wishlisted-msg` / `.purchased-msg` toggled by class on the container |
| Supported by | `.deets` (FanTralbumCollectors) | right of art | "supported by" label, 6 avatar thumbs 30px (`_42.jpg`), `a.more-thumbs` |
| Footer | `.story-footer` | 595 x 35, bg rgb(252,253,253), top border rgb(228,232,232) | `tags: ` + tag links (12px, blue) |
| Right sidebar | `#sidebar` | 290 wide, x offset 685 from container left | |
| New releases | `#new-releases-vm.new-releases` | 290 x ~600 | heading "New Releases from artists you follow", 2x2 grid of `li.new-release` (135px art `_15.jpg`, title, "by artist", buy now / wishlist, Preview, remove x), `a.more-releases` "show more new releases" |
| Recommended fans | `#sidebar .sticky` | 290 | "Recommended Fans" (empty for this account) |
| Now playing waypoint | `a#track_play_waypoint` | | "last played / now playing" sticky |
| Audio | `body > audio` | | the page player; `window.playerview.playpause()` |

Body: `"Helvetica Neue", arial, sans-serif`, 13px, bg rgb(240,240,240). Link blue rgb(6,135,245).
Icons come from the sprite `s4.bcbits.com/img/_sprite-bc-ui2-20180131@2x.png` (class `bc-ui2`).

Stylesheets (downloaded next to this file): `global.css` (291 KB), `fan_dash.css` (92 KB). Feed JS bundle: `fan_dash.js` (431 KB, jQuery + Knockout; story HTML is rendered client-side from `Templ.render("fan/feed/story_" + story_type)`).
The menubar's 364 KB of CSS lives inside its shadow root; `capture/feed-dom.html` contains it as declarative shadow DOM.

Another extension is installed in this profile: **Bandcamp Enhancement Suite** (`.bes-drawer`, `button.findmusic-floating-button`, `data-bes-preview`). Prior art worth studying and a source of DOM collisions.

## Page data

`#pagedata[data-blob]` (138 KB JSON). Useful keys:

- `fan_info` {fan_id, name, username, verified, location, ...}
- `identities` {fan, user, bands, labels, ...}
- `menubar` {fan_url, has_wishlist, has_collection, cart_quantity, active_profile_photo, ...}
- `feed` {dash_fan_id, generated_date, oldest_story_date, newest_story_date, story_collectors{tralbum_key -> thumbs}, following_bands{band_id -> bool}}
- `track_list` [110] — every playable track on the page: track_id, title, band_name, art_id, duration, price, currency, is_streamable, `streaming_url["mp3-128"]` (signed, expiring URL)

Window globals: `FanDash`, `FanControls`, `FanAction`, `Player`, `playerview`, `Fanpage`, `BCTracker`, `Crumb` (CSRF), `Templ`, `Identities`, `CurrentFan`, `FanData`.

## Endpoints the feed page uses (all same-origin, cookie-authenticated)

| Purpose | Method + path | Params | Response |
|---|---|---|---|
| Older stories (infinite scroll) / refresh | `POST /fan_dash_feed_updates` (form-encoded) | `fan_id`, `older_than` (unix seconds) | `{ok, stories{entries[20], oldest_story_date, newest_story_date, track_list[], feed_timestamp}, fan_info{fan_id->…}, band_info{band_id->…}, story_collectors{key->…}, item_lookup{key->{item_type,purchased}}}` |
| New-story poll (every 60 s) | `POST /fan_feed_poll` (Crumb.ajax) | `since` (newest_story_date) | `{newness, new_count}` |
| Fan collection summary (owned + wishlist + follows) | `GET /api/fan/2/collection_summary` | — | `{fan_id, collection_summary{fan_id, username, url, tralbum_lookup{key->{item_type,item_id,band_id,purchased}}, follows{following{fan_id->true}}}}` (1655 items for this account) |
| Wishlist add / remove | `POST /collect_item_cb` / `POST /uncollect_item_cb` | `fan_id, item_id, item_type ("a"/"t"), band_id` (+`ref_username`) | `{ok}` |
| Follow / unfollow artist | `POST /fan_follow_band_cb` (Crumb) | `fan_id, band_id, action ("follow"/"unfollow")` | `{ok, is_following}` |
| Follow / unfollow fan | `POST /fan_follow_cb` | `fan_id, follow_id` | `{ok}` |
| Supporters ("supported by") | `POST /api/tralbumcollectors/2/initial` (JSON) | `{tralbum_type, tralbum_id, reviews_count, thumbs_count, exclude_fan_ids?}` | `{reviews, more_reviews_available, thumbs, more_thumbs_available}`; paging via `/api/tralbumcollectors/2/thumbs` and `/reviews`; `/band_thumbs` {band_id,count} |
| Hide a new release | `POST /fan_dismiss_tralbum` (Crumb) | `for_fan_id, tralbum_id, tralbum_type` | `{ok}` |
| Fan suggestions | `GET /fan_suggestions`, `POST /hide_fan_suggestion` | `for_fan_id` (+`suggested_fan_id`) | |
| Follow genre | `POST /api/genrepreferences/1/fan_follow_genre` | `discover_id, action` | |

Story entry shape (`story_type` seen: `fp` fan purchase, `nr` new release, `np` new-release/preorder; code also knows `fw`, `df`, `bp`, `fs`):
`{story_type, story_date, fan_id, band_id, band_name, band_url, item_id, item_type, item_title, item_url, tralbum_id, tralbum_type, album_id, album_title, item_art{art_id, thumb_url, url}, featured_track, featured_track_title, featured_track_duration, price, currency, is_purchasable, is_preorder, download_available, also_collected_count, tags[{name, norm_name, isloc}], label, url_hints{subdomain, slug, custom_domain}, why}`

CSRF: POSTs made through `Crumb.ajax` add a crumb from `#pagedata` / `/api/crumbs`; a content script can reuse the page's `Crumb` in the main world or replay the crumb header.

## Image URL conventions

`https://f4.bcbits.com/img/a{art_id}_{size}.jpg` for album art, `https://f4.bcbits.com/img/{image_id}_{size}.jpg` for fan/band photos.
Sizes seen: `_42` 50px avatar, `_50` 50px, `_3` 100px, `_15` 135px, `_9` 210px, `_4` 300px, `_16` 700px, `_10` 1200px, `_0` original.

## Files in this folder

- `capture/feed-dom.html` — full DOM snapshot with declarative shadow DOM (scripts and the data blob stripped)
- `feed-snapshot.html` — the same, rewired to local CSS/images, used to render the screenshots
- `screens/` — rendered 1440px screenshots (full page and above the fold)
- `assets/` — album art, avatars and the UI sprite referenced by the first stories and the new-releases block
- `global.css`, `fan_dash.css`, `fan_dash.js` — Bandcamp's own bundles at capture time
