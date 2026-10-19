# r1-supply pre-registration

Written 2026-10-17 before any ranking run and before the band_details it tests have landed. What I had looked at is in
notes.md ("What I looked at before writing the prereg"): target counts, the owned-band share (34.0%), and the export's
leaky 300 discographies. No ranker has been scored on the extended universe.

## Data and protocol (fixed)

- Graph and cases: `evalkit.load_world(crawl-20261017T184704.db)`, `evalkit.person_cases(W, unit)`, non-strict
  primary, strict as sensitivity. Pre-ship origins (9) decide; post-ship reported apart.
- Discographies: synthesis-r0's band_details (owned bands + labels on the person's pages), read from an exploration
  snapshot taken after they land (named in the report). Only band_details answers are taken from it; everything else
  stays on the pinned snapshot.
- **The as-of discography universe D_T at origin T:**
  - bands owned before T: the band_id of any key the person bought before T (collection `bandIds`, plus band_id on the
    person's own collection pages);
  - labels owned before T: label_id on the person's own collection pages for keys bought before T, plus owned bands
    whose band_details lists `artists[]` (a label account);
  - releases: every discography entry of those bands and labels with `release_date < T`; an album is `a<item_id>`, a
    track `t<item_id>` folded to its album by W.meta when known.
  - Nothing about a band or label first owned at or after T is used. Release dates are as published; a release whose
    first in-graph buyer predates its release_date by more than 30 days, or whose release_date predates its first
    in-graph buyer by more than 5 years, is counted and reported (reissue / backdate check), not dropped.
- Extended graph G' = G plus D_T's entities not in G as zero columns (pop 0, no edges). All rankers are scored on G' so
  rows pair exactly. In-graph baselines score the new columns 0 (unranked).
- Baselines, selected on fan validation in round 0 and not re-tuned: album R@100 `pop|w=60`; track R@100 `pop|w=120`;
  `ctl|own` (round 0's album AUC leader) on the in-graph universe; `rp3|a=0.5,b=0` as context. Also `ctl|own-ext`:
  ctl|own run on G' (it can score discography items by band and label count): the control for "is recency x cadence
  worth anything beyond counting owned bands".
- **Primary interval: origin-level.** 10,000 paired bootstrap draws of the 9 pre-ship origins with replacement; the
  metric per origin is targets hit / targets; mean over origins. "Excludes zero" = lower bound > 0.00 at two decimals
  in R@100 points. evalkit.paired (origins then targets) is reported beside it as a sensitivity.

## The supply ranker S (fixed now)

For an entity e in D_T (album unit), band b(e), label l(e) (the label account it was listed under, else W.meta label),
release date d(e) < T:

    S(e) = (A_b + lam * A_l) * 2^(-(T - d)/h) / (1 + n_b)^gamma

- A_b: distinct history albums (before T) of band b; A_l: distinct history albums on label l (real labels only).
- n_b: releases of b (or of l when A_b = 0) in D_T dated within 365 days before T: cadence; a prolific band splits its
  affinity across its releases.
- **Primary config, fixed a priori: h = 180 days, gamma = 0.5, lam = 0.5.**
- Grid (sensitivity and transfer only, never used to pick the decision config): h in {90, 180, 365, inf}, gamma in
  {0, 0.5}, lam in {0, 0.5}: 16 configs.
- **Primary list ("S-mix")**: interleave S and the metric-tuned popularity, S first: slots 1, 3, 5, ... from S's order,
  2, 4, 6, ... from popularity's, duplicates skipped. Secondary: "S-first" (S's positives, then popularity).

## Hypotheses and kill criteria

**S1, ceiling.** The person's pre-ship album reach ceiling on G' exceeds that on G (same snapshot) by >= 5 points.
Kill: < 5 points (the brief's criterion). Prediction: +15 to +30 points. Track: reported two ways, strict (the track key
in G' : discography standalone tracks only) and release-level (the track's album in G'); no kill at track.
Also reported: the share of targets from owned bands/labels released inside [T, T+window) ("refresh ceiling": what a
daily discography refresh would add; not as-of, never mixed into the as-of numbers).

**S2, ranker (the direction's kill).** Album, pre-ship, R@100: S-mix's point estimate is above both `pop|w=60` and
`ctl|own`, and its origin-level paired interval against the better of the two excludes zero. Kill: point estimate not
above both (the brief's criterion). If the point estimate is above both but the interval includes zero, the direction is
"alive, unproven" (evidence 2/5), not a win. Prediction: point estimate above both by 2 to 6 points; interval includes
zero (10 carts).
- Also against `ctl|own-ext`: if S-mix does not beat ctl|own-ext's point estimate, recency and cadence add nothing and
  the direction reduces to "put owned bands' catalogues in the universe".

**S3, cold.** Targets cold at T (not in G's universe) are reported apart: their share, the share of them in D_T, and S's
R@100 on them (popularity is 0 on them by construction). Descriptive; no kill.

**S4, taste-makers who buy first.** lead(f) = number of the person's items (bought before T) on whose list fan f has
mod_date earlier than the person's purchase; share(f) = number of the person's items before T on whose list f is (the
control). Scores over G: sum over the entity's in-graph buyers before T of the fan weight x 2^(-(T - t)/90d).
Kill: lead's album pre-ship R@100 point estimate is not above both share's and `pop|w=60`'s. Prediction (Harbingers):
lead ties share.

**Fan analogue (no calls).** Validation fans of round0-pages100 at T = 2026-07-01, album unit: (a) the share of their
next-90-day targets whose band is in their history and the share of those in the graph; (b) S_graph = S on G's own
entities restricted to the fan's history bands and labels, release date proxied by the entity's first in-graph edge
time, the 16-config grid; R@100 against pop|w=60. Transfer: Kendall tau (evalkit.kendall_boot, R@100) between the
fan analogue's and the person's ordering of the 16 configs (person side: pure S on G'). If tau's interval includes zero,
the fan task is not evidence for tuning S.

## Controls

- Chance: S with release dates and affinities permuted across D_T's entities within each origin must fall to near
  chance for S-first.
- Negative: ctl|own (in-graph) and ctl|own-ext as above.
- Frozen universe: D_T is fixed by the band and label set owned before T, independent of any crawl policy.

## Multiple comparisons

One decision comparison (S2: S-mix vs the better of pop|w=60 and ctl|own). Everything else is labelled exploratory.

## Amendment 1 (2026-10-17, after the exploratory export run, before the band_details land)

The exploratory run (notes.md; leaky, partial universe; not evidence) suggests S's gain is mostly ordering owned-band
items by recency, much of it on items already in G. Added, fixed now, before the real run:

- **S-graph**: S on G's own entities only (no discographies), release date proxied by the entity's first in-graph edge
  before T, same primary config (h 180, gamma 0.5, lam 0.5), affinity from the person's history bands and labels as in S.
  **S-graph-mix**: interleaved with pop|w=60 like S-mix.
- **S2b (does the supply crawl pay?)**: S-mix - S-graph-mix, album pre-ship R@100, origin-level. If its point estimate
  is <= 0, the discography crawl adds nothing beyond reordering the graph, and the direction reduces to a zero-call
  ranker. Exploratory (second comparison; reported with that label), but it decides what I propose to crawl.
- S1, S2 and their kill criteria are unchanged.

## Amendment 2 (2026-10-17, before enqueuing the probe and before any band_details for it exist)

follows.py (pinned snapshot): the person follows 1,000 bands and labels with dates; 828 of them are owned at some point.
Of the 326 pre-ship album targets, 141 are from a band or label owned before T, 21 (6.4%) from one followed before T and
not owned, 164 from neither.

Probe: band_details for the 167 bands/labels followed before SHIP, never owned, and not covered by any queued or answered
job (requester r1-supply, priority 5, 167 calls).

- **F1**: adding the discographies of bands and labels followed before T (follow date < T, release_date < T) to D_T
  raises the pre-ship album ceiling by >= 2 points over D_T alone. Kill below 2: following is then not worth a crawl.
- **S+F** (exploratory): S with aff = A_b + lam A_l + phi * [band or label followed before T], phi = 1, primary config
  otherwise; S+F-mix interleaved with pop|w=60. Reported against S-mix; not a decision.

## Amendment 3 (2026-10-17, 20:30 UTC, after critique-1, before any run below)

All clock times in this file and in notes.md from here on are UTC. sha256 of this file after this amendment is in
`prereg-a3.sha256` and was posted to the dashboard at write time (the only external timestamp; ml/ is untracked).

**What is already known, so it cannot be a test.** On the 9 quarterly origins the critic ran feed-mix (owned-and-followed
releases newest first, interleaved with pop|w=60): 7.88 against S-mix 6.12; rec-mix 5.87. r1-person ran H6 (owned
releases of the last 120 days by affinity, top 50 above pop) and C-rec (the same, newest first) on the 16 carts since 2024:
H6 - pop -0.50, C-rec - pop +7.00 [-1.01, +20.80], carried by one single-target cart. I have read both. S2's original kill
is not moved: it did not fire. What changes is what S must beat to be carried forward as a bet.

**Rankers, frozen now** (album, G' as in supply.py; every list interleaved with pop|w=60, list first, as S-mix):
- `S-mix`: unchanged primary config.
- `feed-mix`: the critic's exact definition: entities of D_T (owned before T) listed by a band or label followed before T.
- `feedF-mix`: Bandcamp's feed analogue: every release with release_date < T of a band or label followed before T
  (owned or not: universe(T, followed) restricted to followed owners), newest first.
- `U-mix`: every release with release_date < T of a band or label owned or followed before T, newest first (no affinity,
  no cadence). The supply + recency ranker with nothing fitted.
- Baselines: pop|w=60, pop|w=120, EASE^R at lambda 100, 300, 3000 (core degree >= 2), the shipped 012 port (l2 0.01,
  120 steps). "Best baseline" = the best of these by point estimate on the evaluation set itself (conservative for us).

**Evaluation sets.**
- E1 (primary for everything below): cart origins `ek.cart_origins(W, "2024-01-01", 72)`, pre-ship, 16 carts. Macro over
  carts, cart-level paired bootstrap (10k). Micro beside it: target-level discordant counts with an exact two-sided sign
  test. Labels are not fresh (the same purchases as the quarterly origins), but none of these rankers has been run on them.
- E1b (secondary): carts 2022-01-01 to 2023-12-31, pre-ship.
- E2: availability-proven targets: a target cold at T counts only if some dated buyer list membership is before T; all
  rankers drop the same targets. Applied to E1 and to the 9 quarterly origins; reported, no kill (sensitivity).
- E3 (the decisive kill, not runnable today): forward carts. Album targets of the person bought after 2026-10-17, cart
  origins as in E1, graph as of each cart, discographies only from answers fetched before the cart (`fetched_at < T`),
  frozen rankers above. Evaluated once at >= 6 carts and >= 30 album targets. Post-ship, so Bandpass may have caused them;
  reported with that label.

**Hypotheses and kill criteria (new).**
- **R1, S survives?** E1: S-mix - feed-mix R@100. Kill S (as a bet) if the point estimate is <= 0. Prediction: killed.
- **R2, do owned-not-followed bands add to the feed?** E1: U-mix - feedF-mix R@100. Kill the claim "the discography crawl
  adds to what the feed shows" if the point estimate is <= 0 or micro discordance does not favour U-mix. Also reported:
  R@100 of each ranker on targets by segment at T (owned only, followed only, both, neither).
- **R3, does the direction beat the best baseline?** E1: U-mix - best baseline R@100. Kill the direction offline if the
  point estimate is <= 0; a win needs the cart-level interval above zero. Same for feedF-mix (reported, the comparator).
- **R4, refresh (the original refresh kill, run as written).** E1: S-mix with D at the cart origin T against S-mix with
  D frozen at the latest quarterly origin <= T (graph and popularity as of T in both). Kill the refresh direction if
  the point estimate of the difference is <= 0. Also U-mix the same way, and a weekly refresh (D at T - 7 days).
- **E3 kill (forward):** kill the direction if U-mix's R@100 point estimate does not exceed the best baseline's on E3.
- **Online (replaces the first report's plan):** team-draft interleave of U-mix against feedF-mix (not the shipped Albums
  list), logging per impression slot, arm, and whether the release was already a story in the person's Bandcamp feed
  when shown (seen-state). Credit only plays of releases not already seen in the feed. Kill if after 200 credited
  sessions U-mix's share of credited plays is <= 0.5.
