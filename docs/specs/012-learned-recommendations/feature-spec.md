# 012 Learned recommendations, feature spec

> **Superseded by 023 (2026-11-27).** Albums, Labels and Fans are removed in every build and no model is learned in the browser: the tab is one list, For you, from the Bandpass server (`docs/specs/023-for-you/`). Still in force: tracks folded into albums and the graph the walk reads (Like this), the per-source metrics and the plays' origins, the fan pages at a hundred items, the person's own collection read.

Status: built 2026-10-14 at the person's request (live pass with the person still to run), from the research session of the same day (the album fold, the sparsity measurements, the framing and its critique). Product-level; the how is in `impl-spec.md`. Replaces 009's walk and 010's band model as the sources of release recommendations; 010's fan model stays the source of Fans.

## Why

The graph measured on the person's account (2026-10-14, 5,000 fans): 79% of items are known to one fan only, 71% after folding tracks into albums by art, 53% at band level. Each fan's page held 20 items, about half of what the graph knew of them was the person's own collection reflected back, and labels and tags were known for 184 and 667 items of 72,000. The person buys tracks (1,478 of 1,688 items), so item-level overlap with anyone is thin by construction. The model's constants were set by hand and its held-out score sampled four purchases: nothing could say whether a change helped.

Bandcamp's own collection answer carries the album, the label and the genre of every item, and answers a hundred items per call. Folding tracks into albums, backing off to band, label and genre, and learning the weights of the existing signals on a task with thousands of cases (each fan's newest purchases, predicted from their older ones) answers both problems.

## What

- **AC-1** A fan page is read a hundred items at a time and keeps each item's album id, label id and label name, and genre id beside what it kept before.
- **AC-2** The person's own collection is read the same way, in pages of a hundred, at most once a week, so every owned track knows its album.
- **AC-3** For a close fan, the fans they follow are kept as ids, up to a hundred, in one call. A followed fan's page is no longer fetched.
- **AC-4** At Normal and Wide, one fan page call in five goes to an exploration fan (a buyer the per-item limit left out, in a fixed hash order) while exploration fans are under a fifth of the fan cap. Exploration fans are evicted last.
- **AC-5** Tracks fold into albums. A fan has an album when they have it or any of its tracks; an album's buyers are the union of its own and its tracks' buyers; its popularity is the sum of the known supporter totals.
- **AC-6** **Albums**: releases are ranked by learned weights over nine signals: the walk (fans who bought what you bought, and what else they bought), popularity, your own count of the album's band and label and your share of its genre, the walk's mass on its band, label and genre, and fans you follow (or who follow what you follow) among its buyers.
- **AC-7** The weights are learned at every Build. Fans are split eighty to twenty by a fixed hash of their id: the first group trains, the second is scored and never trained on. The person is always in training, at a fifth of the weight. A fan's targets are the newest fifth of their page (at most ten albums); their history is the older rest; a fan never reaches its own targets through the graph.
- **AC-8** **Labels**: labels are ranked the same way at label level (the walk over labels, popularity, your share of their genre, the walk's mass on that genre, the social term), learned and scored on the same split. The feed lists the top labels' releases you do not own, at most three per label, each card reading "on <label>".
- **AC-9** **Fans**: unchanged (010's closeness over bands, labels and tags).
- **AC-10** The rail's What reads **Albums · Labels · Fans**. There is no Both. Albums is the default.
- **AC-11** Each Build stores its score: recall at 20 and at 100 and nDCG at 20 over the test fans, ranked against everything the model would have shown them (a target it never reached counts as missed), the share of targets reached at all, the same for the test fans closest to you, your own figure (marked as trained on), and the number of training cases.
- **AC-12** The popup shows the last build's score under the Recommendations line: "Albums model · recall@20 0.18 ±0.01 · 600 test fans", then "close fans 0.24 · you 0.31 (trained on) · reached 72 %".
- **AC-13** Taste shifts the learned popularity weight at serving only: Familiar toward popular, Adventurous away from it, Balanced as learned. Seed narrows the history to the window and the candidates to what was bought or released in it, as before.
- **AC-14** A card's reason names the term that carried its score: the band ("more from X · N fans like you buy from them"), the label, the walk ("N fans like you"), or the genre ("shares tags with N of yours").

- **AC-15** Every play started from a list carries the list's origin into the listen log: `albums@<version>`, `labels@<version>`, `fans@010`, or `feed` for Bandcamp's own feed played through Bandpass; auto-advance within the run keeps it; a track queued from a list carries that list's origin (2026-12-01: `feed`, the one page that queues; until then it carried none, as does one queued with no list named). A play counts once it passes the seen mark (three seconds); seeing a card is not a play (the person's call, 2026-10-14: seeing is noise).
- **AC-16** Wishlist adds (a Bandpass press at once; any other, at the next collection summary) and cart adds are logged with their times. Purchases come from the collection summary's purchase times.
- **AC-17** The report, per origin over thirty days: albums played, listen time per album, full listens, early skips (never past thirty seconds), and the shares wishlisted or carted within seven days and bought within thirty. A track folds into its album, and each outcome goes to the album's latest play before it.
- **AC-18** The development build shows the report as a table on the options page, with a "Recommendation metrics" link in the popup. The model's version goes up whenever a model changes, so versions compare side by side.

## Not in this spec

The personal calibration on the listen log (needs months of plays and randomised slots), factorisation with side features, the skips as negatives.

## Decided with the person (2026-10-14)

- Buyer lists fold by union, popularity by the sum of totals; no call for an unknown track.
- Fan pages at a hundred items; follow lists as ids only, no profile walked.
- The split is by fan, the person always in training. The learned model replaces the sources; it is not ranked against them.
- Albums, Labels and Fans are three separate sources, three buttons, no Both.
