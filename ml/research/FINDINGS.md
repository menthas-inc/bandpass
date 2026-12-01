# Findings: what we know, as of 2026-11-27

The current understanding, distilled from round 1 (`FINAL.md`, `r0/` to `r3/`), the lead studies (`lead/`), the Like
check (`like/`) and the nightly's own gate. Numbers are recall@100 in points, paired differences with 95% intervals,
unless said. Strength tags: `locked`, `val`, `exploratory`, `prod` (see `README.md`).

Protocols: **RH** hides a random 20% of a fan's albums; **RHC** hides whole 72-hour carts; **RHCB** hides the carts'
bands too; **TC** cuts the graph at a date and predicts the carts after it; **forward** scores at each cart's start.

## The data today

Dataset release v18 on the Mac (2026-11-19, `ml/data/dataset/v18/manifest.json`), the last one built there:

- 201,664 fans with a page, 29.7 M fan-album edges, 1.75 M albums; 624,461 albums held by 5 or more fans, 38% by one.
- 44% of fans have more than 100 items; 20% of edges are purchases from 2026.
- Metadata is thin: genre on 91% of albums, a label on 14%, a release date on 6% (13% of the 5+ albums), tags on 0.1%.
  The crawler's details arm (release date, tags, tracks; since 2026-11-24) is filling this for the most-held albums.
- 8.3 M buyer-list memberships over 32,597 lists; 590 fans' wishlists; 400 fans' follows.
- **Standalone singles are 11% of all purchases, and the night never sees them.** A track Bandcamp lists with no
  album (released on its own) is kept by the dataset builder as an item of its own, but the night's loader keeps only
  rows with an album id (`ml/local/recs.py` `load`, `dropna(subset=["album", ...])`). On v18: 3.68 M of 32.6 M
  purchases, 382,581 tracks, 108,420 of them with 5+ buyers (88% of those purchases), the most bought with 4,007.
  The ranker, the walk, EASE, scenes and round 2's baselines all run without them; the Like index holds them.
- **Listens exist only for listed fans** (the server's `listen` table: item, time, seconds, outcome, origin list;
  device, album and track length since 2026-11-20). The crawl holds purchases, never plays. In October the person's
  log was 497 plays in 5 days, 95% skipped (`ml/BRIEF.md`); today's size has not been read.
- **The server's release is larger than the Mac's copy.** v14 in the releases' bucket (built 2026-11-27, the server's
  own numbering): 332,423 fans with a page, 36.9 M fan-album edges, 2.06 M albums. Round 2 works from the bucket.
- Round 1 measured on 36,000 fans. Most of its numbers are on a graph a ninth of today's.

## What runs in production (the map: `v2-models/01-production.md`)

- **In the browser:** the learned ranker of spec 012, fixed, fused with the co-purchase walk by RRF (spec 014), on a
  graph of about 5,000 fans the extension reads itself. Unreleased: the store's 2.4.0 carries spec 010's model (the
  walk plus band, label and tag profiles). The map of every model and feature is `v2-models/01-production.md`.
- **Development build and phone, from the server's night** (`ml/service/nightly-server.sh`, daily; training on Sundays):
  a dataset release, then a two-stage ranker (`ml/local/recs.py`: candidates from the walk, EASE and new releases, a
  LightGBM LambdaRank over 21 features, served only if it beats BLEND on validation fans), each fan's scene scores
  (`lead/scenes/scenes.py`), and the Like this index (`ml/dataset/like_index.py`, walked at ask time by `server/like.mjs`).

## What worked, and why we think so

| # | Finding | Evidence | Why we think so |
| --- | --- | --- | --- |
| W1 | **The co-purchase walk (RP3, alpha 0.5, popularity penalty 0.2 to 0.25) finds bands new to a fan** better than the learned 012. | `locked` C1: TC +1.66 [+0.88, +2.32] hits per 100 new-band targets (`FINAL.md`). | A purchase is a costly, clean signal; two steps over it reach the taste neighbourhood, and the penalty stops the head taking the list. |
| W2 | **A learned ranker over several candidate sources, trained forward in time, beats every single list by a wide margin.** | `prod`: 11.38 against BLEND 4.86, +6.53 [+5.88, +7.17], 3,000 validation fans at the 2026-09-15 cutoff (`ml/data/recs/model/eval.json`, release v11). The walk alone 4.19, 7-day popularity 2.91. | Different regimes need different signals: the walk for the catalog, popularity for a release's first weeks, own-band recency for repeat buying. The features with the most gain are a release's age, BLEND, the decayed walk, days since the fan's last purchase from the band, and popularity. Not pre-registered and never scored on locked fans. |
| W3 | **At a small graph, fuse the learned ranker with the walk.** | `locked`, post hoc: RRF(012f, rp3) minus 012f at 5,000 fans, RHC +0.41 [+0.15, +0.69]; on the research graph +1.30 [+1.00, +1.63] (`FINAL.md`). | 012's band and label features survive a sparse graph; the walk adds what they miss. |
| W4 | **More fans' first pages help, with diminishing returns.** | `val`: +1.40 [+1.21, +1.58] per doubling under RH from 4,000 to 202,000 fans, but +0.59 for the last doubling; under TC +0.13 [+0.08, +0.17] per doubling and +0.06 [-0.09, +0.21] for the last (`lead/slope/notes.md`). | Density makes rare albums reachable. Forward in time the newly paged fans buy little, so they add less. |
| W5 | **Recent purchases are worth more than old ones.** | `exploratory`: a graph of each fan's newest 100 purchases beats the full graph, RH +0.87 [+0.42, +1.35], TC +0.69 [+0.51, +0.88] (`lead/slope`). `locked`: today's graph beats the graph at the cart's start by +1.73 (`FINAL.md`). Decay at a 90-day half-life: +0.48 [+0.15, +0.85] for fans with long histories, `exploratory`; the pre-registered test (365 days, all fans) was +0.10 [-0.07, +0.26] and failed (`lead/decay`). | Taste drifts and scenes move; a ten-year-old purchase points at where the fan was. The walk has no notion of order, so it can only be helped by cutting. |
| W6 | **Popularity owns a release's first weeks, and only those.** | `locked` C4: the walk does not beat 7-day popularity forward on new-band targets, -0.36 [-1.49, +0.77]; as a whole list popularity is last, -11.30 under RH (`FINAL.md`). | A new release has no co-purchase edges yet. |
| W7 | **Scenes are real and nested.** A fan as a mix over three altitudes of co-purchase communities predicts better than any one altitude. | `exploratory`: tree 5.14, niche only 4.56, broad only 2.58, popularity 1.31; tree minus niche +0.57 [+0.28, +0.86], 2,000 validation fans forward from 2026-09-15 (`lead/scenes/RESULT.md`). On the person the clusters are coherent by label. | Fans are blends; one shared scene says nothing about the others. |
| W8 | **Refreshing known fans' first pages is cheap recency.** | Live: 45,139 refreshes brought 11.85 purchases new to the fan a call; the purchase rate predicts the next month (top 20% of fans by rate make 62% of purchases) (`lead/slope`). | Follows from W5. Whether it beats new fans for ranking has not been replayed. |
| W9 | **Today's candidates hold 15% of what a fan buys next, and the cheapest way to more is more of the walk.** | `val`, round 2's benchmark (`v2-models/LEADERBOARD.md`): walk 300 + EASE 300 + new releases 15.30 [14.79, 15.85] of the next 30 days' purchases, 5,396 fans at three cutoffs; with the walk's next 300, 17.85; with EASE's next 300, 16.32. As the night builds them, without singles: 14.41. | The ranker can only order what a source hands it, so 85% of purchases are out of its reach. A new source has to beat the walk's next 300, not zero. Counting singles as items is worth +0.9 with no model at all. |
| W10 | **A bag of embeddings is already a better candidate source than more of the walk.** A fan as the mean of their albums' vectors (own id + band + label + genre, with purchase age), trained to pick a hidden cart's album. | `val`, round 2 E0 and E1b (`v2-models/e0-floor/`, `e1b-patience/`): trained to the end of its schedule, its top 300 add +1.79 points of candidate recall over the walk's next 300 (three seeds, sd 0.15; every seed's fan interval above +1.40), about +2.1 on new-band targets; alone, recall@300 10.36 against the walk's 7.94, new band 8.54 against 5.77. Stopped early (E0) it was +0.99 and 9.24. 5,396 fans, three cutoffs, forward in time. | Not yet known. It has side information the walk lacks and learns how much old purchases count; E4 and E5 separate these. Not yet shown to improve the ranker's final list (E9). |
| W11 | **Hide a random cart, with every other cart as context.** The a-temporal framing (the person's, 2026-11-27) is at least as good forward in time as any causal variant tried. | `val`, round 2 E1 (`v2-models/e1-hidden/`): against it, context only from earlier carts is +0.01 [-0.16, +0.20] on recall@300 and -0.16 [-0.29, -0.03] on adds@300 (E1b, neither arm cut short: -0.06 [-0.22, +0.08] adds, +0.16 [-0.04, +0.35] recall: a tie). | Later carts as context do not leak anything that hurts at serving, and a fan's taste is a set more than a sequence. Many more distinct examples a fan than any fixed target. |
| W12 | **Train to the end of the schedule: a stop rule with short patience hides most of the model.** | `val`, round 2 E1b (`v2-models/e1b-patience/`): the same model and label, stopped after six flat epochs or at 40 instead of after two flat epochs, goes from adds@300 +0.99 to +1.79 and recall@300 9.24 to 10.36 (new band 7.33 to 8.54). | Validation creeps by 0.05 to 0.1 an epoch for 30 epochs and wobbles by more than that between checks, so a short patience reads noise as a plateau. The albums' own vectors learn slowly (each gets gradient rarely) and are where new-band recall comes from. Both the decay and the steps count (E1c): ten epochs run to the end reach 9.83, twenty 10.31 (adds +1.64), forty 10.36 (+1.79); twenty against forty is -0.15 [-0.28, -0.05] adds and a tie on recall. A fixed length is also steadier across seeds (sd 0.09 against 0.15 to 0.25). |
| W13 | **A candidate model is worth most where it differs from the sources it joins: dropping the popularity correction makes it lean to the tail and add more.** | `val`, round 2 E2a (`v2-models/e2a-correction/`): no correction against the full one, at 20 epochs: adds@300 +0.42 [+0.32, +0.53], while recall@300 alone is -0.14 [-0.28, +0.02]. Targets with 5 to 49 buyers: 5.7 to 7.1; with 50+: 19.4 to 18.5. Pushing further (E2a2, the correction at -0.5 and -1) adds nothing more (-0.02, -0.35) and costs standalone recall (-0.63, -1.70): no correction is the best point. | The walk and EASE already hold the popular albums. Uncorrected in-batch negatives push popular albums down, so the model spends its 300 on what the others miss. Standalone and as-a-source are different objectives: judge a source by what it adds. |
| W14 | **How a fan's purchases are combined matters more than how many parameters the albums get: a two-layer transformer over the purchases, then the mean.** | `val`, round 2 E6 (`v2-models/e6-topology/`), against the plain mean at 20 epochs: recall@300 +0.90 [+0.67, +1.15] (11.23), new-band +0.85 [+0.60, +1.11], adds@300 +0.74 [+0.57, +0.93] (+2.64); ahead at every cutoff and seed. 0.1 M parameters beside 70 M of tables; its training loss ends higher than the mean's. | It fits training less and predicts the future better: a better summary of the fan, not more memory. It is the attention (E6b, `v2-models/e6b-attention/`, one seed): the same layer on each purchase with no purchase seeing another is back at the mean, -0.88 [-1.18, -0.57] against the transformer. Depth, 0 / 1 / 2 / 4 layers: 10.33, 11.08, 11.23, 11.48; four against two is +0.25 [-0.04, +0.52] on all and +0.47 [+0.18, +0.79] on new-band targets. What an album says about a fan depends on what else they hold. |
| W15 | **More random negatives a step help up to 16,384 and no further: about a third of a point of recall@300 for every four times more, then flat.** | `val`, round 2 E2b and its confirmation (`v2-models/e2b-count/`, `e2b2-more/`), on the transformer: none -1.67 [-1.95, -1.41] (9.56) and 1,024 -0.35 [-0.59, -0.12] (10.88), one seed against three; 4,096 the reference (11.23); 16,384 at three seeds against three +0.35 [+0.20, +0.49] (11.58, sd 0.06), adds@300 +0.13 [+0.02, +0.24]; 65,536, one seed against 16,384's three, -0.03 [-0.28, +0.20] (11.55). | The batch's own negatives are popular albums; random ones fall evenly on every album with an id, so on thinner ones. Without random ones the list leans thin and loses the popular targets (50+ buyers: 15.9 against 20.3); with more, recall and adds both rise, on bands the fan has not bought from. Every step up also moves the list toward popular albums (5 to 49 buyers: 8.5, 9.0, 7.7, 7.3, 6.8 from none to 65,536), and past 16,384 that is all it does. The count and the share of random negatives moved together and are not separated. |

## What did not work, and why we think so

| # | Idea | Evidence | Why we think so |
| --- | --- | --- | --- |
| N1 | **A factor model fused in (iALS beside 012)** | `locked` C2, killed: out-of-ego fans -3.33 [-6.81, -0.62] under RHC; at 5,000 fans it adds +0.09 [-0.16, +0.33] over the walk fusion. | On a graph this sparse the factors learn what the walk already has, and are worse where the fan sits outside the dense part. **Measured at 36,000 fans, as a fusion, with no time in the model: this does not rule out a larger model on today's data.** |
| N2 | **EASE as the list** | Never separated from the walk under TC; about 6 GB at research size. It earns its place only as a candidate source in W2. | Same signal as the walk, heavier. |
| N3 | **Scenes as ranker features or candidates** | `exploratory`: -0.26 [-0.57, +0.05] with features, -0.02 with candidates only (`lead/scenes`). | The walk and EASE already carry the co-purchase signal the communities summarise. Scenes are a sort order and a browsing unit, not a ranking signal. |
| N4 | **A learned list for new releases (coldmix)** | `val`: all four pre-registered kills fired (r3 age-route). | 87% of young targets are by bands the fan does not own; nothing learned beat the rule (popularity inside 60 days, plus the newest from owned bands). |
| N5 | **Buyer lists as training edges; list-led crawling** | Memberships cost -1.25 to -1.81 under RH; ring v0 added +0.00 [-0.27, +0.29] at 3,000 calls. | A list is capped at 1,000 and centred on the person's items: it adds edges around what we already know. |
| N6 | **Depth (a fan's older pages)** | +0.05 [-0.18, +0.29] in round 1; at 200,000 fans it took 40% of the calls and removing it helps (W5). Depth is 0 since 2026-11-20. | Old purchases dilute the walk. **True for an order-blind model; a sequence model may want them back.** |
| N7 | **Text (title and artist)** | Below band popularity at three cutoffs (r1 content). | Names carry little taste. Tags and genre were never tested with power (17 targets); audio was never tried. |
| N8 | **Wishlists per call; second pages; discover-led crawling; overlap-first frontier** | -2.00 per 100 calls; +0.05; popularity-biased; tied under clustering (`FINAL.md`, ruled out). | Each buys less ranking a call than a first page. |
| N9 | **A walk from one seed as a next-purchase predictor** (Like this) | `exploratory`: in the seed's warm neighbourhood the walk trails that neighbourhood's popularity, -1.13 [-1.90, -0.37] at @100; from the seed's 20 newest buyers it ties (`like/out/result.json`). | One seed is little evidence; inside a neighbourhood already picked by overlap, popularity is a strong prior. Like this is a browsing tool and was shipped as one. |
| N10 | **PPR with band edges; three-team multileaving; own-band newest-first; the personal repeat ranker** | Cart artefact (+3.18 RH, -0.17 RHC); loses its level; intervals include 0 (`FINAL.md`). | |
| N11 | **LightGCN** | One cell lost to the walk by -2.47; the registered grid never ran, for compute. **Untested, not ruled out.** | |
| N12 | **Training only on each fan's newest cart** (the label that matches serving) | `val`, round 2 E1: -0.85 [-1.00, -0.69] adds@300 and -1.33 recall@300 against a random hidden cart. | One fixed example a fan: memorised in two epochs (60% of training rows right, validation falling). The match to serving is worth less than the examples it gives up. |
| N13 | **Negatives chosen for the fan: other albums of their bands, or albums two steps out in the purchase graph** | `val`, round 2 E2c (`v2-models/e2c-kinds/`), against random negatives: two steps out -0.21 recall@300 at 16 a row and -0.93 at 128; exposed -0.67 and -1.88, with own-band recall down 2.5 and 6.0 points. Only gain: exposed at 16 a row, new-band recall +0.15 [+0.04, +0.27]. | They are drawn from where the next purchases are, so too many are false negatives; the more of them, the worse. Mid-ranked negatives, which avoid the top, were not tried. |
| N14 | **More parameters on the album side: 256 dimensions; separate tables for held and scored; per-album weights over the parts. Also a hidden layer on the finished fan vector.** | `val`, round 2 E6 (`v2-models/e6-topology/`), recall@300 against the plain model: wide -0.23 [-0.41, -0.02] (own band +1.45, new band -0.61; training loss 4.57 against 6.07); untied -0.07 [-0.29, +0.14]; weighted parts -0.29 [-0.49, -0.11]; hidden layer +0.06 [-0.14, +0.27] (adds +0.20 [+0.04, +0.37]). | Width with no penalty on the vectors memorises who holds what and leans on the band; the published gains from width come with a tuned regulariser, which was not run here (**width with one is untested**). A layer after the average can only reshape the blend. |

## What we learned about measuring

- **The protocol can decide the answer.** RH flatters anything that feeds on a fan's other purchases from the same
  band; RHCB reproduced the forward order exactly on four rankers (tau 1.0). Crawl policies ordered oppositely under RH
  and TC (tau -0.40). Forward in time is the faithful one, and it has the fewest cases and the narrowest gaps.
- **Graph size changes the winner.** BLEND won at 34,500 fans and only tied at 5,000. Tune at the size that is served.
- **The person's own purchases are exposure-confounded.** They buy what Bandcamp's feed shows them; on their 16 carts
  popularity ranks first and the order anti-correlates with fans' (tau -0.49). Their purchases decide nothing. Their
  plays from our own lists are the only personal signal we control.
- **Validation transfers to held-out fans** moderately to well (tau +0.44 RH, +0.89 RHC, +0.56 TC).
- **The locked fans of round 1 are spent** (1,307 of them, opened 2026-10-19). The hash bucket holds about 40,000 fans
  now; a fresh test is those fans' purchases in a window nobody has tuned on.
- **Purchases are rare**: recall@100 forward in time sits at 2 to 12 points whatever the model. Small absolute gaps are
  the norm, so every comparison needs thousands of cases.
- **A fixed cutoff has a ceiling of 77%, and the model's is 71%** (`val`, round 2 `v2-models/ceiling/`, 81,142
  targets at three cutoffs, by recall's weight). 45.8% of next month's purchases are albums with 50+ buyers at the
  cutoff, 24.9% with 5 to 49, 6.7% with 1 to 4 (in the catalogue, never scored by the candidate model), and 22.6%
  had no buyer among the fans we read: of those with a release date (a third, not a random third), 98% were released
  after the cutoff. Half of them are by bands the fan already holds. So a fifth of what fans buy in a month are
  releases of that month: reaching them is a matter of rebuilding daily and hearing of releases early, not of the
  model, and a 30-day benchmark at one cutoff cannot credit it. Inside the albums it scores, the model finds 15.8%
  and today's candidates with it 28.3%.
- **A bug outweighed every model choice.** The shipped 012 trained on appended targets; fixing one line gave +4.64
  under RH. Check the training data before the architecture.

## Open hypotheses (the space round 2 works in)

| # | Hypothesis | What we have | What would settle it |
| --- | --- | --- | --- |
| H1 | **Order and time carry signal the walk cannot use.** A sequence model over dated purchases beats the two-stage ranker forward in time. | W5 and W2's top features are all temporal, hand-made. 29.7 M dated events is enough to train one. Round 2: W10 (the bag of embeddings beats more of the walk as a source), W14 (attention over dated purchases adds +0.90 recall@300 to it). | The model as a candidate source and feature in W2's ranker, and alone, against W2 on the forward protocol. |
| H2 | **Capacity pays now.** N1 and N11 were measured on a sixth of the data. | Nothing at 200,000 fans. Round 2 E6 (N14): at 332,000 fans width alone did not pay (256 dimensions, no regulariser: memorises); a small transformer did (W14). | A tuned iALS or EASE at today's size as the bar, before any neural model. |
| H3 | **Graded listening feedback improves a listener's lists**: a play past X seconds, a wishlist add and a purchase as positives, a shorter play as a negative. | A listen log for the listed fans only; none for the crawl. Skips are the only real negatives we have. | Count the plays; calibrate X on what the listener then bought; then the graded objective on the listener's part of the model against the purchase-only model, on held-out plays. |
| H9 | **The negatives decide a contrastive model here.** Exposed negatives (owned bands' releases not bought, the week's sellers) and mid-ranked neighbourhood negatives beat uniform ones; the neighbourhood's top are false negatives. | The nightly ranker already trains on hard negatives of this kind: candidates the walk and EASE returned that the fan did not buy in 30 days (W2). Nothing for a retrieval model. "Does not own" is partly "not read" for the 44% of fans with more than 100 items. | The negative policy as the one variable, on the sequence model, forward in time, new-band targets reported apart. |
| H4 | **Content fills the cold tail** (38% of albums have one buyer). Tags, release dates and tracks from the details arm; audio untested. | N7 killed names only. Round 2's ceiling: thin albums (1 to 4 buyers) are 6.7% of recall's weight, 5.5% of it by bands the fan does not hold, which no list finds today. | Coverage of the details arm first, then tags as item features under H1's model. |
| H5 | **A scene makes a coherent radio.** | W7: scenes are coherent by label on the person. No listening test, no track-level order. | A session's seconds listened and skip rate against a shuffle of the fan's own list. |
| H6 | **The crawl should follow the model.** A sequence model wants depth back (N6); a content model wants details; recency wants refresh (W8). | The walk's answers only. Round 2's ceiling: 22.6% of a month's purchases are albums no fan we read had bought at the cutoff, nearly all releases of that month; the release's discography table holds 113,274 rows against 2.06 M albums, so hearing of a release before its first buyer is not something the crawl does yet. | The replay of `lead/slope` with round 2's winner. |
| H7 | **Own-band signal: taste or feed exposure?** | Unidentified (`FINAL.md` open question 5). | Probably only online. |
| H8 | **None of it is proven on the person.** Online tests O1 to O4 (`FINAL.md`) are specified; spec 014 logs builds, impressions and a coin. | The live pass is still to run. | The logs, read. |
