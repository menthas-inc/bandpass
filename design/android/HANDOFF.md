# Bandpass for Android: design handoff

Written 2026-10-31 for the design session in Claude Design, before any spec. Read this first, then the pointers at the end.

## What this is

Bandpass on the person's phone: a personal Android app, sideloaded through adb onto one Pixel 9 (Android 17). It is never published. Chrome on Android runs no extensions, so this is an app of its own.

**The app takes over the experience.** The desktop extension is a guest on bandcamp.com: it reflows Bandcamp's pages and stays in the margins (direction 1A). The app does not show Bandcamp's pages at all, except its login page once. Bandcamp is the data source. Every screen is ours.

## Scope of the first version

In:
- **Listen**: the feed, the recommendations, an album's tracks, a queue, a player that keeps playing with the screen off.
- **Wishlist**: heart and un-heart a release (or a track) from anywhere it appears.
- **Fresh feed on open**: the app refreshes the feed in the background, so it is ready when opened.
- **Android Auto**: browse and play in the car, heart from the now-playing screen.
- **Lock screen and notification controls**: play, pause, next, previous and a heart.

Out for now: cart and checkout, downloads, following and unfollowing (open, see below), account and sync with the desktop. The phone starts with no history: no heard records, no model state.

## What the spike proved (2026-10-31, on the Pixel 9)

The spike app is in `android/`. It checked feasibility, not design.

- Bandcamp's site and its JSON calls work in an Android WebView with no bot challenge. The session stays in the app's WebView.
- The feed call, the album details call (tracks and stream URLs) and the wishlist heart and un-heart all work.
- Native playback (Media3 ExoPlayer) plays Bandcamp's streams directly, so system media controls, the lock screen and Android Auto are all open to us.
- A hidden WebView inside a background job fetched the feed with the screen off and the app closed.

## Facts that shape the design

**Timing**
- **A track needs one call before it plays.** Stream URLs expire, so each release's URLs are fetched just before play, roughly 0.3 to 1 s. Design the pending state of a play press. The next item in the queue can be fetched ahead, so only the first press waits.
- **A heart is one round trip** of about half a second. It can be optimistic, with a quiet failure state.
- **Background refresh is not guaranteed.** Android runs background jobs at most every 15 minutes, and in deep idle (phone untouched for hours) only in maintenance windows, which grow further apart. The feed should say how old it is and offer a manual refresh. It also refreshes on open and while music plays.
- **Building the recommendations is slow and paced.** It is minutes of rate-limited calls, not seconds. It needs a progress or "built N ago" state, the same as the desktop's job row.

**Content and audio**
- **Audio is MP3 at 128 kbps only.** Unowned releases may have a per-track free-play limit (`streaming_limit`); owned ones do not. Some tracks are not streamable (preorders, unreleased tracks) and are shown but disabled.
- **Art comes at any size up to about 1200 px**, by `art_id`. Fans and bands have photo ids.
- **Data available per story and release**: title, artist, label, release date, track list with durations, price and currency, who bought it (supporters, with the fans you follow first), and the story type (a new release from a band you follow, or a purchase by a fan you follow). See `FEED_REFERENCE.md`.
- **Login** is Bandcamp's own page in a WebView, once. A lapsed session needs a "log in again" state, and nothing else breaks.

## The platform's own surfaces (part of the design)

- **Media notification and lock screen.** The system draws these from the media session: art, title, artist, the transport controls, and up to two custom actions with 24 dp monochrome icons. Decide which actions (the heart is the obvious one) and draw the icons.
- **Android Auto is templated.** We choose the browse tree, the labels, list or grid per level, the subtitles, and the custom actions on now-playing (with icons). We do not draw the screens. The root holds up to four tabs, and Auto limits list depth and length while driving. Deliverable: the tree and its labels, not mockups.
- **App icon.** An adaptive icon (foreground on a background layer) and a monochrome layer for themed icons.
- **Device frame.** About 411 × 914 dp, edge to edge (the app draws behind the status and gesture bars), gesture navigation with predictive back, light and dark.

## Brand: what carries over and what is open

Still holds (`design/bandpass-brand/BRAND.md`):
- The tokens.
- Never Bandcamp's cyan, never Bandcamp's marks. The product is Bandpass, and the descriptor form is the only way the two names meet.
- Sentence case, two weights (400, 500), no italics, mono numerals for audio data.

**Open, because the reason behind it is gone:**
- **The ochre marker convention** (the ochre top edge, the left edge, ink chips) says "this part is Bandpass's" on a page that is Bandcamp's. In the app everything is ours. Decide what ochre means now, if anything: Bandpass's own judgements (recommendations, heard, scenes) as against Bandcamp's facts?
- **The `--host-*` tokens** (Bandcamp's measured type, blue and spacing) existed to match the host. Do any survive?
- **Hit areas**: the 44 px rule against Android's 48 dp minimum. Take 48 dp on the phone?
- **Material.** How far to follow Material 3 (navigation bar, sheets, motion) against the Bandpass identity. Dynamic colour (wallpaper-based) is probably off, so the brand holds.

## Desktop features to map, keep or drop

Every surface here exists on the desktop today. The specs in `docs/specs/` describe each one. The phone's first version needs the first three.

| Desktop | Spec | On the phone |
| --- | --- | --- |
| Feed with filters (Unheard only, New to me, Fans you follow bought it, Albums only, Range) and orders (each runs both ways), the receipt (counts), story badges, track counts, supporter thumbs with followed fans first, Mark all as seen | 002, 003, 009 | v1 |
| Player bar, queue drawer, album drawer (tracks, lead track), heard marks (headphones chip), unplayable tracks skipped, global volume | 004, 011 | v1 (volume belongs to the system) |
| Wishlist heart on every card | 005 | v1 |
| Recommendations, a second feed: What = Albums · Labels · Fans; New to me; each card's source; the model's score | 009, 010, 012, 014 | v1 if the build runs on the phone (open) |
| Fan card and fan pages: a fan's collection with orders and filters, a heart per row | 013 | later |
| Band and label pages, Your scenes | 011, 016, 017 | later |
| Discover | 007 | later |
| Cart, price picker | 005 | out |

## Questions for the design session

1. **Navigation.** Bottom bar tabs (Feed, For you, Wishlist, …)? Where does the player live: a mini player above the bar, expanding to full screen?
2. **The feed on a narrow screen.** A story card as a list row, or as art-first cards? Filters and orders as chips, a sheet, or a header?
3. **What ochre means** now that nothing is borrowed.
4. **The heart.** Its glyph, both states, the pending and failed states.
5. **Album view.** A sheet over the feed or a full screen? The lead track marked how?
6. **Freshness and the background job.** How the feed says its age; the recommendations' "building" state.
7. **The Android Auto tree.** The root tabs and what each opens.
8. **Following** a band or fan from the phone: in or out for v1?

## One technical fork the design may decide

The screens can be native (Jetpack Compose, the platform's own gestures and motion) or web (the kit's Preact ported, in a WebView of our own). Native fits a design that leans on Android patterns: sheets, predictive back, shared-element motion. Web reuses more of the kit. A design that reads as a native Android app points to native. Say which one the design assumes.

## Read next

- `design/bandpass-brand/BRAND.md`, the identity.
- `.claude/skills/bandpass-design/styles.css` (tokens), `kit/` (the desktop components, for vocabulary rather than layout), `docs/FEED_REFERENCE.md` (the data).
- `docs/specs/004-player/feature-spec.md`, `005-wishlist/feature-spec.md`, `009-recommendations/feature-spec.md`, for behaviour the phone keeps.
- `design/decisions.md`, for why the desktop looks the way it does.
