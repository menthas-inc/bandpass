# 016 Your scenes, feature spec

Status: built 2026-10-19 at the person's request. Development build only, like 015: the scores come from the laptop.

> **Superseded by 026 slice A (built 2026-12-03):** Your scenes is no longer an order on a fan's collection tab; Your taste stands in its place, and a stored choice of Your scenes reads as purchase order with its filters kept. The scenes, their nightly file and the server's `/scenes` route stay (`docs/specs/026-sort-by-taste/`).

## Why

The person shares one scene with many fans whose other scenes they don't care for. Overlap alone can't tell those apart. The offline study (`ml/research/lead/scenes/RESULT.md`) found co-purchase communities at three nested altitudes and scored albums by mixing them: P(broad) P(mid | broad) P(niche | mid). Forward in time this beat any single level (recall@100 5.14 against 4.56 for the niche level alone). The person wants a fan's collection sorted by their own scenes, to see what of it lands where they listen.

## What

- **AC-1** In the development build, a fan page's collection row offers a fourth order, **Your scenes**, after Purchase order, Supporters and Bought by fans you follow. The store build never shows it.
- **AC-2** Your scenes puts the albums closest to the person's scenes first: each album's percentile in the person's scene tree, from the local service (`http://127.0.0.1:8787/api/scenes`). A track sorts by its album. Pressing it again runs the other way, as every order does.
- **AC-3** An item the scenes do not cover (an album with fewer than five buyers in the crawl, or none of its data held) sorts after every scored item in either direction, as an unknown value does in the other orders. Ties keep purchase order.
- **AC-4** The scores are fetched once per page visit, through the background worker; the page never calls the local service itself. With the service down the order still shows, every item counts as unknown, and the heading says the scenes did not load.
- **AC-5** Like the other orders, Your scenes needs the whole collection read before it can sort it all.

## Out of scope

- Band and label pages. They have no order control, and Bandpass does not reorder Bandcamp's own grid. A Bandpass grid on them is its own spec.
- Showing the scene on a card.
