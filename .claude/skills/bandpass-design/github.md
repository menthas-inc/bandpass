repo: menthas-inc/bandpass_extension
branch: main
path: research/

## Last sync

date: 2026-09-09T01:31:06Z

### Updated in this project

- Read the wishlist grounding: `WISHLIST_REFERENCE.md`, `PLACEMENT_OPTIONS.md` (with the person's decisions), `zones.html`.
- Copied `screens/zones-1440.jpg` and `screens/wishlist-fold-1440@2x.png` into `research/wishlist/screens/`.
- Added `explorations/wishlist-directions.html` — three card treatments (2a/2b/2c) plus the page in place with the E1 bar.
- Noted that the shipped `PlayerBar` is 774 px centred; added a `width` prop for it.
- Chose **2C** and built it: `WishlistExtras`, `WishlistToolbar`, `NowPlayingCover`, and `kit/wishlist-overview.html`.
- Added per-track buying (`item_type=t`) alongside the release control.

## Screen map

| Screen | Built from |
|---|---|
| `explorations/wishlist-directions.html` | `research/wishlist/WISHLIST_REFERENCE.md`, `research/wishlist/PLACEMENT_OPTIONS.md`, `research/wishlist/zones.html`, `research/wishlist/screens/zones-1440.jpg` |
| `explorations/feed-directions.html` | `research/feed/FEED_REFERENCE.md` (direction 1A, resolved) |
| `kit/wishlist-overview.html`, `kit/WishlistExtras/`, `kit/WishlistToolbar/` | `research/wishlist/WISHLIST_REFERENCE.md`, `research/wishlist/PLACEMENT_OPTIONS.md` |
| `kit/*` (feed) | `src/rail/`, `src/player/`, `src/marks/`, `src/host/` |
