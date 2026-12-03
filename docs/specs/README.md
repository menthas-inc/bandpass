# Specs

One folder per feature: `docs/specs/NNN-feature-slug/`, zero-padded and monotonically increasing.

Each folder holds three artifacts, produced in order by `/plan-feature`:

1. **feature-spec.md**, the *what* and *why*. Product-level. No tech choices.
2. **impl-spec.md**, the *how*. Surfaces, host page dependencies, data and sync, permissions, failure modes, edge cases, and which principles apply.
3. **tasks.md**, ordered testable tasks an agent can execute, each citing the acceptance criteria it satisfies. Each task names its test first.

A feature with a visual result also gets **`docs/usability/NNN-slug.md`**, the scenarios `/usability-test` runs on the live page.

`/implement` consumes all of them. `/tweak` updates them in place for a small change.

## Host page dependencies is a required section

Every impl-spec that reads or changes anything on bandcamp.com carries a **Host page dependencies** section, written before the code. It is the contract with a site we do not control.

| Field | What to write |
| --- | --- |
| Pages | Which bandcamp.com pages the feature runs on, by URL pattern. |
| Selectors | Every DOM hook, with the fixture in `research/` that proves it and the adapter that owns it. |
| Endpoints | Every Bandcamp call: method, path, params, the observed response fields used, and what triggers it: a person's action, or a named background task. |
| Page data | Which keys of `#pagedata` or window globals are read. |
| Rate | Worst-case calls per person-action; for a background task, its priority, rate, budget and backoff under the scheduler defaults in `docs/tech/decisions.md`. |
| When it breaks | What the person sees when a selector or endpoint stops matching (BP-1), and which fixture test catches it first (BP-4). |

## Data and sync is a required section

Whenever the feature stores anything: the local shape (`chrome.storage` keys or IndexedDB stores), the server schema if any, what syncs, in which direction, how conflicts resolve, and what the person sees while the server is unreachable (BP-7). State what is *never* sent to the server (BP-3, BP-6).

## Permissions is a required section

Every manifest permission or host permission the feature adds, one line of justification each (BP-5). If it adds none, say so.

## Conventions

- Spec 001, the scaffold, is tooling and names tools in its acceptance criteria. That is the one exemption from "no tech choices" in a feature spec.

- Acceptance criteria are numbered `AC-1`, `AC-2` and are testable. If you cannot write a test for it, it is too vague.
- Every task cites the AC it serves and starts with the test that will fail until the task is done (QUAL-3).
- Empty, loading, error and "Bandcamp changed" states are explicit, not implied.
- A feature that touches more than one surface specs a track per surface: Host page, Side panel, Popup, Background, Server. It closes only when every track passes.
- Anything with a visual result cites the design: which brand token, which design-system card, which canvas sketch.

## Suggested first specs

Not a roadmap, just the order the open questions in `docs/tech/decisions.md` need answering.

1. **The scaffold.** Manifest, build with the kit compiled in, test harness with fixture loading, the adapter folder, the storage layer, one shadow-root mount that proves the gates. No feature yet.
2. **The feed adapter.** Stories and page data from the feed, the older-stories call, the collection summary, the wishlist toggle, all against the captured fixture. Plus the background scheduler, its first task (album track counts) and the per-release cache, with the scheduler defaults as acceptance criteria.
3. **Feed marks and the rail.** `StoryBadge`, `TrackCount`, `FeedReceipt` and `FilterRail` over the adapter: reorder, range, filters, "Who bought", `New only` with its seen store. Closes the seen-rule and ranking-window decisions.
4. **The player.** `PlayerBar`, `Scrubber`, `QueueDrawer`, `AlbumDrawer`, and playback continuity across navigation. Closes the continuity decision.
5. **The wishlist and collection grids.** The feed's player on the fan page, every card expanded to its tracks, one-press buying at the minimum, supporters on the art (shipped 2026-09-09 as part of v1.0; account and sync moved to 006).
6. **The server.** Planned 2026-11-17 (`006-server/`), in the slot kept for account and sync: one Railway service holding the crawl's archive, a pasted token per listed fan, the heard record on every device, the nightly lists built beside the data, then playlists, Not for me and listens; the Mac lets go of the crawl last. Five slices, each shipping alone.
7. **The discover page.** The wishlist treatment on `/discover`: the details column removed, five columns, every card with its tracks and a cart row, the player with the grid's queue order (shipped 2026-09-09 in v1.2; the earlier 007, a side-panel list, was dropped the same day).
8. **New releases from the artists and labels you follow.** On the following tab: a range, a person-pressed resumable pass over every followed band, one artist per row with release cards, the player, the cart flow, the wishlist control (planned 2026-09-09, `docs/specs/008-following/`).
9. **Recommendations.** Shipped in 2.0 (`009-recommendations/`): a second feed behind a tab in the rail, built on the device from a graph of who bought what; the collection pass, the two random-walk models, the person cards, the cards in Bandcamp's own story frame.
10. **Band-level recommendations.** Built 2026-09-14 on `feat/band-recs` (`010-band-recommendations/`): the model scores releases by the bands, labels and tags the person and fans like them buy from, with one discography call per band under a daily cap and the item walk kept as a bonus; the cards say their source.
11. **The artist and label page, and the heard mark.** Built and passed live 2026-10-14 (`011-band-page/`); the cart add and heart on a subdomain still to try: the wishlist treatment on a band's own subdomain grid, same-origin calls on the subdomain (probed), a play-only heard record drawn as one chip on every card surface, fed by Bandpass and by Bandcamp's own player on album pages.
12. **Learned recommendations.** Built 2026-10-14 (`012-learned-recommendations/`): tracks fold into albums, Albums and Labels ranked by weights learned at every Build on each fan's newest purchases (fans split by hash, the person always in training), Fans by 010's closeness; fan pages at a hundred items, the person's own collection read, close fans' follow ids; the score in the popup.
13. **Any fan's page, and a collection in any order.** Built 2026-10-15 (`013-fan-collection/`): the wishlist treatment on any fan's collection and wishlist, a fan's whole collection read a hundred at a time (on its own under 500 items, on a press above), kept thirty days in a store of its own, sorted by purchase order, supporters or the fans you follow and filtered by the feed's filters in Bandpass's own grid standing in for Bandcamp's; the live usability pass is the one open item.

14. **What the research recommends.** Built 2026-10-19 (`014-research-rankers/`), from `ml/research/FINAL.md`: the Albums list ordered by RRF(012, the RP3 walk), New to me drawn from the walk alone under Albums, an album card starting on the track fans bought most, then the featured track; a Build log, an impressions log and one coin a page between 012 and the fused order, for the online tests later. The live pass is open.
15. **Local (development build only).** Built 2026-10-19 (`015-local-source/`): a fourth What, the list from the laptop's own recommender over the whole crawled dataset (`ml/local/recs.py`, served at `127.0.0.1:8787/api/recs`), drawn as release cards with their own origin `local@1`.
16. **Your scenes (development build only).** Built 2026-10-19 (`016-scenes-sort/`): a fan page's collection sorted by the person's co-purchase scenes (three nested Leiden levels over the whole crawl, `ml/research/lead/scenes/`), from the laptop.
17. **Your scenes on band and label pages (development build only).** Built 2026-10-19 (`017-scenes-band-page/`): 013's row above a subdomain grid, the grid's own cards moved into the person's scene order and put back exactly.
18. **Bandpass for Android.** Planned 2026-10-31 (`018-android-app/`): a personal, sideloaded native app on the person's Pixel 9, drawn as Tide (`design/android/tide/`), with Bandcamp called only from a hidden web view. Three slices: A, listen to the feed (the feed kept on the phone and refreshed in the background, the album, the player, the notification, hearts, an admin screen); B, everything to dig with (orders and filters, Owned, Wishlist, search, artist, label, following); C, playlists and Android Auto.
20. **Like this on the server.** Planned 2026-11-19 (`020-like-this-server/`): a connected device asks the server for music like a seed and gets the list in one answer from the crawl's archive, the device reading only the link's lookup and, for a seed the server barely knows, one buyer list whose fan ids it sends; an unconnected device keeps 019; the phone gets the same from any release it shows, after 021. An offline comparison chooses the ranking first.
21. **For you and Not for me on the phone.** Planned 2026-11-19 (`021-phone-for-you/`): the server's nightly list as a card on Home and its own screen in the Android app, each album drawn from words the nightly adds to the list (title, artist, art, lead track, from the crawl's archive), filtered by Unheard only, New to me and New releases only; a row swiped away is Not for me, one set with the extension's through the server, honoured by the phone's feed too; plays from the list carry its code.
22. **The night's jobs, off the server.** Planned 2026-11-24 (`022-jobs-off-the-server/`): the nightly and the weekly training run on Modal from private R2 storage, at parity with today (same models, lists, cadence and device routes), the server naming each run and taking only what it asked for; the archive copied to a locked bucket; four slices, nothing removed until the last. Research on new models comes after.
23. **For you, one list.** Built 2026-11-27 (`023-for-you/`), the person's decision the same day: the recommendations tab is one list, the server's nightly one, named For you as on the phone and drawn only while the browser is connected; Albums, Labels and Fans, their knobs and the learning in the browser are removed in every build; New to me is a filter on the list; plays keep `local@1`. The graph, its collection pass and Like this stay. The live pass is open.
24. **The crawl, off the Mac.** Planned 2026-12-02 (`024-crawl-off-the-mac/`), the person's shape the same day: the server holds the queue, the rate, the listed fans' read and the planner (ported to Node, a process of its own); a small program beside a real, logged-out Chrome on the Whatbox slot makes the calls and holds one key; the Mac's `crawl.db` is frozen and its service becomes the operator's page. Four slices, the first a trial that serves the Mac's own queue from Whatbox. BP-3 amended: stream addresses are stripped where an answer is fetched, and private and hidden items are kept with their flag.
25. **The new night.** Planned 2026-12-03 (`025-new-night/`) through its tasks. Four slices (the fourth: a For you list may name a track sold on its own, devices first, then the night at the person's word). The first three: 1, a candidate model trained weekly on a GPU, checked before it serves, and a nightly file of vectors for every album and listed fan (what 026 reads), For you untouched; 2, each album's hundred nearest albums, weekly (what 027's second engine reads); 3, the new ranker behind For you, refitted weekly on each week's own kept model, replacing the served one unless worse, the night loading stand-alone tracks as the research did. Slice 3 waits on the ship gate and the person's yes.
26. **Sort by your taste.** Planned 2026-12-02 (`026-sort-by-taste/`), waiting on 025 (the new night, not yet written) for the vectors: one order, Your taste, on a fan's collection and wishlist, a band's or a label's page, the feed, discover and a Like this list, web then phone; the server scores the keys of the list being sorted (`/taste`) from the candidate model's vectors and keeps nothing; Your scenes leaves as an order, Fans like you after a measured bar on the feed. BP-3 amended: the ids of a list the person asks Bandpass to sort may reach the server.
27. **Like this: a list a request.** Planned 2026-12-02 (`027-like-this-pages/`), feature spec reviewed and gated, no impl-spec yet. Four slices: 0, the browser's own walk, its graph records and the collection pass removed in every build (the listen log kept), Like this needing the server from then on; A, nothing of a result kept, an address the extension wrote, a load that never calls Bandcamp, links to the last 20; B, three orders (List order, Blended, Your taste) from 026's scores; C, a second engine, Nearby albums, a lookup 025 slice 2 writes (its impl-spec still to come).
28. **The operator's page, hosted.** Built 2026-12-03 (`028-ops-dashboard/`): one page at `/ops` on the server, behind a password and a signed cookie, showing what the server already reports (the night's runs, the data, the models, the archive's copy, the crawl with its configuration) and able to pause and resume the crawl, nothing else. The graph is left for later.
