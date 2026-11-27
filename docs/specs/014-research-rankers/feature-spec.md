# 014 What the research recommends, feature spec

> **Superseded in part by 023 (2026-11-27).** The fused Albums order, New to me's own walk list and the coin per page (AC-2, AC-6 to AC-9) are gone with the Albums source: the tab is one list, For you, from the Bandpass server, New to me a filter on it, no random slot (`docs/specs/023-for-you/`). Still in force: the Build and impression logs (AC-1, AC-3 to AC-5, a Build's slots now empty) and the lead track (AC-10).

Status: planned 2026-10-19 from the offline research's final report (`ml/research/FINAL.md`, in the main checkout, not in git): its hypotheses 1 and 2 and its table "Online tests the extension could ship". Product-level; the how is in `impl-spec.md`. Builds on 012 (the learned Albums model, fixed in 9baee32 as "012.2") and 012's per-source metrics.

## Why

A three-round offline study on a 40,000-fan crawl, with three holdout protocols and a locked bucket opened once, found four things the extension can act on for every user:

- **Discovery.** Among albums by bands the fan has never bought, the co-purchase walk (RP3, popularity penalty 0.2) finds the ones they buy better than 012's order: +1.66 [+0.88, +2.32] points of recall@100 under the time-cutoff protocol, positive under all three.
- **The Albums order.** Fusing 012 with the walk it already computes (reciprocal rank fusion, k 10, walk weight 0.5, walk penalty 0.25) is at least as good as 012 alone at every graph size measured: +0.41 [+0.15, +0.69] at the extension's own 5,000 fans, +0.88 for fans close to the person.
- **The lead track.** A recommended album played from its card starts on track 1 today. Starting on the track most fans in the graph bought (then the album's featured track, then track 1) picks the track a fan goes on to buy more often: +7.1 [+5.3, +9.0] points within an album on fans like the person.
- **No online evidence is possible without logging.** At about 65 plays a week, any later comparison needs to know what each Build listed and what was shown, at which position, and some randomisation to estimate off the policy that was served.

None of it is proven on the person: their carts follow Bandcamp's feed. The changes are shipped as non-inferiority bets with harm checks, not as wins.

## What

### Logging (the research's O0)

- **AC-1** Every Build of a release list writes one Build record: when, the ranker version, the source (`albums`, `labels`), the served list and, with Albums, the New to me list, each as keys in position order (0-based), and the randomised slots (AC-2).
- **AC-2** In every page of twenty on the Albums list, one position where 012's own order and the fused order (AC-7) disagree is chosen at random, and a fair coin decides which of the two albums that position shows: 012's or the fused one. A page where the two agree everywhere, or whose 012 album is already elsewhere in the list, has no slot. The card looks like any other and keeps its own reason. The Build record keeps, per slot, the position, the album shown, the album not shown and the coin.
- **AC-3** Each release card is logged when its page of the list is drawn while the Recommendations tab is open: the key, its 0-based position in the list as drawn, the time, the list's origin (AC-6) and the Build's time. One row per Build, origin, key and position: moving down the list logs the next page's cards; a filter that moves a card logs it again at its new position.
- **AC-4** The logs hold ids, positions, counts and times only (BP-6), stay on the device, never sync, and are capped: the newest thirty Builds and the newest five thousand impressions, each in its own store beside the action log. One context writes them (the background worker); the page sends it what was drawn. Forget erases them with the rest of the metrics.
- **AC-5** The options page of the development build shows, per origin, the number of cards drawn beside the plays.

### The lists

- **AC-6** The model version becomes **014**. Plays carry `albums@014`, `labels@014`, and `newtome@014` for a play started while New to me is on with Albums; Fans keeps `fans@010`.
- **AC-7** **Albums** is ordered by the fused rank: 012's score (under Taste, as before) and the walk's (fans who bought what you bought, what else they bought, divided by how many fans in the graph have it to the power 0.25), each turned into a rank and summed as 1/(10 + rank) for 012 and 0.5/(10 + rank) for the walk. An album either ranker never reached takes only the other's term. Seed's window, the hidden list, owned and wished albums, and the three-per-band and three-per-label caps per page apply as before.
- **AC-8** **New to me** still means "only bands new to me" everywhere. With Albums, each Build also computes its own list for it: the walk's order (penalty 0.2) over albums by bands the person has never bought or wished, the same caps per page, and the chip draws that list (still also hiding bands the person follows) instead of filtering the Albums list. Its count is the number of cards it draws. A record from before 014 has no such list and the chip filters as today. With Labels, the chip filters as today. An empty list reads as any empty list does ("Nothing new to recommend...").
- **AC-9** Labels and Fans are otherwise unchanged.

### The lead track

- **AC-10** A recommendation card's play (Albums, New to me and Labels; not the fan cards, not Bandcamp's feed) starts an album on its lead track: of the album's playable tracks the person does not own, the one the most fans in the graph bought on its own; on a tie, or when none was bought on its own, the album's featured track; then the lowest track number. When the person owns every playable track, the featured track, then the lowest number. The track list on the card is unchanged and still in album order, the playing row lights as it does today, and a start on any track but the first is said aloud ("Starting on track 3"). Pressing a row plays that row.

## Switch-off story

Recommendations off: nothing of this runs, nothing is logged, Bandcamp's feed is as before. The logs exist only in the development build's options page and in storage; the person never sees them in the product. A Build that fails keeps the previous list as before. A release record without a featured track, or a model result without buyer counts, falls back to track 1.

## Out of scope

- **The O2 interleave** (a two-team draft between 012's order and the fused order inside one list). Deferred, the review agreeing: at about 65 plays a week it detects a 60/40 preference with a chance of 0.33 at 8 weeks, it needs a per-album credit layer, and AC-2's coin already compares the two rankers at one position a page with a known propensity of one half. Its own spec when the person wants it.
- **BLEND** (the walk plus the own-band count) as a challenger: it only ties 012 at the extension's size.
- **The O3 and O4 coin flips** (New to me and the lead track against their old forms, per Build or per album): shipped as the new form for everyone; the early-skip rate per origin in the metrics is the harm check.
- **The iALS fusion**: killed by its own rule.
- The crawl changes (hypothesis 3) and anything in `ml/`.

## Decided for the person (the starting session's brief, 2026-10-19)

- Ship 1 to 4 for every user; O2 only if the spec review agrees it is worth it now (it did not).
- The randomised slot is a coin between the two rankers at a position where they disagree (the project-lead review), not a draw from past the list: an album at rank 500 is almost never played, so a slot there would cost a card a page for no estimate on the list the person reads.
- New to me stays a chip, not a fourth What (the project-lead and UX reviews asked for one or the other): to the person it means "only bands new to me" under every What; which ranker orders it under Albums is the model's business, and its plays carry their own origin.
