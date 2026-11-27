# 015 Local, feature spec

> **Replaced by 023 (2026-11-27).** Local is now **For you**, the only list of the recommendations tab, in every build that has a server and only while this browser is connected to it; the laptop's service is no longer asked (`docs/specs/023-for-you/`). AC-2 to AC-6 carry over with the server in the laptop's place and "from your list" as the fallback reason; AC-1 and AC-7 are moot (no What control); New to me is no longer out of scope.

Status: built 2026-10-19 at the person's request. Development build only: it never ships in the store build. It builds on 014's sources and logs.

## Why

The person runs a recommender on their laptop over the whole crawled dataset (`ml/local/recs.py`). Each night it trains and predicts with a two-stage model: candidates from the co-purchase walk, EASE and new releases, then a LightGBM ranker. On held-out fans it gave recall@100 11.6, against 5.4 for BLEND, forward in time. The person wants to listen to its list, buy from it and judge it inside Bandcamp, beside the extension's own sources, with its plays measured apart.

## What

- **AC-1** In the development build, the rail's What control offers **Local** after Albums, Labels and Fans. The store build never shows it.
- **AC-2** Build with Local asks the local service for the person's list (`http://127.0.0.1:8787/api/recs`, the address the development manifest already reaches for the research crawl). It does not run the in-browser model. The list is drawn as release cards, in the service's order, with up to 200 cards.
- **AC-3** Each card's reason is the local model's first reason, for example "you own 2 from this band" or "new: first sold 9 days ago, 41 buys this week". With no reason it reads "from your local model".
- **AC-4** A card the extension knows nothing about is drawn from its album and band ids. The feed asks Bandcamp for its title, art and tracks as it does for any other card, under the same budget. Play, the lead track, the heart and the cart work as on any recommendation card.
- **AC-5** The service's answer is validated at the boundary: numeric ids, a bounded list and bounded reason text. An unreachable service or a malformed answer fails the Build with a reason ("Local: the service did not answer"), and the previous list stays.
- **AC-6** Plays carry the origin `local@1`, and the Build log records `local`. The metrics page shows Local beside the other sources.
- **AC-7** Taste and Seed do not apply to Local: the list is the service's.

## Out of scope

- Running the local model in the store build, or any server: the list comes from the person's own laptop only.
- New to me, the coin slot and the fan cards for Local.
- Writing the service's list into the graph store.
