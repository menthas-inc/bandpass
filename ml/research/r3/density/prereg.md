# r3-density pre-registration

Written 2026-10-18 before any ranker is scored on the round-3 pin (`crawl-20261018T183556.db`). The only data looked at
before this file: row counts per requester in `jobs`, the ring log's first and last lines, holdout bucket counts
(val 949, train 3,029, locked 1,022 of the 5,000).

## Common protocol (RH-d)

- **Edges.** Every collection page in the pin (first and deeper), and every buyer-list membership, as fan x album.
  Fold: an album is itself, a track joins `a<album_id>` when the page gives it, else stays a track.
- **Cases.** Uniform-holdout fans (`holdout-2026-10-18-5000.csv`, pi 0.0345, constant so unweighted) in the **val**
  bucket with a first page. A seeded random 20% (at least 2) of their first-page albums, the person's albums excluded,
  is hidden (seed `r3-density:<fan>`); at least 3 must stay visible. Every hidden (fan, album) pair is removed from every
  source: first page, deeper pages, buyer lists. Histories are the visible first-page albums and do not change across
  graph variants (except H3b).
- **Rankers.** pop (in-graph holders, all time), pop60 (holders with an edge dated in the last 60 days before the pin's
  newest edge), RP3* (alpha 0.5, beta 0.25), rp3 (alpha 0.5, beta 0), EASE lambda 1000 on the degree-2 core where it
  fits the heavy slot. Frozen from round 2, no tuning here.
- **Metric.** R@100 per case (hits / targets), averaged over cases. The headline is
  **delta = graph ranker minus the better of pop and pop60 on the same cases**, chosen per condition (favours
  popularity). Paired fan bootstrap, 2,000 draws. Reach = share of targets held by at least one graph fan other than
  the case.
- **Density measures** of each training graph (case rows included, hidden edges removed): fans, albums, edges,
  edges per node, share of albums with one holder, the 2-, 3-, 5- and 10-core sizes (fans, albums, edges), the
  candidate-side mean holder count of the cases' targets.
- **Shared-harness check (descriptive).** How many of the pin's fans with a page `lib/evalkit.admissible` keeps, by
  requester. If ring v0's fans fall outside it, the shared RH graph discards what the background crawl buys.

## H1. k-cores (the first test, 0 calls)

Graph: all pages, no lists. Restrict it to its k-core for k in {1 (all), 2, 3, 5, 10}; case histories restricted to
the core's albums.

- P1a: delta(RP3* minus best pop) on **all** targets falls as k rises (the graph's edge lives in the tail that trimming
  removes).
- P1b: on targets inside the 10-core, delta moves by less than 0.5 points between k = 2 and k = 10.
- **K1:** delta at k = 10 minus delta at k = 1, on all targets, has a 95% interval above 0. Then leaves hurt the graph
  rankers and the crawler should prune, not grow; "k-core size is the wrong density objective" dies.

## H2. Elasticity by nested fan samples (0 calls)

Graph: all pages, no lists. Non-case fans are kept by a fixed hash at fractions 1/16, 1/8, 1/4, 1/2, 1 (nested).
Cases fixed.

- P2: delta(RP3* minus best pop) R@100 rises with log2(fans kept). The slope per doubling (least squares over the five
  points, paired fan bootstrap of the slope) is above 0.
- **K2:** the slope's 95% interval includes 0 or is below it. Then graph gain does not grow with density at this scale,
  and the crawler should stop buying density for ranking.
- Reported beside it: the slope per unit of edges per node and per unit of 10-core edges (the elasticity per unit of
  density), and the same slope for rp3 and EASE where computed, and under RHC (whole 72 h carts hidden) as a control.

## H3. Depth vs fan-out, per call (0 calls; the person's question)

- **D** = the depth-probe second pages (`requester depth-probe`) of fans who are not val cases.
- **F** = first pages of uniform-holdout fans outside val and outside D, |F| = |D|, 20 random draws.
- **Base** = all pages and no lists, minus every first page of the F population (the non-val, non-D uniform-holdout
  fans) and minus D. Conditions: base + D, base + F_r. Run on the full base and on a 1/8 nested base (H2's hash),
  because 500 calls on 30,000 fans may be below what R@100 resolves.
- P3: per call, F adds more 10-core edges and more delta R@100 than D; D adds more distinct albums.
- **K3** (kills "fan-out first"): D's delta R@100 gain minus F's mean gain over draws has a 95% interval above 0 at
  either base. Then depth goes first in the background crawler.
- **H3b** (depth for the case itself, "per extra item a fan has"): val cases with a second page in the pin get their
  visible first page plus their second page (hidden albums removed) as history. P3b: RP3* R@100 rises; paired
  interval above 0. If fewer than 200 val cases have a second page, I enqueue up to 300 second pages for random val
  uniform fans whose first page says more is available (requester r3-density), read from an exploration snapshot.

## H4. Policy replay at equal budget (0 calls)

Base B0 = the pin minus every answer of bg-ring, bg-round0, synthesis-r2 (design-v3), depth-probe and the non-val
holdout pages. Add the first b calls (b in 500, 1,000, 2,000, 3,000) of each policy, in its logged order, lists counted
as one call each:
- **v0** (ring, its log order, lists and pages alternating), and its two halves (ring pages only, ring lists only);
- **overlap-first** (bg-round0, job order);
- **design-v3** (synthesis-r2 pages, job order);
- **uniform** (non-val holdout first pages, hash order);
- **depth** (deeper pages, all of them, up to what exists).

Graph for H4: pages plus every list membership (list-only fans with fewer than 2 memberships dropped).

- P4: v0 adds the most 10-core edges per call; for delta R@100 per 100 calls on val cases, ring pages >= overlap-first
  > design-v3 ~ uniform > ring lists > depth.
- **K4** (kills v0 as the background crawler): at b = 3,000, v0's delta R@100 is below the best alternative's with a
  95% paired interval below 0.

## Decision rule for v1 (fixed now)

v1's mix is the policy (or the pages/lists split) with the highest delta R@100 per 100 calls at b = 3,000 in H4, with
10-core edges per call as the tie-break when intervals overlap, and H3's winner deciding the share of second pages.
The recommended limits follow H2 and H3: if K2 fires, no density-led crawling is recommended at all.

## Not tested, said in advance

- TC: the as-of time cutoff is not run for the density curves (the graphs are RH graphs as of today). Reported as untested.
- The person: diagnostic only, not computed unless time allows.
- Replays of logged orders cannot show what a policy would have picked from a state it never saw (v0's rewards were
  computed with bg-round0 and the holdout already held). Stated as a limit.

## Addendum 1 (2026-10-18, after H1, H1-post and H2 ran; before H5 is run)

H1's P1b failed and H1-post (not preregistered) explains it; H2's P2 held (results in notes.md). Added before running:

### H5. The extension's limits: fans per list and list pages (0 calls)

Simulate the extension's selection on the lists of the person's items held in the pin (round0-buyers, synthesis-r1
whole lists, r0-replay): a fan's shared count = the number of the person's item lists naming them; per list, the top N
buyers by shared (ties by a fixed hash) are taken; the union is the graph's fan set (pages held in the pin; coverage
reported), cases' rows as always. N in {5, 15, 30, 60, every buyer}; shared counted from each list's first page only
(the extension's one page) and from every page held.

- P5a: delta(RP3* minus best pop) R@100 rises with N, by about H2's slope per doubling of selected fans.
- P5b: first page vs every page changes the selected set little (Jaccard above 0.8 at N 15) and delta by less than
  0.5 points.
- K5: delta at N 30 minus N 15 has a 95% interval below 0 (more fans per list hurts). Then the recommended per-list
  limit stays at 15.
- Coverage below 90% of selected fans with a page at some N: that N is reported as untested.

### H2 control under RHC

Run as preregistered (whole 72 h carts hidden). Reported beside H2.

## Addendum 2 (2026-10-18, after critique 1; written before late.py, tc.py, lists_tuned.py and ease_lists.py run)

Seen before writing: critique-1.md and the critic's reruns (critic1/scale.py: one late base, 1,500 calls, uniform drawn
5 times, the other pools as their last 1,500 calls). Nothing below has been scored by me. Kill criteria K1 to K5 and
the first report's v1 kill criterion stay as written; the ones below are new.

### The preregistered decision rule, applied as written

H4 at 3,000 calls: design-v3 +1.67, uniform +1.61, intervals overlapping; the tie-break (10-core edges per call) gives
design-v3 (37 against 19). **The rule picks design-v3, not v1.** I do not apply it to the crawler, and say why, as an
amendment: the tie-break was chosen before H4 and H4 found 10-core edges per call anti-correlated with the gain
(Spearman -0.89), so it now selects for the property that does not pay. The amendment replaces the tie-break with a
prospective arm test (K9). design-v3 is a finite stratified sample of the same ring-1 frame (buyers of the person's
items), not a separate frontier.

### H6. Every policy contrast at the late base, with draw variance (0 calls)

Late base = the pin minus: all non-val holdout first pages, all synthesis-r2 (design-v3) pages, the last 3,000 of
bg-round0 (overlap-first) pages and of bg-ring pages in log order, every bg-ring list, every depth-probe page. Each
policy is drawn from its reserve: 1,500 calls at random, 5 draws (uniform, design-v3, overlap-first, ring pages), 3
draws (v0 as run = 750 ring pages + 750 ring lists; ring lists alone). Graph as H4 (pages plus lists, list-only fans
with fewer than 2 memberships dropped). 928 val cases, RH-d. Intervals: a two-level bootstrap (cases resampled, and each
policy's draws resampled with replacement and averaged), 2,000 draws. Draws of 1,500 from a reserve of about 3,000
overlap, so the draw variance is a lower bound; said beside it.
- P6a: uniform minus overlap-first above 0 (lower bound above 0).
- P6b: uniform, design-v3 and ring pages are not separable (intervals include 0).
- **K6:** uniform minus overlap-first includes 0 with draw variance. Then "ring-1 uniform beats overlap-first" has no
  offline support at the scale v1 starts from, and only K9 can establish it.

### H7. List harm with a tuned popularity penalty (0 calls)

Graphs: the full pages graph, and the same plus all 17,564 bg-ring lists' memberships of paged fans (H4-post's
construction). RP3 alpha 0.5, beta in {0, 0.25, 0.5, 0.75, 1.0}, tuned per graph on 1,000 seeded train-bucket uniform
cases (their own RH-d world), then scored on the 928 val cases.
- P7: lists lower val R@100 at each graph's own tuned beta (interval below 0).
- **K7:** the interval includes 0 or is above it. Then "lists never as training edges" is withdrawn: it was the untuned
  penalty, and lists become a tuning question.
- EASE (ease_lists.py, heavy slot, 1/4 of the fans because the full dual Gram does not fit): lambda in {250, 1000,
  4000} on both graphs, best against best on val (an oracle choice, reported as such). Descriptive, no kill.

### H8. TC for the finalists, and the person as a diagnostic (0 calls)

Six global cutoffs T = NOW minus 90, 120, 150, 180, 210, 240 days, horizon 90 days. Graph = (late base + one draw of
each policy) with only edges dated before T; for the person's origin, list memberships of the person's items bought at
or after T are dropped too. Cases: the 928 val fans, history = their first-page albums bought before T (at least 3),
targets = those bought in [T, T + 90 days) (at least 1), the person's albums excluded. pop60 counted back from T.
Policies: base, uniform, design-v3, overlap-first, ring pages, v0 (draw 0 each). Headline as RH: gain in (RP3* minus the
better of pop and pop60) over the base.
- P8: Kendall tau between the RH (H6) and TC orderings of the five policies is at least 0.6.
- **K8** (the first report's TC criterion, read early on this pin): uniform's gain is below v0's at 3 or more of the 6
  cutoffs. Then the background crawler reverts to overlap-first pages.
- The person: one case per cutoff with a target (history = their albums bought before T, all of them). Reported as
  Kendall tau against the val ordering, "exposure-confounded", and selection-confounded in favour of ring-1 pools
  (those fans were chosen as buyers of the person's later items too). No verdict rests on it.

### K9. The prospective arm test (replaces the first report's train-bucket kill criterion as the decisive one)

v1 splits its page calls in equal thirds among three arms, by a hashed slot: R1U (ring-1 fans in hash order, from the
half of the ring-1 frame its hash assigns it), R1O (ring-1 fans of the other half, ordered by how many of the person's
items' lists name them, as overlap-first did), R2 (fans on 3 or more held lists who are not ring-1, v0's page order).
Every pick is logged with its arm. Depth share 0 (H3 tied, H3b negative, the critic's true-depth rerun +0.05 [-0.18,
+0.29]).
At the first pin after v1 has run at least 5 days: common base = that pin minus every bg-ring1 page; each arm's first n
pages added (n = the smallest arm's completed calls); val uniform cases under RH-d; draw variance from 5 random halves of
each arm's pages, combined with case resampling as in H6.
- **K9:** R1U minus R1O or R1U minus R2 has a 95% interval that includes 0 or is below it. Then ring-1 uniform is not
  the frontier: an arm that beats R1U with a lower bound above 0 takes it; if none does, v1 is "pages, not lists" and the
  frontier is chosen for cost. The same contrasts under TC (H8's cutoffs) must not reverse at 4 or more of 6.

## Addendum 3 (2026-10-18, after H6, H7, H8 and h2tc ran on this pin; for the next pin only)

- **K10:** on the next pin, the TC slope of RP3* minus the better popularity per doubling of paged fans (h2tc.py's
  protocol, nested fractions of the new pages graph, six cutoffs counted back from that pin's newest edge) has a 95%
  upper bound below +0.1. Then fan count stops paying under TC and the crawler's case rests on RH alone.
- K8's consequence is applied: v1's default frontier is overlap-first pages (ARMS = ("R1O",)), ring-2 pages after ring
  1 is used up. K9 is read only if the arms are switched on.
