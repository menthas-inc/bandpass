# 017 Your scenes on band and label pages, feature spec

Status: built 2026-10-19 at the person's request, extending 016. Development build only: the scores come from the laptop.

> **Superseded by 026 slice A (built 2026-12-03):** Your scenes is no longer an order on a band's or a label's page; the row offers Bandcamp's order, Random and Your taste, wherever the build has a server (`docs/specs/026-sort-by-taste/`).

## Why

016 sorts a fan's collection by the person's co-purchase scenes. The person wants the same on a band's or a label's own page (011's subdomain grid). There a label's catalogue can run to hundreds of releases, and only a few of them sit in the person's niches.

## What

- **AC-1** In the development build, a row above a band or label page's music grid offers two orders: **Bandcamp's order** (the default) and **Your scenes**, and since 2026-11-10 a third, **Random**, which moves the same cards into a shuffle and draws a new one on each press. It is 013's collection row: our block, with the ochre top edge.
- **AC-2** Your scenes puts the releases closest to the person's scenes first: each album's percentile in their scene tree, from the laptop's service through the worker (016). Pressing it again runs the other way. A release the scenes don't cover sorts last in either direction, and ties keep Bandcamp's order.
- **AC-3** **The takeover (BP-1).** The order moves the grid's own `li` cards within `ol#music-grid`: the same nodes, so every Bandcamp control and every 011 control on them keeps working. Nothing else in the grid moves except as a consequence. Bandcamp's order, switching Bandpass off, or leaving the page puts every node back exactly where it was.
- **AC-4** Cards the grid gains while Your scenes is on are sorted in.
- **AC-5** With the service down, the row says the scenes did not load and the grid stays in Bandcamp's order. It says so once Your scenes is the chosen order, not before; when the server has built no scores for the fan yet it says that instead (006, 2026-11-19).
- **AC-6** The choice is not kept between visits: a page always opens in Bandcamp's order.

## Out of scope

The store build; filters on band pages; marking a card's scene.
