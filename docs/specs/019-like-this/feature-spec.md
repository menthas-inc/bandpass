# 019 Like this, feature spec

Status: reviewed 2026-11-10 (project lead, UX, host page, security), the person's answers folded in. Product-level; the how is in `impl-spec.md`. Builds on 009 (the rail's tabs, the recommendation feed, the graph), 012 and 014 (the walk, the cards, the lead track) and the feed's album runs (2026-11-10: `expand` and `featured` in the player).

> **Superseded in part by 027 slice 0 (built 2026-12-03):** AC-8, AC-12, AC-16 and AC-17 no longer hold. The browser's own walk, the seed read of fan pages, the graph and the collection pass are removed in every build; Like this is the server's list or nothing (`docs/specs/027-like-this-pages/`).

> **Superseded in part by 027 slice A (built 2026-12-03):** the kept list is gone. A list lives in the page that asked for it and is asked for again on every load; the fragment is a list's id, never a seed's words; Reset returns to the links to the last twenty requests.

## Why

The recommendations tab answers "what would I like?" from the person's whole collection. Digging often starts from one record instead: a friend's link, a track heard in a mix, an artist page open in another tab. Bandcamp's own answer is the "you may also like" strip on a release page, a handful of covers with no way to listen through them. The person wants to paste one release or one artist and get a feed of music like it, played the way the feed plays now: album by album, from the card's lead track, under the same keys.

Most of it already exists: the co-purchase graph on the device and its walk (009, 012, 014), the buyer-list call and the fan pages behind it, the recommendation cards with their track lists, the album run. The new pieces are the tab and its field, resolving a link to a release or an artist, and a walk that starts from that one seed instead of from the person.

## What

### Before the tab is built

- **AC-0** An offline check on the crawl answers whether a one-seed walk finds what fans buy: for held-out fans, seed the walk from one album they bought, hold out another bought later, and measure recall@20 and recall@100 at the extension's graph size (5,000 fans) and at a cold seed of twenty buyers, against popularity, at penalties 0.2 and 0.25. The tab is built only if the walk beats popularity with a paired lower bound above zero at both sizes; the better penalty becomes AC-9's. If the cold seed loses, AC-12 is dropped and a seed the graph barely knows says AC-13's line.

### The tab and the input

- **AC-1** On the feed page, while Recommendations is on, the rail's tabs read **Feed · Recs · Like this**. Like this has no switch of its own: it shares Recommendations' switch, its consent and its receipt. With Recommendations off, the tab bar is as it is today (none).
- **AC-2** Like this's accent is a deep blue (a new token set beside ochre and moss) on the rail while the tab is active and on the cards it draws, as moss marks the Recs tab. The playing cover, the playing and heard chips and the player bar stay ochre on every surface.
- **AC-3** The tab's controls are one labelled field (and none of the Recs tab's switches, Unheard only included), "Paste a Bandcamp link", and the status line under it. The footer reads **Find similar**, aria-disabled while the field is empty; Enter in the field is the same press; Reset clears the field, the seed and the list. Escape clears the field's draft and goes no further.
- **AC-4** The field takes a release page (`/album/<slug>`, `/track/<slug>`) or an artist's or label's page (the root, `/music`, `/releases`), on `*.bandcamp.com` or on an artist's own domain, up to 400 characters. Spaces around it, a query string, a fragment, a trailing slash and the host's case are ignored. The address is parsed on the device and never requested.
- **AC-5** Typing or pasting in the field never reaches a Bandpass shortcut or the page: digits, arrows, Space, `<` and `>` type into the field, with a track playing.
- **AC-6** Anything else (a fan page, the feed, a search page, a merch item, text that is not an address) says so under the field without a call: "Paste a link to an album, a track, an artist or a label." The field keeps its text.
- **AC-7** Find similar looks the address up with Bandcamp's own search, one call per press (never per keystroke), and takes only a result whose own address is the pasted one, host and path. The seed line above the list names it ("Like Untrue by Burial", "Like Burial"), which is the person's confirmation. When no result matches: "Bandcamp's search did not find that page.", and for an artist or label link "Bandcamp's search did not find that artist. Paste one of their release links." No list is built and the previous one stays. A second press while one is running does nothing.

### What "similar" means

- **AC-8** One Find similar at a time, and never while a Recs Build runs: meanwhile Find similar is aria-disabled with "A Recs build is running." in its status line, and Build feed is aria-disabled, a press saying "Finding similar in Like this." aloud Opening the tab never builds by itself.
- **AC-9** For a release, the list is 014's walk started from the release instead of the person: the fans in the graph who bought it (from its buyer list and their own pages), everything else they bought, each step divided by how many fans or items it spreads over, then a popularity penalty of 0.2 (AC-0, the person's call). A track counts as its album; a single track with no album seeds as itself.
- **AC-10** For an artist or a label, the walk starts from every release in the graph by that band or on that label, weighted equally, and the list leaves out everything by that band or on that label.
- **AC-11** The list leaves out the seed, what the person owns and what is hidden with Not for me, and applies 014's caps of three per band and three per label per page of twenty, up to 200 releases. Wishlisted releases stay in with the heart filled. The person's collection, Taste and Seed play no part in the order.
- **AC-12** When fewer than twenty fans with a page in the graph bought the seed (by its buyer list, read first if missing), Find similar reads more first, one call at a time under the shared scheduler (its interval, hourly budget and backoff, as 013's collection read on a press): the seed's buyer list (for an artist or label the graph does not know, its discography under 010's daily band cap, then the buyer lists of its three newest releases), then the first pages of up to twenty of those buyers the graph has not read in the last thirty days. The status line counts it ("Reading fans who bought it · 6 of 20"), and the footer reads Cancel, which stops the reading and builds from what was read. A backoff or the hour's budget says so with its wait. A navigation stops the reading; what was read stays, and the next Find similar skips it. Those fans stay in the graph, marked as read for Like this, and serve later Recs Builds too.
- **AC-13** A walk that reaches no other release says "Not enough fans who bought this are in Bandpass's data yet." and the previous list stays. A walk whose every release is owned or hidden says "Everything similar is already yours or hidden." with Hidden · Clear.

### The list

- **AC-14** While the tab is active the list stands in for Bandcamp's story list, as the Recs list does: release cards in Bandcamp's story frame, twenty a page as the person scrolls, each with its whole track list through the kit's `WishlistExtras` (no inner scroll: the 2026-11-10 live pass found a scrolling list on every stacked card took the wheel from the page), cart, heart, Not for me, follow and supporters, as the Albums cards draw them. The seed line sits in the receipt row above the list. A card's reason reads "Bought by 9 fans who bought Untrue" (or "… who bought from Burial").
- **AC-15** Plays from the list are album runs, as on the feed: a card plays its album from its lead track (014 AC-10), the album's rest queues before the next card, → steps a track, ↓ steps a card, 1 to 9 play that track of the playing album. Plays carry the origin `like@` and the model version.
- **AC-16** The list and its seed survive a navigation and a reload until the next Find similar or Reset. Switching tabs leaves both the Recs list and this one as they were.
- **AC-17** Nothing about the seed leaves the device. What is kept is the resolved seed (its key, band, title and artist) and the list, never the pasted address; both are never-sync, and Forget erases them with the rest of recommendations. Logs, diagnostics and the impressions log carry ids, positions and the origin only (BP-6); Like this writes no Build record.

## States

- **Nothing yet:** "Paste a link to find music like it." in the feed area.
- **Looking it up:** "Looking it up…" in the status line.
- **Reading fans (AC-12):** the counted status line and Cancel; the previous list stays drawn, and with no list yet the page shows the same line and Cancel (live pass 2026-11-10). The line above the list reads "Finding music like Seven · 6 of 20" until the new list lands. The line shows the count, never a time.
- **Building:** "Finding similar…".
- **Failed:** the reason in the status line (AC-6, AC-7, AC-13, a rate limit with its wait, Bandcamp changed); the previous list stays.
- **Bandcamp changed:** a search answer of an unexpected shape says "Bandcamp's search changed; Like this cannot look links up until Bandpass is updated." The other tabs work.
- Every status and failure line goes through the rail's one live region.

## Switch-off story

Recommendations off: no tabs, no field, no call; Bandcamp's story list is as it was. Like this off on its own is not a state: leaving the tab is enough, and nothing runs while it is not pressed. A failure anywhere in Like this stays inside the tab: the Feed and Recs tabs, the player and Bandcamp's page are as before, and the story list is shown again on any tab switch or teardown. Fans read for a seed stay in the graph after the switch goes off, as the pass's do, and Forget erases them with the rest.

## Out of scope

- A "More like this" button on a release or artist page: the obvious next step once the list proves itself.
- Typing a name and picking from search suggestions (the person's call: a pasted link only).
- The laptop's whole-crawl model as a source in the development build (the person's call: later, its own spec).
- A fan as the seed, several seeds at once, mixing the seed with the person's taste.
- Owned releases in the list with an owned mark (the project lead's idea, as evidence the list is good): left out as on every Recs list; a tweak if the person wants it.
- The scenes communities (`ml/research/lead/scenes/`) as a meaning of "similar": laptop-only, and no gain inside the ranker (`RESULT.md`).
- Keeping several similar lists, or naming them.
- The Recs tab's chips (Unheard only, Purchasable, Albums only, New to me) on the Like list: the tab carries the field, the status and Hidden · Clear only.
- The rail is hidden below 1,423 px wide, and Like this with it, as Recs is today.

## Decided by the person (2026-11-10)

- The seed is a pasted Bandcamp link only.
- Like this is a tab of its own in the rail, and its colour is a dark deep blue.
- A seed the graph barely knows reads up to twenty of its buyers first.
- The laptop's model waits for a later spec.

## Decided in review (2026-11-10), for the person to overturn

- **No switch of its own:** the tab rides Recommendations' switch (the project lead): its reads build the same graph Recommendations' consent covers, and with Recommendations off the graph is empty.
- **The read runs under the shared scheduler**, as 013's press-started collection read does: its two-second interval, the hourly budget and any backoff, not the collection pass's five seconds and not a preempting press that skips the budget. About 25 calls at most, under a minute.
- **AC-0 gates the build** (the project lead): 014 shipped nothing without an offline number. Run 2026-11-10 (`AC-0.md`): the walk tied a plain count among the seed's buyers and lost to a neighbourhood baseline the check should not have used; the person chose to build at β 0.2.
