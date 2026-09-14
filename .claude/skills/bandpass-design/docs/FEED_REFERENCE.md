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
| Item art | `.story-innards .tralbum-art-container` holding `img.tralbum-art-large` | 300 x 300 (`_4.jpg`) | the whole container is Bandcamp's play trigger (`data-clickstat="fanfeed_play"`); big play button overlay bottom-left. `.collection-item-art` is the sidebar's new-release `<img>`, not the story art. |
| Item title | `.collection-item-title` | 14px/16px 700 rgb(80,89,88) in a story (1.1667em on the 12 px base; the sidebar's h3 is 12px) | `.collection-item-artist` 12px/400 |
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
| Story types seen 2026-09-08 (`li.story` class): `fp` fan purchase (`data-itemtype` `a`/`t`), `bp` band post (`data-itemtype="b"`), `np` new post (no item attributes), `p` package. Only `a`/`t` stories are release stories; the others are left where they are and counted. | | | |
| Rate observed 2026-09-08: about 100 Bandpass requests (feed updates, collectors, tralbum details) two seconds apart in ten minutes, every one 200; no 429 seen yet. The one 503 in the session was Bandcamp's own `stream_redirect`. | | | |
| Older stories (infinite scroll) / refresh | `POST /fan_dash_feed_updates` (form-encoded) | `fan_id`, `older_than` (unix seconds) | `{ok, stories{entries[20], oldest_story_date, newest_story_date, track_list[], feed_timestamp}, fan_info{fan_id->…}, band_info{band_id->…}, story_collectors{key->…}, item_lookup{key->{item_type,purchased}}}` |
| New-story poll (every 60 s) | `POST /fan_feed_poll` (Crumb.ajax) | `since` (newest_story_date) | `{newness, new_count}` |
| Fan collection summary (owned + wishlist + follows) | `GET /api/fan/2/collection_summary` | — | `{fan_id, collection_summary{fan_id, username, url, tralbum_lookup{key->{item_type,item_id,band_id,purchased}}, follows{following{fan_id->true}}}}` (1655 items for this account) |
| Wishlist add / remove | `POST /collect_item_cb` / `POST /uncollect_item_cb` | `fan_id, item_id, item_type ("a"/"t"), band_id` (+`ref_username`) | `{ok}` |
| Follow / unfollow artist | `POST /fan_follow_band_cb` (Crumb) | `fan_id, band_id, action ("follow"/"unfollow")` | `{ok, is_following}` (round trip confirmed live by the person 2026-09-08, both ways) |
| Follow / unfollow fan | `POST /fan_follow_cb` | `fan_id, follow_id` | `{ok}` |
| Add to cart | `POST /cart/cb` (form, `req=add`) | see `research/wishlist/WISHLIST_REFERENCE.md` (observed live 2026-09-08; no crumb, no client id from fan pages) | `{req, id, …cart summary}` |
| Supporters ("supported by") | `POST /api/tralbumcollectors/2/initial` (JSON body) | `{tralbum_type, tralbum_id, reviews_count, thumbs_count}` | `{thumbs[{fan_id, name, username, image_id, item_id, item_type, mod_date, token, why, fav_track_title}], more_thumbs_available, reviews[], more_reviews_available}`. Probed 2026-09-08: `thumbs_count: 500` returned all 48 supporters of an album in one call with `more_thumbs_available: false`; with `thumbs_count: 5` the rest came from `POST /api/tralbumcollectors/2/thumbs` `{tralbum_type, tralbum_id, token: <last thumb's token>, count}` → `{results[], more_available}`. A track's list is separate from its album's (5 versus 48 here). Fixture capture 2026-09-08 (`supporters-initial.json`, `supporters-thumbs.json`, thumbs_count 5): an album's list also carries buyers of its physical packages with `item_type: "p"` and the package's `item_id`; they count as supporters of the item. `initial` keys: `thumbs, reviews, more_thumbs_available, more_reviews_available`; `thumbs` keys: `results, more_available`. |
| Hide a new release | `POST /fan_dismiss_tralbum` (Crumb) | `for_fan_id, tralbum_id, tralbum_type` | `{ok}` |
| Fan suggestions | `GET /fan_suggestions`, `POST /hide_fan_suggestion` | `for_fan_id` (+`suggested_fan_id`) | |
| Follow genre | `POST /api/genrepreferences/1/fan_follow_genre` | `discover_id, action` | |
| Release details (probed 2026-09-08 from the feed page, same-origin, cookie session) | `GET /api/mobile/24/tralbum_details?band_id=&tralbum_type=a|t&tralbum_id=` | query params | `{id, type, title, art_id, band{band_id,name,image_id,location,bio}, tralbum_artist, album_id, album_title, release_date, label, label_id, price, currency, is_purchasable, is_preorder, free_download, has_digital_download, num_downloadable_tracks, tags[], package_art[], package_details_lite{}, featured_track_id, tracks[{track_id, title, track_num, duration, band_id, band_name, album_id, price, currency, is_streamable, streaming_url{mp3-128}, has_lyrics}], about, credits, streaming_limit}`. One call gives the whole release: the track count for `TrackCount`, the track list and stream URLs for the album drawer. Observed 2026-09-08 from the feed: `tracks[].streaming_url["mp3-128"]` is `https://bandcamp.com/stream_redirect?enc=mp3-128&track_id=…&ts=…&t=…` (signed, on bandcamp.com itself), which 302s to `t4.bcbits.com`; `is_streamable` and `streaming_limit` (3) come with it. |

Story cards carry their type as the second class on the `li` (`li.story.fp`, `.nr`, `.np`, `.bp`; observed 2026-09-08 on a 170-card page: 153 fp, 8 nr, 8 np, 1 bp). `np` is not a preorder: observed live it is the compact "<fan> also bought <item>" purchase notice, a `.story-innards` with no item attributes, no art and no collect block, so it is never a card to Bandpass (counted with the other types). A release card (`nr`) has `data-story-band-id` and `data-story-tralbum-key` but no `data-story-fan-id`, the same `.story-innards` with the item attributes, a sidebar reading "Following" with no fan avatar, and a title "<band> released an album." Fixture: `src/host/__fixtures__/story-nr.html` (derived, see its header).

Story entry shape (`story_type` seen: `fp` fan purchase, `nr` new release, `np` the compact "also bought" purchase notice (corrected 2026-09-08; was read as new-release/preorder); code also knows `fw`, `df`, `bp`, `fs`):
`{story_type, story_date, fan_id, band_id, band_name, band_url, item_id, item_type, item_title, item_url, tralbum_id, tralbum_type, album_id, album_title, item_art{art_id, thumb_url, url}, featured_track, featured_track_title, featured_track_duration, price, currency, is_purchasable, is_preorder, download_available, also_collected_count, tags[{name, norm_name, isloc}], label, url_hints{subdomain, slug, custom_domain}, why}`

CSRF: the page publishes its crumbs in `<meta id="js-crumbs-data" data-crumbs='{"collect_item_cb": "…", "uncollect_item_cb": "…", "fan_follow_band_cb": "…", "fan_feed_poll": "…", …}'>` (keys are paths without the leading slash; observed 2026-09-08). `Crumb.ajax` appends `crumb=<value>` to a POST's form body and, on an answer `{error: "invalid_crumb", crumb}` (403 or 400), retries once with the fresh crumb. A content script reads the meta tag from the isolated world and replays the same protocol; a POST without a crumb is answered 400 with a `null` body.

## Image URL conventions

`https://f4.bcbits.com/img/a{art_id}_{size}.jpg` for album art, `https://f4.bcbits.com/img/{image_id}_{size}.jpg` for fan/band photos.
Sizes seen: `_42` 50px avatar, `_50` 50px, `_3` 100px, `_15` 135px, `_9` 210px, `_4` 300px, `_16` 700px, `_10` 1200px, `_0` original.

## Files in this folder

- `capture/feed-dom.html` — full DOM snapshot with declarative shadow DOM (scripts and the data blob stripped)
- `feed-snapshot.html` — the same, rewired to local CSS/images, used to render the screenshots
- `screens/` — rendered 1440px screenshots (full page and above the fold)
- `assets/` — album art, avatars and the UI sprite referenced by the first stories and the new-releases block
- `global.css`, `fan_dash.css`, `fan_dash.js` — Bandcamp's own bundles at capture time
