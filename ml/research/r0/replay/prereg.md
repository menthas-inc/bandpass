# r0-replay pre-registration

Written 2026-10-17 before any replay result was computed. Changes after this point are appended below with a date and a reason, never edited in place.

## The instrument

A world W is a frozen set of cached answers: buyer lists `collectors(key)` (cost ceil(n/500) calls, at most 2) and fan pages `collection_items(fan)` (cost 1). A policy sees only what it has fetched and may only ask for answers W holds; a fan absent from W does not exist for it. After each budget B in {250, 500, 1000, 2000} the graph it fetched is folded to albums, cut as of T, and two baselines (in-sample popularity, RP3beta with beta 0.5) are scored on a frozen reference universe U (all album entities in W as of T; rankings are restricted to U so policies differ in what they fetched, not in what they may output).

Reference populations, each removed from W before replay:
- **person**: rolling-origin holdout, monthly origins, next 90 days, keep origins with >= 5 targets; seeds = purchases before T, newest first; post-2026-09-11 reported apart.
- **close**: fans in the evaluation hash bucket with shared >= 3 (the shipped "close" threshold); history = page items before the global fan cutoff, targets after it.
- **out-of-ego**: random buyers of random discover releases (crawled by this agent), 100-item pages, same split.

Policies (all ask buyer lists of seeds newest first; they differ in which fans' pages they ask):
- `shipped`: 3 lists then 1 page; pages by shared count (per-item cap 15), one in five an exploration fan in scatter order (a port of src/recommend/pass.ts).
- `overlap`: same, no exploration.
- `uniform`: same schedule, page fan uniform over the frontier.
- `recency`: same schedule, page fan by best (lowest) position in the seeds' lists (lists are newest first), i.e. the most recent co-buyers.
- `proportional`: same schedule, page fan sampled with probability proportional to shared count.
- `pages-first`: one list then three pages, overlap order (the list/page split as a second axis).

Replay seeds: 8 per policy and budget (tie-breaks, exploration and sampling draws). Intervals: paired bootstrap over (cases x replay seeds) of the difference to `shipped`.

## Hypotheses and kill criteria

- **H0 (control).** With the world's page items shuffled across fans (degree kept), every policy's RP3beta recall@100 on the person is within its interval of in-sample popularity, and policy differences include zero. *Kill the instrument* if a policy separates on shuffled data.
- **H1 (policy matters).** At 1,000 calls, at least one policy's person recall@100 (album) differs from `shipped` with a paired 95% interval excluding zero. *Kill:* all differences include zero at every budget; then the replay decides crawl policy only through the reach ceiling.
- **H2 (recency).** `recency` >= `shipped` on person recall@100 and on reach at 500 and 1,000 calls (prediction, from 88% of fan targets falling in the newest month). *Kill:* `recency` below `shipped` with an interval excluding zero.
- **H3 (diminishing returns).** Reach gain per 100 calls from 1,000 to 2,000 is less than half the gain from 250 to 500, for every policy. *Kill:* any policy with flat or rising marginal reach (then the budget is far from saturation and crawl, not model, is the bottleneck).
- **H4 (order stability).** Kendall tau of the policy order on person reach@U between a 50% fan subsample of W and the full W is >= 0.6, averaged over 4 subsamples. *Kill:* tau < 0.33: the replay's policy order is not a property of the policy but of the world sample, and later rounds must not pick a crawl policy from it.
- **H5 (transfer).** Policy order on close fans agrees with the person (tau >= 0.33); order on out-of-ego fans does not (tau < 0.33). Exploratory: reported, no decision rides on it.
- **H6 (metadata coverage on 100-item pages, out-of-ego sample).** Predictions: `album_id` on >= 50% of track items, `genre_id` on >= 50% of items, `label_id` on >= 10%. *Kill for features:* any of the three below 10% means round 1 does not build on it.

## What would make me drop the direction

H0 fails, or H1 and H3 both fail (no policy separates and reach saturates early): the crawl is then not worth optimising at these budgets and the replay is a reach meter only.

## Amendment 1 (2026-10-17, after the export-world replay, before any snapshot-world run)

Seen on the export world (20-item pages): recall is near zero for every policy, reach separates, and the list/page split moves reach more than the choice of fan. `shipped` equals `overlap` exactly: its exploration arm never fires, because the frozen world holds no fan outside the 5,000 the overlap crawl fetched. So these are confirmatory on the snapshot worlds (dated lists; 1,000 hash-sampled fans at 100 items, and the same fans cut to 20):

- **H7 (list share).** `pages-first` beats `shipped` on person-post and fan reach at 1,000 calls with a paired interval excluding zero, in the 100-item world. A new policy `lists100` (lists for the newest 100 seeds only, then pages by overlap) does at least as well as `pages-first`. *Kill:* `pages-first` - `shipped` interval includes zero in the 100-item world.
- **H8 (depth).** At equal fans, 100-item pages raise person-holdout reach at the six pre-ship origins by more than 3x over the same fans cut to 20 items. *Kill:* less than 1.5x.
- **H9 (censoring).** 200 pages of buyers drawn uniformly from the person's lists among those the shipped crawl never fetched (offworld probe, r0-replay): their pages carry the person's and close fans' future items at a lower rate per page than world fans' pages (a uniform policy in the frozen world is optimistic). Measured as targets hit per page, person-post and fan targets. *Kill for the frozen-world replay as a policy judge:* off-world pages hit at >= the world rate, meaning the censoring hides useful fans and the replay is biased against exploration.

## Amendment 2 (2026-10-17, after the export-world shuffled control)

The degree-kept shuffle gives reach >= real for every policy, so H0 as written kills reach as a judge of targeting; it also penalises clustering (co-bought targets share fans, which shrinks the union a crawl covers), so real - shuffled is not a clean targeting measure either. Added before any snapshot-world run: a volume null policy `null-pages` (uniform world pages, no list calls, fan ids free). A policy shows targeting only if it beats `null-pages` at equal budget on person reach or walk recall. **H10:** in the 100-item world, `shipped` or `overlap` beats `null-pages` on person-post reach at 1,000 calls. *Kill:* it does not (interval includes zero or is below): the list phase buys nothing a random page would not, at these budgets.

## Amendment 3 (2026-10-17, after critique-1, before any run below)

**Correction of record.** The first report proposed `lists150-random-then-s>=2` with two kill criteria ("ceiling difference includes zero at 1,000 and 2,000 calls on the enlarged world"; "dose response below 2x between s<=1 and s>=5"). Neither was ever in this file, and the policy was never run. Both are void as written; they are replaced by H11 and H12 below, fixed before any of their numbers exist. H7 and H10 keep their recorded verdicts. The critic showed that the frozen-world ceiling is a function of pages fetched (list calls add no ceiling by construction), so H7's and H10's verdicts are verdicts about the instrument, not about lists.

**The design-based estimator (D).** Population P: every buyer on the export's buyer lists plus the export's 5,001 crawled fans. Two simple random samples with known inclusion probability: world (round0-pages100, the first 1,000 of the 5,001 in hash order, pi = 1,000 / 5,001) and off-world (offworld-design.csv, 200 of the never-fetched list buyers, pi = 200 / pool). A buyer on the snapshot's dated lists in neither stratum has pi = 0: counted per selection and reported, never imputed. Outcome y_i(T): the number of the person's targets of origin T (evalkit.person_cases origins, the same set as the replay; album unit, track unit as a secondary) on fan i's 100-item page dated strictly before T. A failed or private page is y = 0 (the call is spent).

Selections as of T (only lists of items the person had before T, memberships with mod_date < T; sim.replay on a world whose fans are all of P, so the rules see every as-of buyer, not the frozen 5,000): `shipped`, `pages-first`, and `lists150` (150 of the as-of seed lists in random order, then pages of fans with partial overlap >= 2 on those lists, highest overlap first, ties by hash; it stops when they run out). Budgets 500, 1,000, 2,000 calls.

Value of a rule at (T, B): V = sum over strata h of N(R,h) x mean of y over the sampled fans in R and h, where N(R,h) is the number of the rule's fetched fans in stratum h. A cell with fetched fans and no sampled fan falls back to the stratum's sampled mean in the same as-of overlap band (0, 1, 2-4, 5-9, 10+); the share of V from fallbacks is reported. Value per call = V / B (list calls are in B). Intervals: paired bootstrap, resampling the 1,000 world and 200 off-world sampled fans within stratum (2,000 draws), summed over the pre-ship origins; a second interval resamples origins (carts) as well.

- **H11 (list-light value per call).** Prediction: `lists150` > `shipped` on pre-ship hits per call at 1,000 and 2,000 calls, and >= `pages-first`. *Kill the list-light policy:* `lists150` - `pages-first` has an interval that includes zero or lies below it at both 1,000 and 2,000 (then the simpler ratio change is the proposal). *Kill direction 1 entirely:* `lists150` - `shipped` and `pages-first` - `shipped` both include zero at both budgets. *Kill "ranking inside the plateau buys nothing":* `lists150`'s hits per page below 0.8x `shipped`'s at 1,000 calls (point estimate), per the critic's own bar.
- **H12 (dose, origin-stratified, design-weighted).** Per origin T and as-of overlap band b in {1, 2-4, 5+}: the population mean of y per page, estimated per stratum and combined with N(h, b, T) weights; world and off-world also reported apart. The pooled figure is the mean over origins of the per-origin band means (each origin weighs the same). s_T = 0 is excluded: those buyers are on no list as of T, and the off-world pool reached them only through later lists, targets' lists included. *Kill the threshold claim:* band 5+ / band 1 < 2. *Kill threshold 2 (in favour of a higher one):* band 2-4 / band 5+ < 0.5.
- **H13 (downstream, tuned baselines).** Replay world as before, but selection-consistent (as_of strict with min_shared = 9) and with the testbed's tuned configurations (best on the fan-task validation bucket under its equal 12-config budget): album popularity w=60 days, RP3beta a=0.5 b=0, EASE^R lambda 1e4; track popularity w=120, RP3beta a=0.5 b=0, EASE^R lambda 1e5. Paired difference `pages-first` - `shipped` in the person's pre-ship recall@100 for each, at 500, 1,000, 2,000 calls, album and track. Prediction: popularity's interval excludes zero at some budget at one unit. *Kill "the reach gain serves the person" at round 0's sizes:* every interval includes zero. A chance control rides along: tuned RP3beta on the degree-kept shuffle (evalkit.shuffle_X) for the person and the fans at shipped 2,000 calls.

## Amendment 4 (2026-10-17, after H11-H13 ran, before any crawl it proposes is enqueued or lands)

H11 to H13 are recorded in report.md with their verdicts; nothing above is edited. One new test, for the crawl proposed in the report (an exact-picks world: the 100-item pages of every fan that `shipped`, `pages-first` and `lists150`, seed 0, fetch by 1,000 calls at the origins 2025-10-01, 2026-07-01 and 2026-09-11, about 2,544 new pages):

- **H14 (downstream on the exact picks).** On that world each rule's graph at each of the three origins is exactly what it fetched (no design weights, no fallback). Paired difference in the person's recall@100 (evalkit, album and track) of the best tuned baseline of H13 (popularity, RP3beta, EASE^R at the tuned settings), `lists150` - `shipped` and `pages-first` - `shipped`, with the evalkit interval and the origin-only interval. Prediction: at least one excludes zero above zero, at album, on the evalkit interval. *Kill "a page-heavy crawl serves the person":* every interval includes zero or lies below; then the crawl schedule is changed only for its reach per call, and the ranker, not the crawl, is the person's bottleneck. A second, weaker reading: the share of the three origins' targets in each rule's graph (the exact ceiling); *kill the reach claim itself* if `lists150` - `shipped` on that ceiling includes zero.
- **H15 (does the design estimator agree with exact picks).** On the same exact-picks world, the exact pre-ship hits per call of `lists150` - `shipped` and `pages-first` - `shipped` at 1,000 calls, summed over the two pre-ship origins (2025-10-01, 2026-07-01), is compared with designval.py's prereg estimate for the same origins and its page-level 95% interval (out/designval-album-boot.npy). *Kill the design estimator with band fallback as a policy judge:* either exact difference falls outside its interval, or has the opposite sign.
