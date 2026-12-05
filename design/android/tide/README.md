# Bandpass for Android: design handoff (Tide)

Answers `design/android/HANDOFF.md` in menthas-inc/bandpass_extension. Personal app, one Pixel 9, dark only.

Contents:
- `Tide.html`: every screen, open in a browser and pan. Frame numbers below refer to it.
- `tokens.json`: colours, type, radii, sizes, background recipe.
- `icons/`: 24 dp glyphs (SVG, `currentColor`). Import as vector drawables.

Fonts: Bricolage Grotesque (400, 500) and IBM Plex Mono (400), both OFL, bundled as `res/font`. Placeholder art in the mock is gradients; the app uses Bandcamp art by `art_id`.

## The fork: native Compose

The design assumes Jetpack Compose. It leans on bottom sheets, predictive back, a shared-element transition from mini player to player, and Media3 for the session, notification and Auto. None of the desktop kit is reused; it is vocabulary only.

## Answers to the eight questions

1. **Navigation.** No bottom bar. Home (01) is the hub: search, Feed, Owned, Wishlist, Playlists, Artists & labels. Every page is a full screen on a back stack with predictive back. The mini player floats above every page and expands into the player (02) with the art as a shared element; swipe down or the chevron collapses it.
2. **Feed on a narrow screen.** List rows, 76 dp art (05). Above the list: sort button, range segment (24h · 7d · 30d · All), filter-sheet button, then live filter chips with counts. The sheet (06) is the desktop rail: Order, Range, Filters, Who bought, Mark all as seen, Rebuild feed.
3. **What ochre means.** Nothing in the app. Ochre stays in the brand mark and app icon. In the UI one accent, rose `#F2B9A5`, marks what you can press and what is yours (playing, wishlisted, in a playlist).
4. **The heart.** Outline = not wishlisted, filled rose = wishlisted. Optimistic: fills on press. Pending: filled at 50 % alpha until the call returns. Failed: reverts to outline and a snackbar "Couldn't update your wishlist · Retry". Same on releases and on tracks.
5. **Album view.** Full screen (11). Header art 140 dp, title, artist link, label link, year · tracks · length. Play, album heart, add album to playlist. Each track row: number, title, duration, heart, add-to-playlist. Opened from a feed story, the story's track (the lead track) is the highlighted row and is scrolled into view.
6. **Freshness.** Feed header reads "Updated 12 min ago" with a refresh button; Home's feed card shows the same age. Refresh on open, while playing, and by the background job. Recommendations are not in this design (see Open).
7. **Auto tree.** Four tabs: Playlists (opens first), Feed, Wishlist, Owned. Each opens a list of releases or playlists, then tracks. Search is Auto's voice search.
8. **Following.** Out for v1. No follow buttons anywhere.

## Screens

| # | Screen | Notes |
|---|---|---|
| 01 | Home | Superseded 2026-12-05 by direction C (`design/decisions.md`): search and gear; This week (heard, hearted, bought, fourteen weeks with months); Feed and For you with Play on fanned covers; Radio to come; the shelf, untitled (Owned, Wishlist, Playlists, each with a `shelf-*` icon); History, Following, Recent lists. |
| 02 | Player | Art and title top half; everything pressable in the lower half. Artist and album are links (20 sp, 52 dp tall). Heart 64 dp target. Waveform scrubber. Transport 64 · 84 · 64. "Add to playlist": top three as 56 dp name-only buttons + ••• for the rest. Queue top right. |
| 03 | Player, added | Tapped playlist fills rose with a check; label reads "Added to Road trip · Undo" for ~4 s. Tap a filled button again to remove. |
| 04 | Playlist sheet | Half sheet. New playlist (inline name field, adds the song on create), top three, divider, the rest by most recently added-to. Stays open after a tap so a song can go in several. Names only, with song counts. |
| 05 | Feed | See question 2. Row: art, title, artist, story line (new release / supporter thumbs, followed fans first, "and N others · K you follow"), heart, play. Tap row opens album. |
| 06 | Feed sheet | Order list, chosen row tinted with a direction arrow; tap again reverses. Range. Filter switches with counts: Unheard only, New releases only, Not in my collection, Purchasable, Albums only. Who bought: fans with counts and switches, All · None, Everyone else. Footer: Mark all as seen, Rebuild feed (filled when order or range changed). Filters and fans apply live. |
| 07 | My collection · Owned | Segmented Owned / Wishlist / Playlists. Sort: Purchase order, Supporters, Bought by fans you follow. Filter: Albums only. Two-column grid, play button on art. |
| 08 | My collection · Wishlist | Sort: Date added, Supporters, Bought by fans you follow. Filters: Purchasable, Albums only. List rows with type, tracks and price (information only, no cart). Filled heart removes. Preorders can't play. |
| 09 | My collection · Playlists | New playlist; "On the player and in the car" group (the top three, drag to reorder or replace); all playlists by recently added-to. |
| 10 | Search | Bandcamp search; chips All · Artists · Albums · Tracks · Labels. Track rows have play, heart, add-to-playlist. |
| 11 | Album | See question 5. Unstreamable tracks greyed, add disabled, heart still works. |
| 12 | Artist | Photo, name, location and label, Play all. Sort: Newest first, Supporters, Fans you follow. Filters: Unheard, Albums only, Not owned. Grid. |
| 13 | Label | As artist, plus a row of the label's artists. Releases as a list. |
| 14–15 | Auto now playing | Custom actions: Heart, then playlist slots 1–3. See Auto below. |
| 16 | Auto tree | See question 7. |
| 17 | Lock screen | Two custom actions: Heart and Add to playlist slot 1. |

Sort convention everywhere: one sort button shows the current order; it opens a sheet with the page's orders; tapping the chosen order again reverses it (arrow flips). Filter chips toggle in place and show how many items each keeps.

## Playlists

Bandcamp has no playlists. They are Bandpass's own, stored on the phone (Room): id, name, ordered track keys (`band_id`, `tralbum_id`, `track_id`) plus title, artist and art id so rows render offline. Stream URLs are fetched at play time as for any track.

"Top three" is one ordered list of playlist ids shared by the player, Auto and the notification. Default: the three most recently added-to. Once the person drags in the Playlists tab, it is pinned and stops following recency. Slot 1 is the notification's action.

## Android Auto and the notification

- Now playing: four custom actions in this order: Heart, Playlist 1, Playlist 2, Playlist 3. Labels are the playlist names; icons are `playlist-slot-1..3` so they stay distinct where a head unit shows icons only. When the current track is in a slot's playlist, republish that action with `check` and label "In <name>"; pressing again removes it.
- Auto decides the size and spacing of these buttons. Request the largest layout it allows; the even, large row in frames 14–15 is the intent. If fewer fit, overflow drops from the end (slot 3 first).
- Notification and lock screen: Heart and Playlist 1, same state swap.
- Icons for these surfaces must be monochrome 24 dp; use the SVGs as-is.

## Background

Every screen draws the same recipe, seeded by screen so it never changes between visits. Layers, bottom to top:

1. Linear gradient 170°, `base.top → base.mid → base.bottom`.
2. Three soft elliptical glows, alternating blue and yellow. Size 60–130 % × 24–60 % of the screen, biased to edges and corners, alpha 0.20–0.36, fading to 35 % at 40 % radius and to 0 at the edge. On the player and album, glow 1 sits behind the art at 0.42.
3. Colour split: each glow repeated in the other colour at 35 % of its alpha, offset 4–12 dp, blended `screen`.
4. Centre darken: `#03040A` at 0.6, ellipse 120 % × 80 %, so content sits on the darkest area.
5. Scanlines: 1 dp black at 0.22 every 2 dp.
6. Noise: 180 dp tile of fractal noise, alpha 0.35, `overlay`.

In Compose: one `Modifier.drawBehind` with `Brush.radialGradient` per glow (scale the canvas for ellipses), a `BlendMode.Screen` pass for the split, a cached scanline `ImageBitmap` tiled with `ImageShader`, and a noise PNG tiled the same way. Draw once per screen; nothing animates.

## States the mock doesn't draw

- **Play pending** (0.3–1 s while stream URLs load): the play button shows a thin rose progress ring; the row or card that started it shows the same ring on its play button. Prefetch the next queue item so only the first press waits.
- **Unstreamable / free-play limit reached**: row greyed, play disabled, caption "Preorder" or "Play limit reached".
- **Session lapsed**: a full-screen "Log in to Bandcamp again" with one button that opens the login WebView. Playback of what's queued continues if URLs are still valid.
- **Offline / call failed**: inline line at the top of the list, "Couldn't refresh · Retry". Keep showing the last data.
- **Empty**: Wishlist, Playlists and filtered lists say what's empty and offer the one action that fixes it ("Clear filters", "New playlist").

## Feasibility notes

- **Proven by the spike**: feed, album details and streams, wishlist heart for releases and tracks, Media3 playback, background feed fetch.
- **Not yet proven**: search, artist and label pages, the owned collection and wishlist listings on the phone. All are Bandcamp endpoints the desktop already uses (`docs/FEED_REFERENCE.md`, `docs/FAN_REFERENCE.md`, `research/band/BAND_REFERENCE.md` in the repo); check each in the WebView first.
- **Slow sorts**: Supporters and Fans you follow on Owned, Wishlist, Artist and Label need a details or supporters call per release. Run them through the same paced scheduler as the desktop, on the person's choice of that order, with a progress line under the controls ("Reading 120 of 312"). Never prefetch in the background.
- **Unheard** starts empty on the phone (no history). The chip still works; it just keeps everything at first.
- **Feed range and Rebuild** walk `fan_dash_feed_updates` backwards, paced, as on the desktop.
- **Hit areas**: 48 dp minimum. Chips (36 dp) and small controls (40 dp) are visual sizes; extend their touch targets to 48 dp.

## Open

- Recommendations ("For you") are not designed for the phone yet.
- Whether the album heart should also wishlist every track (current design: album only).
- App icon: adaptive and monochrome layers from `brand/` are still to be drawn.
