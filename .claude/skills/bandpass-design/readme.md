# Bandpass design system

The visual system for **Bandpass**, a Chrome extension that adds a player and a
reordering layer to Bandcamp. Everything here exists to sit *on top of*
bandcamp.com without pretending to be part of it.

Two pages are designed and built. On the fan feed, direction **1A**: Bandpass stays in the
page margins and Bandcamp's 975 px block never moves. On the wishlist and collection grids,
treatment **2C**: no container and no ochre edge on the card, only a hairline and the type
switch, with ochre spent on what you can click. `docs/IMPLEMENTATION.md` is the handoff.

| Folder | What's in it |
|---|---|
| `brand/` | The mark, lockups and identity rules. `brand/BRAND.md` is the spec. |
| `styles.css` | Tokens. `--bp-*` ours, `--host-*` Bandcamp's measured values, `--mark-*` and kit metrics the injection convention. |
| `foundations/` | Tokens, the host page's vocabulary, and the convention for marking what we add. |
| `reference/` | The fan feed as captured 2026-09-07: anatomy, sizes, data, constraints. |
| `surfaces/` | Where an extension may draw: injected zones, popup, side panel. |
| `explorations/` | Direction studies. `feed-directions.html` is the three-way comparison, kept as a record. |
| `kit/` | The components. |
| `docs/` | `FEED_REFERENCE.md` (the captured page and its endpoints) and `IMPLEMENTATION.md`. |

## Marking what Bandpass adds

Ochre `#BA7517` marks everything we own, and nothing else — it is the only accent in
the system, including in the diagrams. Bandcamp's own controls stay in their blue
`#0687f5`: colour tells the user where the click goes. Three tiers — a block we own
(ochre top edge), a row on a host surface (ochre left edge), and a bare glyph chip on
host content. Never a radius, a shadow or a second accent.
See `foundations/injection-marker.html`.

## Components

Every component styles itself inline. Nothing in the kit ships a stylesheet or a class
name, because injected UI has to survive Bandcamp's 291 KB of CSS — and Bandcamp
Enhancement Suite's — without collisions in either direction.

| Component | What it is |
|---|---|
| **PlayerBar** | The fixed bottom bar, 104 px: art, metadata, transport, wishlist, open-in-tab, drawer pills, and the scrubber on a full-width row of its own. |
| **Scrubber** | The seek control. 40 px of hit area, rail thickens under the pointer, hover preview, arrow keys ±5 s and shift-arrow ±30 s. Dark and light tones. |
| **QueueDrawer** | Up next. Two columns, opens upward from the bar so the feed never reflows. |
| **AlbumDrawer** | The current track's album in full, so the other eight tracks are one click away. |
| **FilterRail** | The 216 px gutter rail: **New only**, order, range, filters, and **Who bought** — the heaviest buyers ranked and deselectable, with the tail folded into "Everyone else". |
| **FeedMarks** | `StoryBadge` (supporters total, then how many you follow), `TrackCount` (album track count, nothing for singles), `NowPlayingCover` (the play cover on host artwork) and `FeedReceipt` (the row above a reordered list). |
| **WishlistExtras** | Zone C on the wishlist and collection grids: artist/label link, the uniform-height track list with per-track buying on hover, and the release cart row. Inserted above Bandcamp's own hover row, which keeps the wishlist toggle where it has always been. |
| **WishlistToolbar** | Zone B, the row between the tabs and the grid: play all, the counts, and the order chips (disabled until the rail comes to this page). |
| **Glyphs** | The icon set: transport, wishlist, external, close, and the Bandpass mark. |

`kit/overview.html` assembles the feed on its real geometry and `kit/wishlist-overview.html` the wishlist grid — start there.
`kit/demo-data.js` holds the sample track, album, queue, fan and filter data the cards use.
`kit/host-replica.css` and `kit/wishlist-replica.css` are the Bandcamp feed and fan pages rebuilt from the reference measurements; `kit/wishlist-data.js` holds the sample wishlist.
`kit/theme.js` mirrors the token values the components inline.

## Using the kit

```html
<script src="_ds_bundle.js"></script>
<script>
  const { PlayerBar, Scrubber, FilterRail } = window.BandpassDesignSystem_a6f1cc;
</script>
```

React 18 must be on the page first. Mount points, data sources and the state Bandpass
has to keep for itself are in `docs/IMPLEMENTATION.md`.
