# Round 2 log

Newest first. The entry format and the rules are in `../README.md`.

## 2026-12-02 · r7-confirm · the ranker that would ship against today's, on the held-back half, read once
Bar: the ship gate for the new night (spec 025; D25, the person: "Held-back half only"). Every choice since R1 (the
sources, the label, the training size, the input's shape, the settings) was made on one half of the benchmark's
validation fans. The other half (`bench.half`: "confirm") has been read by nothing: its tables were built ahead
(`r7-confirm/spec-prepare.json`, no score computed). One read, three benchmark cutoffs, three seeds an arm, fans
paired: `today` (the night's ranker as it runs, R0's configuration) and `final` (what R5b's rule ships: the walk
300, EASE 300, the model's 600, its thin 300, the new releases; the model's score and rank as features;
little-bought albums counted twice; 12,000 training fans a cutoff; R5b's settings or the night's, by its rule).
Rule: **`final` goes to the person as ready for the night if recall@100 over `today` has an interval above zero on
this half and the guard holds here too (albums with 5 to 49 buyers at 300 no more than 0.5 below `today`'s, D20).
If the interval reaches zero or the guard fails, nothing ships on this evidence, and the half is spent either way:
it is not read again for a second try.** Read beside it, with no rule: the gain here against the same two arms on
the first half (a gain much smaller here says the choices fitted that half, and by how much), recall@300, the
strata. Expected: +1.6 to +2.0 at 100 (the first half's level difference is about +1.9, less a little for some ten
choices made on it, each small and most of them several intervals wide), the niche row up by 3 or more. Not this
entry: the test window (later, on what is live, D25); the independent read of the entry and the code follows this
run, before the person decides. CPU: six fits; about $3.
Ran: 4001887 (the checkout's head at the launch; the round's code and `ml/local` are 0498bd0's, no file of either differs) · `uvx modal run --detach A::ranker --spec r7-confirm/spec.json` · 2026-12-03 11:40 to about 12:25 EST ·
CPU, six fits (today's 6 minutes each, the final's 35 to 38 on 87 million rows), about $3. The run kept each fit
as it finished (`rank.kept`), after R5b.
Result (`r7-confirm/summary-r7.json`; the held-back half: 5,502 fans, 77,708 purchases, three cutoffs, three seeds
an arm, fans paired; `final` minus `today`):

| | today | final | final minus today |
| --- | --- | --- | --- |
| recall@100 | 10.45 (sd 0.07) | 12.97 (sd 0.03) | **+2.52 [+2.22, +2.82]** |
| recall@300 | 14.02 | 18.69 | +4.68 [+4.33, +5.00] |
| albums with 5 to 49 buyers, at 300 | 12.82 | 17.06 | +4.24 [+3.75, +4.74] |
| albums with 50 or more, at 300 | 23.45 | 30.51 | +7.06 [+6.44, +7.67] |
| a band new to the fan, at 300 | 8.18 | 13.22 | +5.05 [+4.63, +5.45] |
| a band the fan holds, at 300 | 31.41 | 35.21 | +3.80 [+3.23, +4.38] |
| albums with 1 to 4 buyers, at 100 | | | +0.32 [-0.08, +0.78] |
| tracks sold on their own, at 100 | 5.18 | 6.75 | +1.58 [+1.11, +2.08] |
| the candidates hold (any place) | 15.39 | 23.94 | |

**Verdict: the rule is met.** Recall@100 over today's has an interval wholly above zero and the guard holds with
room (the niche row rises by 4.24 where the guard allowed a fall of 0.5). The baseline is the same on both halves
(today 10.45 here, 10.32 on the first), so the halves are alike; the gain is larger than expected (+1.6 to +2.0
was written down, +2.52 found). The expectation was wrong in a known way: it was taken from the first half's
+1.94 for an earlier shape (the model's list at 300, R2b), and this is the first benchmark number of any kind for
the final shape at 12,000 fans (the model's list at 600; R5b, which would have given the first half's, never
finished). So the comparison "how much smaller on the held-back half" has no first-half number to stand against
for this exact arm; what can be said is that the held-back half shows no shrink against the nearest one. What it
does not show: tracks sold on their own are 10.4% of these purchases (from the two rows: all 12.97, on an album
13.69, on their own 6.75) and 0.70 of the 12.97, and the night cannot list one until 025's slice 4, so the first
nights serve the album part; and the cost of a week-old model is unmeasured (D27). The half is spent. Next: the
independent read of this entry's code path without the conclusion, then the switch (the person, 2026-12-03:
"Switch if it passes").
**The independent read (2026-12-03, a reader given the bar and the code and not the result): nothing blocking
found.** Sound, with the lines it rests on: no label window reaches a benchmark cutoff (they end 14 to 15 days
before); the graph, the counts, the histories and the candidate model's catalogue all cut at the cutoff; the
held-back fans are in no training table and no candidate model's training fans; both arms are scored on the same
fans and targets with one denominator, seeds averaged a fan before the arms are paired; the kept-fit cache returns
nothing for another configuration, cutoff set, seed, arm or half. **To be said beside the number, and now said:**
(1) the held-back half is new fans, not new time: the same three cutoffs and release every choice was made on, so
the interval says nothing about fit to these months (the test window is for that, D25); (2) `final` is scored with
a model trained at the scoring day, and the night's is up to a week old and its ranker's newest cutoff seven weeks
back and 28 days apart, not 30 (the week-old check is set aside, D27); (3) `today` is the night's recipe on the
round's purchases (tracks sold on their own counted, another 3,000 training fans by hash, release v14 without
024's flagged items), not literally the list served tonight; (4) "read by nothing" overstated it: the preparing
run joined the held-back fans' labels into their tables and reported each table's count of positives, S1 and S1b
drew Like this cases from the whole validation bucket, and round 1 and the night's weekly gate use both halves;
none of them chose anything in either arm; (5) the candidate model is one seed a cutoff, so the interval carries
none of its training variance. Its check of the commit: the summary reads 4001887, clean, as above.

## 2026-12-02 · s3-stale-source · a week-old candidate model as the ranker's source
Bar: the serving plan's one thing to measure before the new night ships (`docs/tech/recs-serving-plan.md`). The
ranker is trained on lists from a candidate model trained exactly as of each cutoff; in the night the model is
trained once a week, so it is up to seven days old when it lists: it has never seen the fans' newest purchases as
training data, and an album first sold since has no place in it at all. One cutoff, the newest (2026-10-15): the
final's configuration trained as of 2026-10-08 (`s3-stale-source/spec-cg.json`, `r1cg7`), listing for the
benchmark's validation fans at 2026-10-15 from their purchases up to then, over the albums it knew a week before.
The ranker is the reference configuration's own fit, unchanged; only the validation table's candidates and the
two features from the model change. Read: recall@100 and @300 of the ranker with the week-old source minus the
same ranker with the exact one, fans paired, one cutoff; the niche row; and the candidates either holds. Rule:
**a loss at recall@100 with an interval wholly below -0.2 means the night retrains the model more often than
weekly, or the ranker is trained on week-old lists so that it meets at training what it meets at serving;
anything smaller ships weekly as planned.** Expected: -0.05 to -0.15 at 100: a fan's vector comes from their
purchases, which are current either way; what goes stale is seven days of other fans' purchases in the album
vectors and the albums of that week, which are the new-release source's and the feed's (D14). One GPU run of
about 70 minutes ($1.20), a cutoff file and one table, CPU; about $2.

## 2026-12-02 · s1b-like-then-taste · today's walk for what is like the seed, the model for what of it is for this fan
Bar: the person, on S1's result: "why not use today's walk, longer list, then sort by the model? isn't that the best
outcome?". S1 tried the model as the judge of what is like a seed and it is half the walk. It did not try the
model at what S2 showed it does well: sorting a list by the asking fan's taste. Same cases and ruler as S1 (800
seeds a bucket, recall@20 and @100 against `server_recent`). Arms: `taste100`, `taste200`, `taste500` (the walk's
first 100, 200 or 500, sorted by the fan's vector against each album's, the fan's vector from their purchases
before the cutoff as the model meets them at serving); `rrf_taste` (the walk's order fused with that taste over
everything the walk reached). Rule: **a taste arm becomes Like this's default order if recall@100 over the walk's
own order has an interval above zero on all cases and in no bucket an interval wholly below zero.** What this
ruler can and cannot say: its targets are what the fan bought next, so it rewards "for this fan" directly and is
blind to "like the seed": an arm that drifted from the seed toward the fan's usual shelf would still score. The
walk's first K bounds that drift, which is why K is an arm. Expected: `taste100` +0.3 to +1.0 at 20 and nothing
at 100 by construction (the same 100 albums); `taste500` +1.0 to +2.5 at 100 (the walk's 500 hold more of what is
bought than its 100, and the sort is right three times in four, W24); `rrf_taste` between. One CPU job of about
45 minutes, under $1.
Ran: c33c3b6 · `uvx modal run --detach A::surface --kind like-taste --name s-like-taste` · CPU, about 55 minutes, under $1.
Result (`s1-like-this/summary-s1b.json`; 800 seeds a bucket; each arm minus today's order):
| Seed's buyers | Today's walk @100 | First 200 by taste | First 500 by taste | The walk fused with taste | The same at 20 (walk; fused) |
| --- | --- | --- | --- | --- | --- |
| Under 20 | 1.84 | +1.15 [+0.60, +1.80] | +1.65 [+1.01, +2.36] | **+1.68 [+1.09, +2.36]** | 0.70; +0.81 [+0.40, +1.29] |
| 20 to 200 | 6.16 | +0.45 [-0.30, +1.18] | +0.97 [-0.08, +1.95] | **+2.66 [+1.77, +3.52]** | 2.94; +0.65 [-0.10, +1.44] |
| Over 200 | 7.80 | +0.91 [+0.11, +1.70] | +2.15 [+1.06, +3.16] | **+3.45 [+2.35, +4.53]** | 3.79; +1.39 [+0.52, +2.29] |
| All | 5.26 | +0.83 [+0.41, +1.26] | +1.59 [+1.06, +2.11] | **+2.59 [+2.09, +3.13]** | 2.48; +0.95 [+0.55, +1.36] |

The walk's first 100 sorted by taste: +0.69 [+0.26, +1.11] at 20.
Reading: **the person's guess holds: the walk for what is like the seed and the model for what of it is for this
fan finds half as much again as the walk alone (7.86 against 5.26 at 100), in every bucket. By the rule the walk
fused with the fan's taste is Like this's default order.** `taste500` came out as expected (+1.59); the fusion was
expected between the sorts and is above all of them: keeping the walk's own order as half the vote is worth more
than a longer list sorted by taste alone, because the walk's order carries what the model does not know, how
strongly an album goes with this seed. Read with S1: the same model that is half the walk at judging likeness
adds half again to it at choosing among what is alike. The ruler's blind side stands: these are the fan's next
purchases, so "for this fan" is rewarded and drift from the seed is not seen; the fusion drifts least of the
arms, since the walk still orders it. That is what the person's two versions in production are for (D26).
Next: 027's second engine is the walk fused with the asking fan's taste. On the server that is the walk's own
first 500 (its `TOP`) and one score an album from the vectors' file; the arm scored here fused over everything
the walk reached, so the served form sits between `taste500` and this number until it is scored itself.
Findings: W25 (new).

## 2026-12-02 · s1-like-this · the candidate model as Like this's engine, against today's walk
Bar: D17's plan, brought forward (the person, 2026-12-02: "run the like this experiments"). Today's Like this on the
server is a walk from the seed's buyers, each purchase weighted by its recency, divided by the album's buyers to
the power 0.2 (`server_recent` in the check behind spec 020, `ml/research/like/server_check.py`). The same check's
cases and ruler, called, not copied: a validation fan's newest album before 2026-09-15 is the seed, what they buy
in the next 30 days the targets, the seed and what they hold banned; cases in three buckets by the seed's
buyers (under 20, 20 to 200, over 200), 800 each; recall@20 and @100. On the round's purchases (v14, singles as
albums), so today's engine is scored again here, not read from the old file. The model: `r1cg/final` as of
2026-09-15 (`train/surfaces.py`). Arms: `fan1`, the seed as a fan of one purchase bought today, through the fan
tower; `near`, the albums nearest the seed's own vector; each from the last step and from the second half's
averaged weights (W20: the average is the better model alone); and each of the last step's two fused with today's
engine (reciprocal ranks).
Rule: **an arm becomes Like this's engine if recall@100 over `server_recent` on all cases has an interval above
zero and in no bucket an interval wholly below zero.** A fused arm counts: the walk stays on the server either
way. Otherwise today's engine stays and the model is not used for this surface. Expected: the model alone below
the walk where the seed has many buyers (the walk reads exactly who bought it) and at or above it under 20 buyers
(a seed nobody else has bought much is where vectors generalise): -0.5 to +0.5 at 100 over all cases; the fused
arms +0.2 to +0.8. `near` above `fan1`: the fan tower has rarely seen a history of one purchase. One CPU job of
about 45 minutes, under $1.
Ran: f6cdbc7 · `uvx modal run --detach A::surface --kind like --name s-like` · CPU, 46 minutes, under $1.
Result (`s1-like-this/summary-s1.json`; 800 cases a bucket, 2,400 in all; recall@100, each arm minus today's engine):
| Seed's buyers | Today's walk | `fan1` | `near` | Walk fused with `fan1` | Walk fused with `near` |
| --- | --- | --- | --- | --- | --- |
| Under 20 (median 7) | 1.84 | -0.38 [-1.11, +0.36] | -0.20 [-0.95, +0.55] | +0.38 [-0.20, +1.00] | +0.25 [-0.30, +0.87] |
| 20 to 200 (median 67) | 6.16 | -3.62 [-4.79, -2.49] | -3.65 [-4.83, -2.47] | -0.51 [-1.27, +0.20] | -0.43 [-1.09, +0.25] |
| Over 200 (median 424) | 7.80 | -4.65 [-5.84, -3.56] | -3.97 [-5.12, -2.90] | -0.51 [-1.17, +0.13] | -0.72 [-1.35, -0.10] |
| All | 5.26 | -2.88 [-3.48, -2.29] | -2.61 [-3.20, -2.01] | -0.21 [-0.59, +0.15] | -0.30 [-0.66, +0.06] |

At 20 the same order: the walk 2.48 over all cases, the model's arms 1.30, the fusions 2.3 to 2.4. The averaged
weights change nothing (2.5 against 2.4 to 2.7). Popularity among what the seed's buyers bought: 0.82.
Reading: **no arm meets the rule: today's walk stays Like this's engine, and the candidate model is not used for
this surface.** Expected the model alone within half a point of the walk and the fusions ahead: both wrong, and
the first by a wide margin (-2.6 to -2.9). From one seed the walk reads exactly who bought it and what else they
bought, lately; a vector trained to place a fan among albums says where an album sits, which is a blunter thing
than its own buyers' shelves. Once a seed has 20 buyers the model is half the walk. The one place it is not
behind is a seed with under 20 buyers, where the walk has little to read: alone a tie, fused +0.4 with an
interval that holds zero. That is the bucket the server already treats apart (`THIN`), and 800 cases cannot settle
a difference of that size.
Next: Like this keeps its engine; spec 027 is pages and links only. Possible, not planned: the fusion for seeds
under 20 buyers alone, with enough cases to see +0.4.
Findings: N21 (new).

## 2026-12-02 · s2-taste-sort · the candidate model's score as "sort by your taste"
Bar: the person's third surface (2026-12-02: sort by "your taste" on the feed, a fan's page, discover, an album
list; "sounds good" to using the candidate model's score, not the ranker: the ranker's features exist only for
the night's candidates). Never measured: whether a fan's vector against an album's vector puts what the fan will
buy above the rest of a list they are looking at. 1,500 validation fans at 2026-09-15; for each, one of their
next 30 days' purchases picks two lists that hold it: the page of another fan who bought it (their newest 200)
and its label's catalogue (10 to 500 albums), without what the fan holds. The yardstick is AUC inside the list:
the chance a bought album is sorted above one that was not. Sorters: the model's score from `r1cg/final` (last
step, and the averaged weights), the walk from the fan's history (the night's, which no surface could serve in
real time: it is the strong reference), popularity, and the list's own order, newest first. A list was chosen
because it holds a purchase, so levels are for comparing sorters, not for promising a hit rate.
Rule: **the model's score is the taste sort if its AUC is above popularity's and above the list's own order with
intervals above zero on both kinds of list.** Against the walk it is read, not ruled: within 0.03 is as good as
the reference; further below says a served walk score would be worth building. Expected: the model 0.70 to 0.80,
the walk about the same, popularity 0.55 to 0.62, the list's order near 0.5. One CPU job of about 30 minutes,
under $1.
Ran: f6cdbc7, then 95a1f77 with one comparison added (each sorter against the list's own order, which the rule
needs paired and the first run had not computed; the tree held only the first run's untracked summary) ·
`uvx modal run --detach A::surface --kind taste --name s-taste` · CPU, seven minutes a run, cents.
Result (`s2-taste-sort/summary-s2.json`; 1,005 fans, 1,205 lists; AUC inside the list):
| Sorter | Another buyer's page (965 lists, 90 albums) | A label's catalogue (240 lists, 68 albums) |
| --- | --- | --- |
| The candidate model's score (last step) | **0.765** | **0.773** |
| ... from the averaged weights | 0.763 | 0.770 |
| The list's own order, newest first | 0.684 | 0.720 |
| The walk | 0.616 | 0.747 |
| Popularity | 0.447 | 0.708 |

The model minus popularity: +0.319 [+0.297, +0.339] and +0.065 [+0.022, +0.112]. Minus the list's own order: +0.082
[+0.057, +0.106] and +0.053 [+0.009, +0.096]. Minus the walk: +0.150 [+0.131, +0.168] and +0.026 [-0.013, +0.069].
Reading: **the rule is met on both kinds of list: the candidate model's score is the taste sort.** Its level was as
expected (0.70 to 0.80). Three expectations were wrong. The walk is not the model's equal on a stranger's page
(0.62): it gives nothing to an album its two steps never reach, and most of such a page is that; inside a label's
catalogue, where its neighbourhood is dense, it is as good (within 0.03). The list's own order is not random
(0.68 to 0.72): what a fan buys next from a page or a label is often what is newest there. And popularity on
another fan's page is worse than a coin (0.45): what is bought next from it is the less-bought part. The
averaged weights are no better here.
Next: the taste sort is specified on the model's score (the plan's 026); newest-first is the fallback when the
server does not answer.
Findings: W24 (new).

## 2026-12-02 · r5b-settings-12k · the settings again, at 12,000 fans and on the shape that ships, by a Bayesian search
Bar: the person, 2026-12-02: "do HP tuning on 12,000 and let's ship the best of that", and on the method, "would you
consider a bayesian optimization approach instead of grid here?". R5 tuned at 3,000 fans and found the night's
settings too large for that data, for a tie on the benchmark; at 12,000 fans (W22) and with the candidate model's
list at 600 (R6; the person: "Model's list at 600") the answer may have moved. The configuration
(`r5b-settings-12k/spec.json`): the walk 300, EASE 300, the model's 600, its thin 300, the new releases; the model's
score and rank as features; little-bought albums counted twice; 12,000 training fans a cutoff.
**The search method, and why: Optuna's TPE (multivariate, in four batches of eight), not a grid.** A trial here is
tens of minutes on 16 cores, and seven settings interact (leaves with rows a leaf and the penalty; rate with
trees), which a grid of two or three and single changes cannot see. Searched: leaves 15 to 255, rate 0.01 to
0.1, rows a leaf 10 to 500, column and row sampling, an L2 penalty 0.01 to 100, the LambdaRank cut 30 to 400.
Trees are not searched: each trial is fitted to a cap that follows its rate and read at four tree counts. The
first batch holds the night's settings and R5's best. **Tuned where the benchmark's fans are not**, as R5: fitted
on four training cutoffs, scored on the newest one's 12,001 training-bucket fans, by the bought candidates in the
first 100, at the newest benchmark cutoff alone (a third of the cost; a table four times R5's makes one cutoff a
steadier ruler than R5's three were). The best three trials are tried again at the other two cutoffs and the one
best over all three is chosen: one cutoff's best can be its luck. Every trial is kept
(`summary-r5b.json`, `trials`).
Then, on the benchmark, once: `tuned` and `night` (the same configuration with the night's settings), three
seeds each, fans paired. Rule: **`tuned` ships if recall@100 gains over `night` with an interval above zero and the
guard holds (albums with 5 to 49 buyers at 300 no more than 0.5 below `night`'s); otherwise `night` ships.** Both
are also read against today's ranker (`r0/today`) and `r3/niche2`, for the level. Expected: `night` here 12.3 at
100 and 18.1 at 300 (R2b's +0.32 and R6's +0.6 on top of 11.93 and 17.39); `tuned` over it +0.0 to +0.2, the search
landing on more leaves than R5's 31 and fewer than 127. CPU: tables of 12,000 fans in the new shape (about $4),
32 trials and six rechecks (about $20), six final jobs (about $4); December stands at $102.63 of $150.
Ran: the commit of the entry above · `uvx modal run --detach A::bo --spec r5b-settings-12k/spec.json` · started
2026-12-02 15:39 EST. **Not finished, and stopped by hand at 03:00 on 2026-12-03.** What happened, from the app's
own log: the search's 32 trials ended at about 18:50 (best 0.8496 bought candidates in the first 100 a fan, against
0.8428 for the night's settings and 0.8448 for R5's best); the rechecks ran; during the benchmark fits, at 19:22,
Modal preempted the container that runs the whole pass ("Container terminated due to preemption. Your Function
will be restarted with the same input"), cancelled its six fits, and started the pass again from nothing. The second
pass ran all 32 trials again (the ones kept: `r5b-settings-12k/summary-r5b-trials.json`; best 0.8490, the night's 0.8428, R5's
0.8448; the first pass's trials were overwritten), was preempted again inside the benchmark fits, and was queued
for a third when it was stopped. **No benchmark number exists for `tuned` or for `night` at 12,000 fans on this
shape: the rule cannot be applied.** What the two searches agree on, on the tuning fans only: about 30 to 50
leaves, a rate near 0.014, the tree cap of 1,200, a strong L2 penalty and a LambdaRank cut near 40 to 60, worth
+0.006 on 0.843 (0.7%) over the night's settings and +0.004 over R5's; the niche count a hair lower (0.262
against 0.264). R5's like-sized gain on the tuning fans was a tie on the benchmark. Cost: the pass twice and a
part of its fits twice: December's metered total is $155.32, **$5.32 over the person's $150**, where one pass was
budgeted at about $28. Owed before anything runs again: the pass must resume from what it has kept (trials,
rechecks, each fit's list) instead of starting over when its container is replaced.

## 2026-12-02 · r6-sources · how many albums each source gives the ranker, and how long its input is
Bar: the person, 2026-12-02: "more tuning in terms of input length and ratio between sources can be beneficial",
beside "do HP tuning on 12,000 and let's ship the best of that". The ranker is given 300 albums from each of the
walk, EASE, the candidate model and its thin list, plus the new releases: 1,330 a fan, the counts never tried
otherwise. (The candidate model's own input, a fan's purchases, was tried at 100 against 256 and tied: N17.) One
wide table a cutoff is built (`wide@k600`: every source 600 long, each row's place in each source kept) and every
arm is cut from it (`rank.take`), at 3,000 training fans a cutoff, the reference's label and features, one seed
(`r6-sources/spec.json`). `all300` is the reference's own shape cut from the wide table: the control, since the
night's rank features are computed on the wide candidates and not recomputed; arms are read against it, fans
paired. Input length: `all150`, `all600`. One source at a time, the others at 300: `cg150`, `cg600`, `walk150`,
`walk600`, `ease0` (EASE gone as a source, its features kept), `ease600`, `thin0`, `thin600`.
Rules. **A shape is adopted if recall@100 gains over `all300` with an interval above zero and the guard holds
(albums with 5 to 49 buyers at 300 no more than 0.5 below `all300`'s).** **A smaller shape is adopted on a tie**
(the interval holds zero and the estimate is no worse than -0.05 at 100 and at 300): fewer candidates are less
for the night to build and score. The winners among single sources are then fitted together once before
anything is believed, and the choice goes to the tuning at 12,000 fans. First read: `all300` against `r3/niche2`,
which it should match.
Expected: `all600` +0.1 to +0.3 at 100 and +0.5 to +1.0 at 300 (more of what is bought is there to rank), most of
it from `cg600`; `walk600` under +0.1 (300 more of the walk add 2.55 to a set the model has since filled);
`ease0` a tie or -0.1; `ease600` a tie; `thin0` a tie on the total and -0.5 on albums with 1 to 4 buyers;
`all150` -0.2 to -0.5. CPU: ten wide tables, their lists and scores, eleven jobs of three fits; about $5.
Ran: 2f1cd44 · `uvx modal run --detach A::ranker --spec r6-sources/spec.json`, then `A::ranker_board` · CPU, ten wide
tables, eleven jobs of three fits in 7 to 15 minutes each, 35 minutes end to end; about $4 by the meter.
Result (`r6-sources/summary-r6.json`; one seed an arm against `all300`, fans paired). The control matches the
reference it stands for: `all300` 11.99 at 100 and 17.41 at 300 (`r3/niche2`: 11.93, 17.39).
| Arm | Candidates hold | Recall@100 | Recall@300 | 5 to 49 buyers @300 | 1 to 4 buyers @300 | Training rows |
| --- | --- | --- | --- | --- | --- | --- |
| `all300` (the control) | 21.08 | 11.99 | 17.41 | 16.29 | | 17.5 M |
| `all150` | 17.06 | -0.37 [-0.56, -0.19] | -1.52 [-1.77, -1.27] | -1.43 | +0.53 | 10.7 M |
| `all600` | 25.75 | +0.04 [-0.15, +0.22] | **+0.83 [+0.61, +1.05]** | +1.13 | -0.00 | 31.3 M |
| `cg600` | 23.66 | +0.02 [-0.15, +0.20] | **+0.63 [+0.43, +0.83]** | +0.81 | -0.19 | 21.6 M |
| `cg150` | 19.11 | -0.21 [-0.38, -0.05] | -0.78 [-0.97, -0.58] | -1.16 | +0.32 | 15.4 M |
| `walk600` | 22.84 | -0.10 [-0.26, +0.05] | +0.34 [+0.18, +0.50] | +0.28 | +0.06 | 21.1 M |
| `walk150` | 20.02 | -0.13 [-0.30, +0.02] | -0.28 [-0.44, -0.12] | -0.29 | +0.00 | 15.9 M |
| `ease0` | 19.94 | -0.02 [-0.17, +0.14] | -0.12 [-0.29, +0.02] | +0.10 | +0.01 | 14.6 M |
| `ease600` | 21.87 | -0.08 [-0.23, +0.07] | +0.07 [-0.06, +0.22] | -0.00 | -0.11 | 21.8 M |
| `thin0` | 20.88 | -0.03 [-0.19, +0.13] | +0.02 [-0.10, +0.14] | +0.02 | -0.54 | 15.1 M |
| `thin600` | 21.14 | +0.04 [-0.10, +0.17] | +0.09 [-0.03, +0.19] | +0.11 | +0.11 | 19.7 M |

Reading: **by the rule, nothing is adopted: no shape moves the first 100.** Twice the input finds 4.7 points more
candidates (25.75) and none of it reaches the first 100 (+0.04); half the input costs 0.37 there. **The whole
effect is past 100: at 300, twice the input is +0.83, and the candidate model's list alone at 600 is +0.63**, with
the little-bought row up 0.8 to 1.1. As expected in direction and size at 300; at 100 I expected +0.1 to +0.3
and there is nothing. The first 100 are filled from each source's own top, which every shape here already
holds; depth only pays where the list is deep. Source by source: the model's list is the one whose length
matters both ways (150: -0.21 at 100); the walk's matters a little at 300; EASE as a source is nearly nothing
(-0.02 at 100, -0.12 at 300, its interval reaching zero: it stays by the rule's 0.05, narrowly); EASE longer is
nothing; the thin list is the thin row and nothing else (-0.54 without it, as R1 found), and no better longer.
The rule was written at 100 because that is the night's gate. **The list the night serves is 200 long**, which
the benchmark does not score: between a tie at 100 and +0.6 to +0.8 at 300. So the rule's verdict and the
product's interest may differ here, and that is the person's to settle before the tuning at 12,000 fans picks
its tables: the shape as it is; the model's list at 600 (24% more rows, a minute more of scoring a cutoff, no
more walk or EASE); or everything at 600 (79% more rows, the walk and EASE twice as long).
Next: the person's choice of shape; then R5b on it.
Findings: W23 (new).

## 2026-12-02 · r5-settings · the ranker's settings, tuned once
Bar: last in the person's order (D21: "the settings pass and HP tuning"). The reference (`r3/niche2`) is fitted
with the night's settings, never tuned: 400 trees, 63 leaves, rate 0.05, 50 rows a leaf, rows and columns
sampled at 0.8, LambdaRank cut at 100. **Tuned where the benchmark's fans are not**: at each benchmark cutoff the
ranker is fitted on its training cutoffs but the newest and scored on the newest's table (3,001 training-bucket
fans, a month after anything it was fitted on), by the bought candidates in a fan's first 100. After the
round's lesson on checkpoints (W20), nothing is chosen on the fans it is then scored on. The pass
(`r5-settings/spec.json`): the reference's settings at three seeds, for the yardstick's noise; a grid of leaves
(15 to 255) by rate and trees (0.1, 0.05, 0.02, each read at three tree counts from one fit); then single changes
around the grid's best (rows a leaf, column and row sampling, an L2 penalty, the cut, LambdaRank's
normalisation off, the cross-entropy ranking loss), **each kept only if it is ahead at all three cutoffs**; the
kept ones together, used only if together they beat the grid's best. The chosen settings are then fitted as the
night fits, on all five cutoffs, at three seeds, and scored on the benchmark once: arm `tuned` against the
reference, fans paired. Rule: **`tuned` becomes the reference if recall@100 gains with an interval above zero and
the guard holds (albums with 5 to 49 buyers at 300 no more than 0.5 below 16.31).** Expected: +0.05 to +0.3 at
100: boosted trees on 25 features forgive their settings, and the night's are sensible; the likeliest change is
more trees at a lower rate. A tie means the night's settings stay. About 35 tuning fits of three cutoffs each and
three final ones, CPU, about $6; December stands at $87.92 metered, and the limit has to be at $150 (D21) for the
rest of the month's work.
Ran: 2149989 · `uvx modal run --detach A::tune --spec r5-settings/spec.json`, then `A::tune_board` · CPU, 35 tuning
jobs of three fits (4 to 33 minutes each) and three final ones, 80 minutes end to end; about $8 by the meter with
R2b's last fits beside it.
Result (`r5-settings/summary-r5.json`). The yardstick (bought candidates in the first 100, on the newest training
cutoff's fans, mean of three cutoffs): the reference's settings 0.7540, seed sd 0.0003. The grid:
| Leaves | Rate 0.1 (100 / 200 / 400 trees) | Rate 0.05 (200 / 400 / 800) | Rate 0.02 (400 / 800 / 1,600) |
| --- | --- | --- | --- |
| 15 | 0.759 / 0.756 / 0.750 | 0.762 / 0.765 / 0.761 | 0.762 / 0.764 / 0.765 |
| 31 | 0.759 / 0.757 / 0.739 | 0.761 / 0.757 / 0.749 | **0.767** / 0.765 / 0.760 |
| 63 | 0.752 / 0.744 / 0.720 | 0.761 / 0.753 (the night's) / 0.738 | 0.765 / 0.765 / 0.754 |
| 127 | 0.739 / 0.715 / 0.679 | 0.750 / 0.737 / 0.712 | 0.764 / 0.756 / 0.735 |
| 255 | 0.717 / 0.691 / 0.654 | 0.741 / 0.714 / 0.688 | 0.754 / 0.739 / 0.721 |

The grid's best: 31 leaves, rate 0.02, 400 trees (0.7665). Of 17 single changes around it none was ahead at all
three cutoffs (the nearest: an L2 penalty of 50, 0.768, ahead at two); LambdaRank's normalisation off 0.754; the
cross-entropy ranking loss 0.705. So the chosen settings are the grid's best. On the benchmark, three seeds against
`r3/niche2`'s three, fans paired: recall@100 **+0.09 [-0.02, +0.19]**, recall@300 -0.04 [-0.14, +0.06]; own-band at
100 +0.53 [+0.29, +0.77]; albums with 5 to 49 buyers at 300 -0.06.
Reading: **a tie on the benchmark: the night's settings stay.** As expected in size (+0.05 to +0.3, and the interval
reaches zero). What the grid shows is clearer than the verdict: at 3,000 fans a cutoff the night's ranker has more
capacity than its data wants. Every step toward more leaves or more trees at a given rate loses, the night's own
cell (63 leaves, 0.05, 400) sits 0.014 under the best, and the best is the smallest, slowest corner. The
difference is 1.8% of the yardstick and it did not carry to the benchmark as more than +0.09. Read with R2b: four
times the data is worth +0.32 with the night's settings; the cure for too much capacity is the data, not fewer
leaves. Not known: the best settings at 12,000 fans, where a larger model may be right; that grid is about four
times this one's cost.
Next: the ranker's configuration after R1 to R5 is `r2b/f12000` (the model's top 300 and thin 300 as sources, its
score and rank as features, little-bought albums counted twice, 12,000 training fans a cutoff, the night's
settings): recall@100 12.26, recall@300 17.53 on one seed. Two more seeds confirm it; then its closing review.
Findings: N20 (new).

## 2026-12-02 · r2b-training-size · 12,000 training fans a cutoff, on the candidates and label the ranker has now
Bar: fourth in the person's order (D21), and what R2's own bar asked for: its result on today's candidates
(12,000 fans: +0.14 [+0.04, +0.24] at 100) read again where there is more to learn: 1,330 candidates a fan
instead of 770, four new features, a graded label. One arm against `r3/niche2` (`r2b-training-size/spec.json`):
`f12000`, the reference's configuration on tables of 12,000 training fans a cutoff, built the same way (the
night's sample, the model's lists for those fans, their rows scored). One seed, fans paired. Rule, R2's: **it
becomes the default if recall@100 gains with an interval above zero and the guard holds**; its cost is CPU for
tables four times the size and a fit of about 70 M rows. Expected: +0.1 to +0.3 at 100, a little more than on
today's candidates. If R4 changes the reference's features, this is fitted again with them on the same tables.
CPU: seven lists and tables of 12,000 fans, about 35 minutes each in parallel; about $4.
Ran: a0cd2a6 · `uvx modal run --detach A::ranker --spec r2b-training-size/spec.json`, then `A::ranker_board` · CPU; the
job of three fits on about 70.7 M rows each took 27 minutes.
Result (`r2b-training-size/summary-r2b.json`; one seed against `r3/niche2`'s three, fans paired): recall@100
**+0.32 [+0.19, +0.45]**, recall@300 +0.14 [+0.03, +0.25]; at 100, own-band +0.54 [+0.25, +0.85], new-band +0.25
[+0.12, +0.39], albums with 5 to 49 buyers +0.37 [+0.19, +0.54], with 50+ +0.58; the niche row at 300 +0.19.
Reading: **adopted: 12,000 training fans a cutoff is the ranker's default.** On today's candidates the same change
was worth +0.14 (R2); with 1,330 candidates a fan, four more features and a graded label there is more to learn
and the same fans teach more of it. Every row rises and none is traded. Expected +0.1 to +0.3: the top of it.
R4's features changed nothing, so there is no refit owed for them.
Next: the settings pass (R5) was tuned at 3,000 fans; its choice and this size have not been fitted together.
Findings: N18's last line; W22 (new).

## 2026-12-02 · r4-features · the fan's taste as features, and which hand-made features still earn their place
Bar: third in the person's order (D21). The reference is now `r3/niche2`: R1's candidates and features with a
little-bought album counted twice (the person, asked about a new-band lean as well: "Niche only"); recall@100
11.94, albums with 5 to 49 buyers 16.34 at 300 (one seed; two more are running). Six arms, each one change, one
seed, fans paired (`r4-features/spec.json`). Added: `fan`, seven features of the fan's own taste read from before
the cutoff (the mean log buyers of what they hold and the share that is little-bought; how long after an
album's first sale they usually buy; how much they return to the same labels; purchases in the last 90 days;
and each candidate set against the first two: its buyers and its age minus the fan's usual). Removed, to see
what the ranker still needs now that the candidate model's rank is its first feature: `no-blend`, `no-pop` (the
four popularity counts), `no-ease` (EASE's score, rank and flag: the 6 GB matrix), `no-walk` (the walk's four
and BLEND, which is built on it), `no-cg` (the model's four features, its candidates kept).
Rules. **`fan` is adopted if recall@100 gains with an interval above zero and the guard holds (the niche row at
300 no more than 0.5 below the reference's).** **A removed group stays removed if recall@100 and recall@300 are
both ties (the interval holds zero and the estimate is no worse than -0.05) and the guard holds**: a feature
the ranker does not use is a thing the night need not compute. This is about features only: a source whose
features go keeps its candidates here.
Expected: `fan` +0.05 to +0.3 at 100, most on the niche and new-band rows; `no-blend` a tie; `no-ease` a tie or
-0.1; `no-pop` -0.1 to -0.4 (new releases live on it); `no-walk` -0.1 to -0.5; `no-cg` -0.5 to -1.0, which is
what the model is worth as features once its candidates are in. Not in it: features from the candidate model's
vectors (a scoring pass of their own); removing a source's candidates. Six jobs of three fits, CPU, about $1.
Ran: 188aa92 · `uvx modal run --detach A::ranker --spec r4-features/spec.json`, then `A::ranker_board` · CPU, six jobs of
three fits in 8 to 11 minutes each.
Result (`r4-features/summary-r4.json`; one seed an arm against `r3/niche2`'s three, fans paired):
| Arm | Recall@100 | Recall@300 | New band @100 | 5 to 49 buyers @100 |
| --- | --- | --- | --- | --- |
| `fan` (seven features added) | +0.06 [-0.07, +0.21] | +0.01 [-0.12, +0.14] | +0.11 | +0.14 |
| `no-blend` | +0.03 [-0.10, +0.14] | -0.07 [-0.18, +0.04] | +0.00 | +0.20 [+0.04, +0.35] |
| `no-ease` | -0.15 [-0.29, -0.02] | +0.01 [-0.10, +0.12] | -0.20 | +0.14 |
| `no-cg` | -0.38 [-0.55, -0.19] | -0.19 [-0.34, -0.04] | -0.34 | -0.28 |
| `no-pop` | -0.46 [-0.63, -0.27] | -0.30 [-0.45, -0.15] | -0.45 | -0.68 |
| `no-walk` | -0.88 [-1.09, -0.66] | -0.81 [-0.99, -0.65] | -1.05 | -0.63 |

In `fan`'s fit the new features take a fifth of the gain (the candidate's age against the fan's usual is third,
7.4%) and move nothing.
Reading: **nothing is added and nothing can go.** The fan's taste as features is a tie (expected +0.05 to +0.3: the
low end, inside the noise): the trees use them, in place of what they were already getting from the candidate's
own age and popularity beside the fan's history length. Every hand-made group still earns its place with the
model in: the walk most (-0.88 without it, more than the model's own features at -0.38: the model's candidates
matter more than its score, the walk's score more than its candidates), popularity next (-0.46), EASE a little
(-0.15 at 100, nothing at 300), BLEND least (a tie at 100, -0.07 at 300 with new bands at -0.15: it stays by the
rule's 0.05). `no-cg` was expected at -0.5 to -1.0 and is -0.38.
Next: the settings pass (R5) on the reference's 25 features.
Findings: N19 (new).

## 2026-12-02 · r3-labels · what the ranker is asked to learn: purchases that count more, and a longer window
Bar: second in the person's order (D21). The reference (`r1/cg-thin`): recall@100 11.93, new-band at 100 6.82,
albums with 5 to 49 buyers at 100 12.17 and at 300 15.98. Its label is the night's: 1 for any album bought in the
next 30 days. Six arms, each one change to the reference's fit on its own tables, one seed against its three (seed
sd 0.06), fans paired (`r3-labels/spec.json`). Counting some purchases more, through LambdaRank's gain: `newband2`
(a purchase from a band the fan holds nothing of counts twice), `niche2` (an album with under 50 buyers counts
twice), `both2`, `both4` (either, four times: a dose). The window: `h60` (the label is a purchase in the next 60
days) and its control `lag60` (30-day labels on the cutoffs `h60` has to use: a 60-day label needs training to sit
30 days further back, four cutoffs with tables instead of five), so the window is read apart from the older
training months it forces. The score is unchanged: the next 30 days' purchases.
Rules. **A counting arm is adopted if its own row at 100 (new-band targets, or albums with 5 to 49 buyers) gains
with an interval above zero while recall@100 on everything stays a tie or better (the difference's interval
reaches zero or above) and the guard holds (D20).** That is the person's stance as a training signal (D15): lean
to the new and the little-bought, without paying for it in the total. **`h60` is adopted if recall@100 gains with
an interval above zero against the reference**, which has the newer months; `lag60` says why whatever it does.
Expected: `newband2` new-band at 100 +0.1 to +0.3 and own-band down by as much, the total within 0.1; `niche2`
its row +0.1 to +0.4, the total within 0.1; `both4` the same directions, larger, with the total starting to
fall; `lag60` -0.1 to -0.3 (older months, one cutoff fewer); `h60` above `lag60` by 0.0 to +0.2 (more positives,
a blurrier target) and still under the reference. Not in it: purchases the candidates never held (nothing a
ranker can learn from a row it does not have); wishlists and plays (not in the crawl). Six jobs of three fits on
tables that exist, CPU, about $1.
Ran: cf6cf7f · `uvx modal run --detach A::ranker --spec r3-labels/spec.json`, then `A::ranker_board` · CPU, six jobs of
three fits in 5 to 10 minutes each, 15 minutes end to end.
Result (`r3-labels/summary-r3.json`; one seed an arm against `r1/cg-thin`'s three, fans paired; at 100 unless said):
| Arm | Everything | New band | Own band | 5 to 49 buyers | 50+ buyers | 5 to 49 at 300 |
| --- | --- | --- | --- | --- | --- | --- |
| `niche2` | +0.01 [-0.12, +0.14] | -0.06 | +0.09 | **+0.59 [+0.43, +0.76]** | -0.44 [-0.66, -0.22] | +0.36 [+0.23, +0.50] |
| `newband2` | -0.08 [-0.22, +0.04] | **+0.41 [+0.28, +0.56]** | -1.35 [-1.66, -1.03] | -0.23 [-0.40, -0.08] | +0.01 | -0.16 |
| `both2` | -0.07 [-0.20, +0.07] | +0.26 [+0.11, +0.40] | -1.04 [-1.32, -0.78] | +0.20 [+0.05, +0.35] | -0.31 | +0.05 |
| `both4` | -0.18 [-0.33, -0.04] | +0.36 [+0.21, +0.49] | -2.13 [-2.49, -1.78] | +0.27 [+0.10, +0.43] | -0.61 | +0.16 |
| `lag60` | -0.11 [-0.24, +0.01] | -0.18 [-0.30, -0.05] | -0.15 | -0.00 | -0.23 | -0.06 |
| `h60` | +0.05 [-0.09, +0.20] | +0.01 | +0.20 | -0.11 | +0.03 | -0.05 |

Recall@300 on everything: within 0.12 of the reference in every arm. `niche2` on albums with 1 to 4 buyers at 300:
+0.28 [+0.09, +0.50].
Reading: **counting a little-bought album twice moves the list toward them at no cost to the total: +0.59 on its
row at 100, the popular row down 0.44, everything else still. It is adopted** (`niche2` is the new reference once
its two other seeds are in). The effects are larger than expected (+0.1 to +0.4 for the niche row, +0.1 to +0.3
for new bands) and the total as steady as expected. Counting new-band purchases twice also does what it says
(+0.41) and also passes the rule's letter, but its price is not the popular row: it is the fan's own bands,
-1.35 at 100, three times what it gains, and the niche row with it. Both together is a mix of the two; at four
times the total starts to fall, as expected. Whether to lean to new bands at that price is the person's: D14 says
the feed is where a fan's own bands' releases surface, which is a reason to take it; the list losing what the
fan is surest to buy is a reason not to. The window: a 60-day label is worth about +0.16 at 100 over 30-day
labels on the same months, and training a month further back costs -0.11: a wash, not adopted.
Next: `niche2` at seeds 1 and 2 (`spec-confirm.json`); the new-band question to the person; then features (R4)
on the new reference.
Findings: W21 (new).
Confirmed the same day at three seeds against three (`r3-labels/summary-r3-confirm.json`): recall@100 +0.00 [-0.10,
+0.09]; albums with 5 to 49 buyers +0.56 [+0.44, +0.69] at 100 and +0.32 [+0.22, +0.43] at 300; with 1 to 4
buyers +0.28 [+0.13, +0.45]; with 50+ -0.45 [-0.61, -0.29]. One thing the single seed did not show: recall@300 on
everything is -0.08 [-0.15, -0.01], a small real cost past the first 100. The rule reads at 100 and passes; the
person chose it ("Niche only", D22). **The reference: `r3/niche2`, recall@100 11.93, recall@300 17.39, albums with 5
to 49 buyers 16.31 at 300 (the guard's line: 15.81).**

## 2026-12-02 · r1b-averaged-source · the second half's averaged weights as the ranker's source
Bar: first of the person's order for the ranker (2026-12-02: "do 1, 3, 4, 2 in that order. the settings pass and HP
tuning. no need for a personal layer for now. I'll up the budget to $150"). The candidate model's weights averaged
over the second half of training score 0.15 above its last step alone, in 10 of 10 runs (W20). Does the ranker's
list gain? One arm (`r1b-averaged-source/spec.json`): `cg-thin-avg`, the reference's tables rebuilt with the top
300, thin 300 and scores taken from each of the ten models' kept averages (`ckpt/avg.pt`), nothing trained;
three seeds against `r1/cg-thin`'s three, fans paired. Rule: **it becomes the reference if recall@100 minus the
reference's has an interval above zero and albums with 5 to 49 buyers at 300 are no more than 0.5 below 15.98
(D20).** Expected: +0.05 to +0.2 at 100 and +0.1 to +0.3 at 300: a better source by 0.15 of its own recall, read
through a ranker that already takes most of what the source holds. A tie would mean the ranker's order hides the
difference. CPU only: ten lists, ten tables, their scores, three jobs of fits; about $4.
Ran: d8b1935 · `uvx modal run --detach A::ranker --spec r1b-averaged-source/spec.json`, then `A::ranker_board` · CPU;
a list is a minute, a rebuilt table about ten; about $4 by the meter with R3 beside it ($80.49 to $84.73).
Result (`r1b-averaged-source/summary-r1b.json`; three seeds against `r1/cg-thin`'s three, fans paired): recall@100
**+0.02 [-0.10, +0.14]**, recall@300 -0.09 [-0.23, +0.05]; albums with 5 to 49 buyers at 300 -0.03; singles at 300
-0.26 [-0.48, -0.05]. Its candidates hold 21.11 against 21.08.
Reading: **a tie: not adopted. The averaged weights are a better list on their own (+0.15) and no better a source.**
Expected +0.05 to +0.2 and wrong: the candidate set barely changes (21.11 against 21.08), so what the average
finds that the last step does not, the walk and EASE were already holding, and the ranker's order does the rest.
The last step stays the source; W20's advice to average is for the model served alone (Like this, D17), not for
this pipeline.
Next: R4 on `cgthin` tables with the niche label.
Findings: W20's last line.

## 2026-12-01 · r2-training-size · does the ranker want more training fans, or more cutoffs
Bar: run beside R1 while its candidate models train (the person, 2026-12-01: "while the CG models run can we do
things for the ranker next steps in parallel?"). Today's ranker trains on 3,000 fans at each of five cutoffs:
11.5 M rows but only about 15,700 purchases to learn from. On today's candidates and features, nothing else
changed (`r2-training-size/spec.json`; one seed, since R0's seeds differ by 0.04; against `r0/today`, fans paired):
`f6000` and `f12000` (more fans a cutoff, the night's own sample order, so each holds the smaller one), `c8` (eight
cutoffs instead of five, reaching back to February, January and December). Rule: **a size becomes the ranker's
default if its recall@100 minus today's has an interval above zero and the niche row holds (D20); of two that
pass, the smaller unless the larger adds 0.3 more.** More cutoffs also cost a candidate model each, once the
model is a source. Whatever wins is fitted once more on R1's candidates before it is believed: the candidates
change what there is to learn. Expected: `f6000` +0.1 to +0.3 at 100, `f12000` +0.2 to +0.6, most of it where
labels are rarest (new-band targets); `c8` -0.1 to +0.2 (older months, a different catalogue). Not in it: both
together; sampling the negatives. CPU: seven tables of 12,000 fans (about 32 minutes each, in parallel), three
older tables, three fits; about $3 projected.
Ran: 137b8be · `uvx modal run --detach A::ranker --spec r2-training-size/spec.json`, then `A::ranker_board` · CPU: seven
tables of 12,000 fans in 23 to 24 minutes each, three older tables of 7 to 9; the three arms' jobs (three fits
each) 11, 21 and 8 minutes.
Result (`r2-training-size/summary-r2.json`; one seed against `r0/today`'s three, fans paired):
| Arm | Training rows a fit | Recall@100 | Against today | Recall@300 | 5 to 49 buyers @300 |
| --- | --- | --- | --- | --- | --- |
| Today (3,000 fans, five cutoffs) | 11.5 M | 10.32 | | 13.93 | 12.80 |
| `f6000` | 23.0 M | 10.39 | +0.08 [-0.02, +0.18] | -0.00 [-0.07, +0.07] | -0.04 |
| `f12000` | 46.0 M | 10.45 | +0.14 [+0.04, +0.24] | +0.05 [-0.02, +0.12] | +0.02 |
| `c8` (eight cutoffs) | 18.3 M | 10.43 | +0.12 [+0.02, +0.22] | +0.05 [-0.01, +0.12] | +0.04 |

At 100, by kind: `f12000` own-band +0.35 [+0.08, +0.58], new-band +0.13 [+0.04, +0.23]; `c8` own-band +0.38
[+0.15, +0.60], new-band +0.04 [-0.06, +0.14].
Reading: **the ranker is not short of training data. Four times the fans buys +0.14 at 100 and nothing at 300;
three more months buy +0.12.** Both clear the rule's letter (an interval above zero, the niche row level) and
neither is worth much: about 1% of the list's recall. Expected +0.2 to +0.6 for 12,000 fans: wrong, low. The 15,700
purchases the night's ranker learns from are enough for 21 features; the gain that exists is mostly a better
order of own-band albums. By the rule the smaller of the two that pass is `c8`, but it is the dearer one once
the candidate model is a source (a model a cutoff, about 70 minutes of a T4 each), where `f12000` costs CPU only.
Next: nothing adopted now. After R1, one fit of `f12000` on R1's candidates, as the bar says: new candidates and
two new features may want more data than today's 21 do.
Findings: N18 (new).

## 2026-12-01 · r1-cg-into-ranker · does the candidate model make the ranker's list better
Bar: the round's own question (the plan's E9), the ranker's second step. Today's ranker (R0, three seeds): recall@100
10.32, recall@300 13.93 of the 15.30 its candidates hold, new-band 7.82, albums with 5 to 49 buyers 12.80. Built:
(1) the final (`e6d/l2`'s configuration) trained as of each of the ten cutoffs the ranker trains or is scored at,
seed 0, listing from its last step (`r1-cg-into-ranker/spec-cg.json`); each benchmark-cutoff run also reports what
choosing a checkpoint buys (`pick`) and the list of the second half's averaged weights (`avg_tail: 0.5`), the two
readings promised at the close; (2) from each model, for the ranker's fans at that cutoff (its 3,001 training fans,
or the benchmark's validation fans): the model's top 300 albums with an id, its top 300 thin albums (D16), and its
score for every candidate; (3) the ranker's tables rebuilt with those as candidates, through the night's own
`cases` with an optional argument for extra candidates (the person, 2026-12-01: "Optional argument in recs.py"; off
by default, the night unchanged). Arms, three seeds each, against R0's `today` with fans paired: `feat` (today's
candidates, the model's score and rank as two features), `cg` (the model's 300 added as a source, with the two
features and a listed-by flag), `cg-thin` (`cg` and the thin 300 as a second source).
Rule (D20, the person: "Yes, same guard"): **an arm becomes the ranker's reference if its recall@100 minus
today's has an interval above zero and its recall@300 on albums with 5 to 49 buyers is no more than 0.5 below
today's 12.80.** Recall@100 is the night's gate and what the first screen shows; recall@300 and the strata are
read beside it. First check, before any arm is read: the candidate model's recall@300 on the ranker's training
fans against the validation fans at the benchmark's cutoffs; the ranker learns from the first and is judged on
the second, and if the model is much better on fans it trained on, the ranker will trust its score too much.
Expected: the candidates rise from 15.30 to about 21 (the model's 300 add 5.6 to the set; the thin 300 another
0.3). `cg`: recall@300 16 to 17.5, recall@100 +0.7 to +1.7, new-band recall@300 from 7.8 to 10.5 to 12, own-band
level. `feat`: +0.1 to +0.4 at 100. `cg-thin` over `cg`: under +0.2, and it is the arm most likely to fail the
guard's spirit the other way round, by spending places on albums of one to four buyers. The last-step final: about
11.6 at 300 alone. Not in it: more data (R2), labels (R3), new features beyond the model's two (R4), settings (R5).
Ten GPU runs of about 74 minutes, about $12; CPU for the benchmark files of seven cutoffs, the lists and the
tables, about $4; December stands at $59.05 metered, $27.70 billed.
Ran: 88fbe9f and 39a55e0 (the ten candidate models, 66 to 72 minutes each on a T4, none failed: `A::prep` for the
seven training cutoffs' files, then `A::experiment` on `spec-cg-bench.json`, `spec-cg-train-a.json`,
`spec-cg-train-b.json`) · 0dd06d4 (`uvx modal run --detach A::ranker --spec r1-cg-into-ranker/spec.json`, then
`A::ranker_board`) · CPU for lists, tables and nine jobs of three fits (5 to 9 minutes each). A first attempt at
39a55e0 failed and is the reason for 0dd06d4: a table rebuilt in another container does not get exactly the first
build's walk and EASE candidates at the edge (6,470 rows of one table had no score from the model, and the join
refused them); now each rebuilt table's own rows are scored. One deviation from the bar: `cg`'s tables are
`cg-thin`'s with the rows only the thin list named removed, not a build of their own. About $21 by Modal's meter
with R2 beside it ($59.05 to $80.49).
Result (`r1-cg-into-ranker/summary-r1.json`; three seeds an arm against `r0/today`'s three, fans paired):
| Arm | Candidates hold | Recall@100 | Against today | Recall@300 | Against today | New band @300 | 5 to 49 buyers @300 | 1 to 4 buyers @300 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Today's ranker | 15.30 | 10.32 | | 13.93 | | 7.82 | 12.80 | 7.5 |
| `feat` | 15.30 | 10.45 | +0.14 [+0.01, +0.27] | 14.02 | +0.09 [+0.01, +0.17] | 7.96 | 12.84 | 7.6 |
| `cg` | 20.88 | 11.92 | **+1.61 [+1.36, +1.84]** | 17.37 | **+3.44 [+3.11, +3.73]** | 11.87 | 16.03 | 6.9 |
| `cg-thin` | 21.08 | 11.93 | **+1.62 [+1.37, +1.87]** | 17.47 | **+3.53 [+3.20, +3.83]** | 11.96 | 15.98 | 7.4 |

`cg` by kind at 300: new-band +4.04 [+3.71, +4.42], own-band +2.40 [+1.94, +2.90], albums with 50+ buyers +5.66,
singles +2.48, albums with 1 to 4 buyers -0.68 [-0.97, -0.42] (`cg-thin`: -0.13 [-0.48, +0.21]). Seed sd 0.07 or
less. Gain in `cg`'s fit: the model's rank 20.9%, the album's age 11.0%, the model's score 9.5%, BLEND 6.8%.
The first check holds: the model's own top 300 finds 11.49 on the ranker's training fans and 11.46 on validation
fans, mean of the seven training cutoffs (apart by -1.0 to +1.1 a cutoff, either way): it is no better on fans it
trained on. The two readings from the close, ten runs: a checkpoint chosen on one half of the validation fans
scores **0.16 below the last step** on the other half (below in 8 of 10) while looking 0.31 better on the half
that chose it; the second half's averaged weights score **0.15 above the last step, in 10 of 10** (+0.04 to
+0.32). The final at its last step, the three benchmark cutoffs: 11.10, 11.86, 11.67 (11.54); over all ten
cutoffs together (`summary-r1cg.json`): recall@300 11.48, adds@300 +2.96, albums with 5 to 49 buyers 8.78, 50+ 20.36.
Reading: **the candidate model as a source lifts the ranker's first 100 by 1.6 points (16%) and its 300 by 3.4
(25%), passes the guard with room (the niche row rises 3.2), and becomes the ranker's reference.** Everything
expected, at the top of its range; own-band targets gain too (+2.4, expected level): the model lists albums of
the fan's bands that the walk and EASE do not. As features alone it is worth a tenth of that: the gain is the
candidates. It is now the ranker's first feature. The thin list adds nothing to the totals (+0.01 at 100, +0.09
at 300) and one thing to a row: with the model's 300 in, albums with one to four buyers lose 0.7 at 300 (crowded
out), and the thin 300 give that back. So `cg-thin` is the reference, as D16 intended: same list, thin albums
kept. On checkpoints: there is nothing to choose; the last step is the honest one and averaging the second half
is a free 0.15 for the model alone, not yet tried as the ranker's source.
Next: the reference is `r1/cg-thin`. In the queue: the averaged weights as the source (the weights exist: lists,
tables and fits only); R2's 12,000 fans on these candidates; then labels (R3).
Findings: W19, W20 (new); W18's last line.

## 2026-12-01 · e6f-last-step · the final and the reference scored at the last step
Bar: the close found every list drawn from a run's best checkpoint, chosen on the scored fans; the person: "Yes,
rescore". The harness gets `list_from` ("best", what every entry so far used and still the default so they
reproduce; "last", the final step's weights, the only ones the night can serve). Then the finished weights of the
final (`e6d/l2`, 40 epochs) and the reference (`e2a3/corr25`, 20 epochs), three seeds at three cutoffs each, are
scored from `last.ckpt` with no training (`e6f-last-step/spec.json`: `final-last`, `ref-last`; `final-last` minus
`ref-last`, fans paired). Rule, for what to tell the person about D19 (40 epochs is theirs): **40 epochs is
earning its doubled minutes if, at the last step, recall@300 is not below the reference's (the interval's upper end
above zero) and albums with 5 to 49 buyers are at least 0.5 higher; otherwise I say plainly that it is not.**
Expected, from the cards: `final-last` about 11.6, `ref-last` about 11.5, the difference +0.1 with an interval
that holds zero; the niche row +0.8 to +1.1, since a point is several times the checkpoint effect. From here on
specs set `"list_from": "last"`. 18 runs of seconds on a T4, cents.
Ran: not run. The bar assumed each run's `last.ckpt` is its last step. It is not: Lightning's `save_last` copies the
newest checkpoint it saved, which with a monitor is the best one. On the Volume `last.ckpt` is written two seconds
after the best checkpoint in every run looked at (`e6d/l2` 2026-10-15 seed 0: both at 19:38, the run ended 20:11;
best at epoch 21 of 40; another at 29 of 40; the reference's at 13 of 20). **No run of the round kept its last
step.** The spec is removed.
Result: none. What exists at the last step is each run's own validation on its card: the final 11.63, the reference
11.50 (nine runs each, unpaired), no niche row.
Reading: the harness is fixed at this commit: a run writes its real last step (`last.ckpt`, by hand, after training),
`list_from: "last"` draws the list from it, a card says `last_saved`, and scoring another run's last step refuses
a run that never kept one. Seen red first: the tiny test's `last.ckpt` held step 2 of 8.
Next: the person, asked whether to retrain now: "Fold into the ranker's step 2". The ten candidate models R1 trains
use `list_from: "last"`; its three at the benchmark's cutoffs are the final at the last step, with the niche row.
40 epochs against 20 at the last step is then not measured; the cards' +0.13 is what there is.
Findings: none (W17's caveat stands as written).

## 2026-12-01 · close · the candidate model's first iteration closed, and what its closing review found
The person: "40 epochs for now. commit that work then, write and finalize the reviews. we're done with the first
iteration of this model." Written: `04-candidate-model.md` (the final, what each choice rests on, what did not work,
what the three reviews asked and got, what is not known, the cost); `02-design-review.md` and
`03-topology-review.md` closed with a pointer to it.
Found while writing it (exploratory: a reading of finished runs' cards, no bar): **a run's list is drawn from its
best checkpoint, chosen by validation recall on the fans the list is scored on** (`run.py`: `ModelCheckpoint` on
`val/recall300`, then `best_model_path`). From the cards, nine runs each: the final 11.82 at its best checkpoint,
11.63 at its last step; the reference 11.60 and 11.50. Arms of one length carry the same optimism; 40 epochs
against 20 does not (160 checks to choose from against 80): W17's +0.22 is about +0.13 at the last step. The
niche row (+1.05) is not on the cards and has not been rescored.
Next: before the ranker's R1 trains candidate models, the harness draws the list from the last step (the only one
the night can serve). (Written as "rescored there once: seconds a run"; that was wrong, see `e6f-last-step` above.)
Findings: W17's caveat.

## 2026-12-01 · r0-ranker-today · the ranker's benchmark, and today's ranker as a row
Bar: the first step of the ranker's order (QUEUE, "The ranker"; the person, 2026-12-01: "Yes, start R0"). Not a
hypothesis: the ruler and the row everything after is read against, which the leaderboard has lacked since the plan
asked for it. Built: the night's own code (`ml/local/recs.py` `cases` and `labels`, called, not copied) run at the
benchmark's three cutoffs for the benchmark's validation fans, and at training cutoffs for 3,000 training-bucket
fans each plus the person, on the round's purchases (singles as albums of one track, D9); the tables (one row a fan
and candidate: 21 features, the label) are kept on the Volume, so a later experiment is a fit. Training cutoffs: a
grid 30 days apart, anchored 45 days before the newest benchmark cutoff (2026-08-31, 08-01, 07-02, 06-02, 05-03,
04-03, 03-04); a benchmark cutoff trains on the five newest whose 30 days of labels end at least 14 days before it.
The night uses exactly 45 days; on this grid 2026-08-15 gets 44. One grid, so that R1 needs ten candidate models
and not eighteen. The fit is the night's (LambdaRank, 400 trees, 63 leaves, rate 0.05, truncation 100), at three
seeds of its row and column sampling (`r0-ranker-today/spec.json`, arm `today`). Scored by the benchmark's own
`row`: the ranker's top 300 of its candidates a fan, recall@100 and @300, every stratum.
Done when: the row is on the leaderboard with its seed sd; and two checks hold. (1) The candidates the tables hold
find what the leaderboard's "today: walk 300 + EASE 300 + new releases" finds, 15.30, within 0.1 (the same lists
built by two pieces of code). (2) Ordered by the tables' own BLEND column, recall@100 is within 0.3 of the
leaderboard's `blend` row (that row orders the whole catalogue, this one the candidates). A failed check is a bug
in the tables, not a result.
Expected: recall@100 10 to 12 (the night's own gate read 11.38 on 2026-11-01, on other fans, one cutoff and no
singles), recall@300 13 to 14.5 under the candidates' 15.30, seed sd under 0.1. The niche row I do not know: it has
never been read for the ranker. Not in it: the night's row on the night's own data (no singles); more fans or
cutoffs (R2); any change to the ranker. CPU only, ten tables in parallel and three fits, about $2 projected.
Ran: a2f432d · `uvx modal run A::rank_check` (the harness's four tests, in its image), `A::rank_one --day 2026-03-04`
(the first table, read before the rest: 3,001 fans, 758 candidates a fan, 7.6 minutes), `uvx modal run --detach
A::ranker --spec r0-ranker-today/spec.json`, then `A::ranker_board` · CPU, ten tables of 7.5 to 9.4 minutes in
parallel, three jobs of three fits in 6 to 7 minutes, 18 minutes end to end; about $1.60 by Modal's meter
($57.48 to $59.05 across it).
Result (`r0-ranker-today/summary-r0.json`; 5,396 fans, 81,142 targets, three cutoffs; three seeds, sd in brackets):
| | Recall@100 | Recall@300 | New band @300 | Own band @300 | 5 to 49 buyers @300 | 50+ @300 |
| --- | --- | --- | --- | --- | --- | --- |
| **Today's ranker** | **10.32 (0.04)** | **13.93 (0.04)** | 7.82 | 31.67 | 12.80 | 22.67 |
| BLEND over the same candidates | 4.87 | 9.51 | | | | |
| The candidates as a set | | 15.30 (any) | | | | |
| For scale, the candidate model alone (`e6d/l2`) | 6.82 | 11.82 | 9.97 | 17.71 | 8.65 | 21.23 |

One seed's fan interval: recall@100 10.27 [9.81, 10.72]. Other rows at 300: albums with 1 to 4 buyers 7.5, singles
7.4, targets under 60 days old 18.9, older 12.3; by history, 16.1 (under 20 purchases), 13.9, 13.3 (100 and more).
Training rows a fit: 11.5 M. Gain: the album's age 15.2%, BLEND 14.2%, the decayed walk 9.9%, days since the fan
last bought from the band 7.1% (the night's own, 2026-11-01: 16.1, 15.4, 9.6, 5.6).
Checks. (1) **Holds, to the third decimal:** the tables' candidates find 15.303 [14.789, 15.848], the leaderboard's
"today" row. (2) **Misses its number:** BLEND over the tables' candidates is 4.87 at 100, the leaderboard's `blend`
4.35, 0.52 apart where I allowed 0.3. Read in the two codes, not proven by a run: the leaderboard's row orders
the whole catalogue and scales the walk by its largest value over every album, the fan's own included; the
night's BLEND, which the tables carry, orders the candidates and scales over them. The tables' 4.87 is the figure
the night's own gate reports for BLEND (4.86). I take the tables as right and my 0.3 as a guess made without
reading both; the difference is written here so it is not found again.
Reading: **today's ranker finds 10.3% of the next 30 days' purchases in its first 100 and 13.9% in 300, of the
15.3% its candidates hold, and its seeds do not move it (sd 0.04).** As expected in level. Three things the row
shows that were not known. It keeps 91% of what the candidates hold by 300 and 67% by 100: the order is where
its room is, and the candidates are the ceiling everywhere. It is an own-band model: 31.7 on targets from bands
the fan holds, 7.8 on new bands, where the candidate model alone, with no ranker, finds 10.0 in its 300; today's
candidates hold only 9.3 of new-band targets in all. And it is not short of little-bought albums: 12.8 on 5 to 49
buyers against the candidate model's 8.7. The model character is the night's: the same four features lead.
Next: R1, the candidate model and the thin list into it. A decision before its bar: whether the ranker gets a
niche guard as the candidate model has (D15), with 12.80 as its reference.
Findings: W18 (new).

## 2026-12-01 · e5e-final · the final's weights on the thin-only list (D16)
Bar: D16 asks for it: the final (`e6d/l2`, two layers at 40 epochs) scored with the pool the albums with no id
only, 300 places, seed 0 at three cutoffs (`e5e-thin-list/spec-final.json`, arm `thin-final`), beside `thin-ref`
(the 20-epoch reference's weights: 6.41% of thin targets at 300, 3.80 at 100, +0.34 on today's sources). No rule:
D16 stands either way; this is the number the ranker work starts from. Expected: 6.5 to 8%. 40 epochs gave albums
with 5 to 49 buyers a full point (W17), and a thin album is scored from its band, label and genre vectors, which
those albums train. Seconds of a T4, cents.
Ran: 50dff86 · `uvx modal run --detach A::experiment --spec e5e-thin-list/spec-final.json`, then `A::experiment_board` ·
T4, three runs of seconds, cents.
Result (`e5e-thin-list/summary-e5e.json`): `thin-final` finds **6.38% [5.46, 7.36]** of thin targets at 300 and 4.14
at 100, 0.50 of all targets, +0.33 on today's sources; `thin-ref` (20 epochs): 6.41, 3.80, 0.53, +0.34.
Reading: **the same list.** Expected 6.5 to 8% and got 6.4: wrong. 40 epochs taught the albums with 5 to 49 buyers
through their own ids (W17); a thin album has none, and its band, label and genre vectors are no better at 300
places than they were (a little better in the first 100: 4.1 against 3.8). The ranker work starts from 6.4% and
+0.33.
Next: the thin list goes into R1 as a source, as D16 says.
Findings: N16's thin-list line.

## 2026-12-01 · e4-history · how much of a fan's history the fan vector sees
Bar: the person, asking what the final still lacks: "Yes, run it". The plan's E4 was never run; it is an input
question and the harness has both switches. Today a fan's vector is built from up to 256 purchases: in training
the 256 nearest in time to the hidden cart, at serving the newest 256 before the cutoff; a training context holds
70 purchases on average (the cards' `train/context_len`), so the cap only touches long histories. Two arms, each
one change to the reference (`e2a3/corr25`: two layers, 20 epochs), seed 0 at three cutoffs
(`e4-history/spec.json`): `len100` (`max_len: 100`: the walk did better on each fan's newest 100, W5; the opposite
guess is N6's, that a model that sees dates wants old purchases back); `trunc50` (`truncate: 0.5`: half of the
training examples keep only a random number of the purchases nearest the hidden cart, so the model trains on short
histories too, as a newly read fan has at serving: review I8). Rule, the screen's: within ±0.3 on recall@300 is a
tie and the final keeps what it is training on (256, no truncation); an arm more than 0.3 ahead, with a niche row
no more than 0.5 below the reference's (D15), is rerun at three seeds and, if it holds, goes into the final. Read
beside it: own-band and new-band rows, and `len100`'s minutes (attention costs with length). Expected: both tie.
`len100` -0.2 to +0.1: each purchase carries its age, so the transformer can already discount old ones, and few
fans are past 100. `trunc50` -0.1 to +0.2, any gain on new-band targets. Not in it: the age on the tokens removed
(no switch for it), histories longer than 256, the same question at four layers. Six runs of about 39 minutes,
about $4 at the finals' rate.
Ran: 0ede14c · `uvx modal run --detach A::experiment --spec e4-history/spec.json`, then `A::experiment_board` · T4,
six runs: `len100` 27 minutes each, `trunc50` 39.
Result (`e4-history/summary-e4.json`; seed 0 at three cutoffs against the reference's three seeds, fans paired):
| Arm | Recall@300 | Against the reference | Adds@300 | 5 to 49 buyers | 50+ | Singles | Minutes a run |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Reference (256 purchases; seed 0 in brackets) | 11.60 (11.53) | | +2.83 | 7.60 (7.71) | 21.20 (20.95) | | 39 |
| `len100` (the newest 100) | 11.59 | -0.01 [-0.25, +0.23] | +0.10 [-0.09, +0.28] | 7.66 | 21.08 | -0.46 [-0.82, -0.08] | 27 |
| `trunc50` (half the examples cut short) | 11.62 | +0.02 [-0.25, +0.31] | +0.03 [-0.18, +0.26] | 7.34 | 21.51 | -0.21 [-0.65, +0.24] | 39 |

By history length (seed 0; reference's seed 0): 1 to 19 purchases 13.53 and 13.75 against 13.43; 100 and more 11.52
and 12.15 against 11.68.
Reading: **both tie, as expected, so the final keeps 256 purchases and no truncation.** The newest 100 lose nothing
on the total or the niche row and train in 70% of the time; the one row that moves is singles, half a point down
with an interval under zero, on one seed. Truncation does not help short histories (13.75 against 13.43 is inside
one seed's noise: the three seeds of the reference span 13.4 to 14.7); its niche row is 0.37 under the reference's
seed 0, inside the guard. The transformer was already discounting old purchases by their age: what a fan bought
long ago is neither needed nor harmful. N6's guess, that a model which sees dates wants old purchases back, has
no support here.
Next: none for the final. If training time matters, 100 purchases is a free 30%, with the singles row to watch.
Findings: N17 (new).

## 2026-12-01 · e6e-depth8 · eight layers, a screen
Bar: the person, looking at the finals' first twelve cards: "should we try 8?", then "Yes, now". Depth so far, at
20 epochs (E6, E6b): 0 / 1 / 2 / 4 layers give 10.33, 11.08, 11.23, 11.48, each step smaller than the first; in
the finals' cards so far four layers is ahead of two on all four runs they share (+0.17 on the run's own
validation, unpaired, not the board). Eight has not been run. One arm, `l8` (`depth: 8`, everything else the
finals' settings: 40 epochs, 16,384 random negatives, correction 0.25), seed 0 at three cutoffs
(`e6e-depth8/spec.json`), against `e6d/l4`. Rule: **eight layers goes to three seeds if `l8` minus `l4` on
recall@300, fans paired, has an interval above zero and its niche row is no more than 0.5 below `l4`'s (D15);
otherwise depth stops at four.** By the screen's own band (±0.3 is a tie) the gain I expect is a tie, so the
interval is the read, and a pass buys only a confirmation, not a change of the final. Expected: +0.1 to +0.25 on
recall@300, most of it on new-band targets as at every step of depth so far; own-band level or slightly down;
training fit lower than four layers', as four's is lower than two's. Not known before it runs: whether eight
layers at 256 purchases and a batch of 1,024 fit a T4's memory (read in the first minutes), and whether the
layers' rate that suits two layers suits eight. Three runs of about 175 minutes each (projected from 72 and 106
minutes at two and four layers), about $9 at the finals' rate; December stands at $48.62 metered, $17.27 billed,
of the $100 limit, with six finals runs still to finish (about $6).
Ran: 7a30304 · `uvx modal run --detach A::experiment --spec e6e-depth8/spec.json` · T4, three runs.
Result: **none: stopped at the person's word after about 50 minutes of 175** ("cancel the remaining jobs from 2, 4,
8"; before it: "8 layers takes too much time compared to it's gains"). What was seen: eight layers fit a T4 at a
batch of 1,024 and 256 purchases; validation at a quarter of the schedule 10.57 at the 2026-08-15 cutoff, about 42
steps a minute against 70 at four layers and 107 at two.
Reading: not a result. With four layers tied with two (E6d), eight had nothing to confirm.
Next: none. Depth stops at two.
Findings: none.

## 2026-12-01 · e5e-thin-list · a list of thin albums alone, from weights already trained
Bar: thin albums (1 to 4 buyers) are 6.7% of recall's weight, 5.5% by bands the fan does not hold, found by no
list today (the ceiling). In one list with everything else they are found at 3.0 to 4.9% and cost the rest (E5b,
E5c). Here they get 300 places of their own: finished weights scored with the pool the albums with no id only
(`pool: "thin"`, new in the harness with this entry, scoring only), seed 0 at three cutoffs
(`e5e-thin-list/spec.json`): `thin-ref` (the reference's weights, `e2a3/corr25`), `thin-drop15` (trained with 15% of
ids hidden, `e5a/drop15`), `thin-all` (trained with thin albums in the pool, `e5c/all`). Read: recall@300 and @100
on the thin row, and adds@300 against today's sources, which is what such a list would bring the ranker as a
separate source (the walk and own-band lists already hold some thin albums). Rule: 10% or more of thin targets at
300 (+0.67 of recall's weight) makes a thin list a source worth carrying into the ranker work, and gives the scene
fallback somewhere to pay; under 6% (+0.4) band, label and genre are no identity even uncontested, and identity for
thin albums waits for content. Between the two it is the person's call. Expected: 6 to 9%; in E5b's mixed list thin
albums already held a large share of the 300 places and 4.9% were found, so places of their own add less than
they seem to. `thin-all` highest, since it was trained to rank them. Seconds of a T4 per run, cents.
Ran: 7978494 · `uvx modal run --detach A::experiment --spec e5e-thin-list/spec.json`, then `A::experiment_board` · T4,
nine runs of seconds each beside the finals, cents.
Result (`e5e-thin-list/summary-e5e.json`; seed 0 at three cutoffs; 300 places, thin albums only):
| Weights | Thin targets found @300 | @100 | Of all targets | Added to today's sources |
| --- | --- | --- | --- | --- |
| `thin-ref` (the reference) | 6.41 [5.49, 7.37] | 3.80 | 0.53 | +0.34 |
| `thin-drop15` (15% of ids hidden) | 6.29 [5.42, 7.24] | 3.96 | 0.51 | +0.32 |
| `thin-all` (trained with thin albums) | 9.46 [8.37, 10.56] | 5.53 | 0.64 | +0.41 |

"Added to today's sources" is the any-list recall with the 300 thin albums beside today's lists (15.30), read from
the board's difference to the controls: 300 more of the walk add 2.55, 300 more of EASE 1.02, the candidate model
itself about 5.4. About a third of what a thin list finds, today's lists already hold.
Reading: **between the bar's two lines, so the person's call: a list of thin albums alone finds 6.4% of them with
the weights we have and 9.5% with weights trained to rank them, worth +0.3 to +0.4 on top of today's sources.**
As expected in size (6 to 9%) and order (`thin-all` highest). Hiding ids changes nothing here (6.3 against 6.4).
The better list needs a second model: `thin-all`'s weights cost the main list 0.83 (E5c), so it would be trained
and kept only for this. For scale, a thin list of 300 brings about a third of what 300 more of EASE bring, and
every thin album in it is one buyer to four: the kind of album the person's stance wants reachable. No ranker has
been asked what it does with such a source. Not on the plot (`progress.html`): its axis is the main list's recall.
Next: the person, 2026-12-01: "Yes, reference weights" (D16): the thin list is a source in the ranker work, from
the main model's weights; the scene fallback would be judged on this list (6.4% to beat), not in the main one.
Findings: N16 extended.

## 2026-12-01 · e6d-final · the final's candidates: four layers against two, 40 epochs, three seeds
Bar: `e2a3/corr25` (two layers, 16,384 random negatives, correction 0.25, 20 epochs; three seeds: recall@300 11.60,
sd 0.10; adds@300 +2.84; the niche row 7.60; 50+ buyers 21.20). The person, 2026-12-01: "Yes, both" (the finals now,
the thin-only list beside them); thin albums stay out of training (N16), which settles the main model's inputs.
Two arms at the reference's configuration and 40 epochs, three seeds at three cutoffs each: `l2` (two layers,
`e6d-final/spec-l2.json`) and `l4` (four, `spec-l4.json`; one experiment, two apps, so eight run at once). What
went before: four layers at 20 epochs and 4,096 negatives, one seed, +0.25 [-0.04, +0.52] over two (E6b), with
+0.47 on new-band targets and signs of being under-trained; 40 epochs against 20 on the mean model, +0.06 recall
and +0.15 adds (E1c). Rule: **four layers is the final if `l4` minus `l2` on recall@300, fans paired over three
seeds, has an interval above zero and its niche row is no more than 0.5 below `l2`'s (D15); otherwise two layers,**
which cost half the minutes. `l2` against the reference says what 40 epochs is worth on the transformer; the
round's final is whichever of 20 and 40 the person takes for the night, reported with its cost. Expected: 40
epochs +0.0 to +0.2 (the reference's validation is flat from two thirds of its schedule); four layers +0.2 to
+0.4 over two, most of it on new-band targets, the niche row level. Not in it: the layers' rate on four layers
(E6c tied at two; a third arm would be nine more runs). 18 runs, about 80 minutes (`l2`) and 110 (`l4`) each by
earlier runs' minutes, about $26; December stands at $27.35 metered of the $100 limit.
Ran: ff3a1b2 · `uvx modal run --detach A::experiment` on `spec-l2.json` and `spec-l4.json`, then `A::experiment_board`
on each · T4. `l2`: nine runs of 74 minutes (one preempted and rerun). `l4`: eight runs of 108 minutes; **the ninth
(2026-10-15, seed 2) was stopped at the person's word** ("I'm going to call it on 4 layers. cancel the remaining
jobs from 2, 4, 8"), so `l4` has two whole seeds. About $27 for the 17 runs; December at $57.10 metered, $25.75
billed, with the history screen still running.
Result (`e6d-final/summary-e6d-l4-vs-l2.json`, `summary-e6d-vs20.json`; three cutoffs, fans paired, each run's
best checkpoint):
| | Recall@300 | Adds@300 | New band | Own band | 5 to 49 buyers | 50+ buyers | Minutes a run |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Reference (two layers, 20 epochs, three seeds) | 11.60 | +2.83 | 9.59 | 17.64 | 7.60 | 21.20 | 39 |
| `l2` (two layers, 40 epochs, three seeds) | 11.82 (sd 0.12) | +3.10 | 9.97 | 17.71 | 8.65 | 21.23 | 74 |
| `l4` (four layers, 40 epochs, seeds 0 and 1) | 11.88 | +3.12 | 10.18 | 17.44 | 8.64 | 21.49 | 108 |

`l2` minus the reference: recall@300 +0.22 [+0.04, +0.41], adds@300 +0.27 [+0.12, +0.42], new band +0.37
[+0.16, +0.58], own band +0.06 [-0.27, +0.36]; the niche row 8.99, 8.32, 8.65 by seed against 7.71, 7.42, 7.66.
`l4` minus `l2` (two seeds against three): recall@300 **+0.06 [-0.17, +0.29]**, recall@100 +0.15 [-0.03, +0.33],
new band +0.22 [-0.03, +0.45] (at 100: +0.27 [+0.07, +0.45]), own band -0.26 [-0.67, +0.13], singles -0.31
[-0.68, +0.05], adds@300 on singles -0.38 [-0.71, -0.07]; the niche row -0.02 on the same two seeds.
Reading: **two layers at 40 epochs is the final (the person, on the scored numbers: "Two layers").** Four layers
does not clear the bar: its interval over two holds zero, at 45% more minutes. Expected +0.2 to +0.4 and got +0.06:
wrong. What four layers does is move recall from own-band targets and singles to new bands, not add any; E6b's
+0.25 at 20 epochs was one seed with an interval that held zero too. 40 epochs is worth +0.22 (expected +0.0 to
+0.2) and, not expected at all, **+1.05 on albums with 5 to 49 buyers** at every seed, with the popular row flat:
the second half of training is spent on the albums that get few updates an epoch. Training fit says the same
from the other side: the hidden album is ranked first 33 to 37% of the time against 23 to 26% at 20 epochs.
A mistake of mine on the way: asked whether two and four could be called early, I read the runs' cards (+0.13 for
four layers, 7 of 8 runs) as the bar's comparison. The cards hold the last step; the board scores each run's best
checkpoint, where two layers gains 0.19 and four 0.15. The person called four layers on my figure, the board said
a tie, and they took two.
Next: the final's weights on the thin-only list (D16). Which of 20 and 40 epochs the night trains is the person's:
40 doubles the minutes (74 against 39) for +0.22 and the niche row.
Findings: W17 (new); W14's depth line.

## 2026-12-01 · e5d-apart · the weights trained with thin albums, listed from albums with an id only
Bar: `e2b/u16384` (recall@300 11.58 at three seeds, the niche row 7.31, 50+ buyers 21.28). `e5c`'s two arms lost
0.83 and 0.66 with thin albums in the list. No training: their best weights are scored again with the list drawn
from albums with an id (`weights_of`, `pool: "id"`; `e5d-apart/spec.json`), seed 0 at three cutoffs. It separates
two causes: thin albums taking places in the 300, or a model that ranks albums with an id worse for having trained
with them. Rule: an arm within 0.3 of the reference with the niche row no more than 0.5 below means the loss was
places only; thin albums then get a list of their own beside the main one (a separate source for the ranker), at
no cost to the 300, and what such a list finds is the next measurement. An arm still more than 0.3 down means
training with thin albums hurts the model itself, and they stay out of training as well. Expected, with little to
go on: most of it comes back (11.2 to 11.6), the niche row with it, because thin albums of a band sit beside that
band's little-bought albums and take their places first. Seconds of a T4 per run, cents.
Ran: a1afda0 · `uvx modal run --detach A::experiment --spec e5d-apart/spec.json`, then `A::experiment_board` · T4,
six runs of about ten seconds each, cents.
Result (`e5d-apart/summary-e5d.json`; seed 0 at three cutoffs; each pair is one set of weights listed two ways):
| Weights | Listed from | recall@300 | Against the reference | Thin, 1 to 4 buyers | 5 to 49 buyers | 50+ buyers | Own band | adds@300 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `e2b/u16384` (three seeds) | ids | 11.58 | | 0 | 7.31 | 21.28 | 17.59 | +2.77 |
| `e5c/all` | every album | 10.76 | -0.83 [-1.11, -0.54] | 3.09 | 6.01 | 19.69 | 16.86 | +2.27 |
| `all-ids` | ids | 10.73 | -0.85 [-1.12, -0.57] | 0 | 6.42 | 20.11 | 16.51 | +2.25 |
| `e5c/all-drop15` | every album | 10.92 | -0.66 [-0.95, -0.38] | 2.98 | 5.70 | 20.26 | 17.55 | +2.37 |
| `all-drop15-ids` | ids | 10.89 | -0.69 [-0.97, -0.42] | 0 | 6.03 | 20.63 | 17.15 | +2.37 |

Reading: **nothing comes back: the loss is the model, not the places.** Taking thin albums out of the list moves the
total by 0.03 in both arms. In the list they take places worth 0.3 to 0.4 on each of the two rows with an id and
give the same back by being found (mostly by bands the fan holds: own-band recall is higher with them listed), a
wash. What is left, 0.7 to 0.85, is a model that ranks albums with an id worse for having trained with thin albums
in the pool. By the rule **thin albums stay out of training.** My expectation (11.2 to 11.6) was wrong. Why the
model is worse is not measured. A guess: the 16,384 random negatives are drawn evenly from the pool, thin albums
are most of it, so an album with an id meets far fewer negatives (1,024 a step scored 10.88 in E2b); against that,
fewer negatives raised the niche row in E2b and here it fell. The share of the pool that is thin is not on the card.
Next: identity as ordered has two findings against it (E5c, E5d). What is still open is a list of thin albums apart
from the main one, from weights trained without them (E5b's setting: the reference's weights found 4.9% of thin
albums while competing with every other album for the 300), and a better input for them (the scene path). The
person's call, asked 2026-12-01.
Findings: N16.

## 2026-12-01 · e5c-train-all · thin albums trained in the pool, as positives and negatives
Bar: `e2b/u16384` (three seeds, pool of ids: recall@300 11.58, sd 0.06; thin albums 0; the niche row 7.31; 50+
buyers 21.28; adds@300 +2.77). `e5b` showed thin albums are found by band, label and genre alone (about 4%) and
flood the list when they are let in untrained (-1.1 to -4.1). Here they are in the pool from the first step
(`pool: "all"`): any album sold before the cutoff can be the hidden album, a random negative, and listed. Two arms,
one seed at three cutoffs each (`e5c-train-all/spec.json`): `all`, and `all-drop15` (ids hidden 15% of the time as
well, which cut the flooding to a third in `e5b`). Rule: an arm inside ±0.3 of the reference's recall@300 with a
thin row above zero and the niche row no more than 0.5 below (D15) is the base for the scene fallback and is rerun
at three seeds; an arm more than 0.3 down loses, and identity then needs a different input (the scene path, or
content), not a different pool. Expected: the thin row at 4 to 8, since the stand-in is now trained to rank; the
rows with an id close to the reference, a little down on 50+ and up on the niche row, because most random
negatives now fall on thin albums and fewer on albums with an id (the regime of fewer random negatives, which
leaned niche in E2b); the total between -0.3 and +0.4. Every thin album of a band still shares one vector, so
they still enter a list together: watch own-band targets. Each validation now scores every album, so runs are
slower: six runs, about $5.
Ran: 357b15e · `uvx modal run --detach A::experiment --spec e5c-train-all/spec.json`, then `A::experiment_board` · T4,
six runs of 39 to 42 minutes; December's metered spend went from $20.11 to $27.55 with the correction's two extra
seeds still running beside it.
Result (`e5c-train-all/summary-e5c.json`; seed 0 at three cutoffs against the reference's three seeds):
| Arm | recall@300 | Against the reference | Thin, 1 to 4 buyers | 5 to 49 buyers | 50+ buyers | Own band | adds@300 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `e2b/u16384` (pool of ids) | 11.58 | | 0 | 7.31 | 21.28 | 17.59 | +2.77 |
| `all` | 10.76 | -0.83 [-1.11, -0.54] | 3.09 [2.40, 3.80] | 6.01 | 19.69 | 16.86 | +2.27 |
| `all-drop15` | 10.92 | -0.66 [-0.95, -0.38] | 2.98 [2.33, 3.69] | 5.70 | 20.26 | 17.55 | +2.37 |

Reading: **both arms lose by the bar's rule (more than 0.3 down, the intervals clear of it), and both fail the niche
guard (-1.30 and -1.61).** Training with thin albums in the pool removes most of the flooding `e5b` saw (-0.8
where the untrained weights lost 4.1) and finds no more thin albums: 3.0%, under the 3.8 to 4.9% the untrained
weights found. 3% of the thin row is +0.2 overall; the rows with an id lose about 1.0, the niche row most. So band,
label and genre are worth about 3 to 5% of thin albums however they are trained, and by the rule identity needs a
different input, not a different pool. My expectation was wrong on all three counts: the thin row (3, not 4 to 8),
the niche row (down 1.3, not up) and the total (-0.8, not -0.3 to +0.4). The curve (`all`, cutoff 2026-10-15): the
training loss ends where the reference's does (6.55 against 6.60, not comparable, the negatives differ) and
validation runs 0.5 to 1.0 under the reference from step 1,000 on and is still rising at the end (best at step
3,489 of 3,880; the reference's best is at 2,617), so 40 epochs would close some of it, not 0.8. Not known from
this: whether the 1.0 is thin albums taking places in the 300 or a model that ranks albums with an id worse.
Next: `e5d-apart` (above), which answers that for cents.
Findings: H4's note extended (below the bar in `FINDINGS.md`).

## 2026-12-01 · listen-log · how much listening the server holds (D8)
Bar: none; a count, asked for in the plan's phase 1 and 3 ("count the plays"). Expected: small, one listener.
Ran: at the person's word ("run the query you need me to run yourself"), read-only, once, over `railway ssh` on the
server: `listen` in `/data/state.db` grouped by week, origin, device and outcome; counts only, no ids.
Result: **1,500 plays, one listener, 50.4 hours, from the week of 2026-10-01 to the week of 2026-11-26.** 106 ended
and 1,394 were skipped (7% played to the end); a play lasts 121 seconds on average. By week: 61, 425, 37, 144, 25,
311, 122, 306, 69; on the phone from the week of 2026-11-19 (364 plays), the web before. By origin: none recorded
903 (28.1 h), `feed` 320 (12.6 h), `like@014` 99, `local@1` (the nightly list) 49 (1.4 h), `like@020.1` 44, `album`
39, `fans@015` 27, `car` 9, `albums@012.1` 6, `playlist` 2, `albums@014` 1, `labels@014` 1.
Reading: as expected, and smaller where it matters: the served lists together have about 230 plays, the nightly
list 49. Nothing can be calibrated on this (what a listen predicts about a purchase needs listeners in the
hundreds), and "seconds listened for every served list" would be a number about one person. Plays stay out of the
candidate model, as planned (I8). What it is good for today: the person's own exposed negatives in their own list.
60% of plays carry no origin, so even that is partial; worth a look at which player paths do not send one.
Next: nothing in this round rests on listening; radio (phase 4) is what would produce it (D3).
Findings: none; a count.

## 2026-12-01 · e5b-thin-pool · the same weights, with thin albums allowed into the list
Bar: `e2b/u16384` as it is scored today (lists drawn from albums with an id: recall@300 11.58 at three seeds, the
niche row 7.31, 50+ buyers 21.28, thin albums 0 by construction). No training: a finished run's best weights are
scored again with every album sold before the cutoff in the pool (`pool: "all"`, `weights_of`; new in the harness
with this entry, with the thin stratum `buyers_1_4`), so a thin album is ranked by its band, label and genre alone.
Three arms, seed 0 at three cutoffs: `ref-all` (the reference's weights, whose band, label and genre were never
asked to stand alone; `e5b-thin-pool/spec.json`, now) and `drop15-all`, `drop40-all` (the id-hiding runs' weights,
when they finish; `spec-drops.json`). Read: recall@300 on thin albums (1 to 4 buyers; 6.7% of recall's weight, so 10%
found there is +0.67 overall), what the thin albums cost the rows with an id by taking places in the 300, and the
total. Decides how identity is trained: if a hidden-id arm finds thin albums and its total is within 0.3 of its own
score with the pool of ids, hiding alone gives a usable stand-in and identity builds on it (the scene fallback on
top); if thin albums flood the list (total down more than 0.3) or are not found (under 3% on the thin row), the
next arm trains with thin albums in the pool, as positives and negatives. Expected, with little to go on:
`ref-all` finds a few thin albums by bands the fan holds (thin row 2 to 6) and loses more than that on the rows
with an id, since every thin album of a band shares one vector and they enter the list together; hiding ids helps
the thin row and does not fix the crowding. Minutes of a T4 per run, cents.
Ran: df87961 (`ref-all`) and b4436cf (the two hidden-id arms) · `uvx modal run --detach A::experiment --spec
e5b-thin-pool/spec.json`, then `spec-drops.json`, then `A::experiment_board` · T4, nine runs of a few seconds each, cents.
Result (`e5b-thin-pool/summary-e5b.json`; seed 0 at three cutoffs; each `-all` row is the row above it scored again
with every album in the pool):
| Weights | Pool | recall@300 | Change from its own pool of ids | Thin, 1 to 4 buyers | 5 to 49 buyers | 50+ buyers | Own band | adds@300 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `e2b/u16384` (three seeds) | ids | 11.58 | | 0 | 7.31 | 21.28 | 17.59 | +2.77 |
| `ref-all` | every album | 7.49 | -4.09 | 4.89 [4.07, 5.75] | 3.80 | 13.36 | 12.48 | +0.50 |
| `e5a/drop15` | ids | 11.63 | | 0 | 6.50 | 21.76 | 17.53 | +2.84 |
| `drop15-all` | every album | 10.27 | -1.36 | 4.17 [3.42, 4.95] | 4.72 | 18.56 | 16.33 | +2.08 |
| `e5a/drop40` | ids | 11.53 | | 0 | 5.90 | 22.02 | 17.80 | +2.54 |
| `drop40-all` | every album | 10.44 | -1.09 | 3.76 [3.06, 4.45] | 4.38 | 19.39 | 16.89 | +1.87 |

Reading: **band, label and genre alone do find thin albums, about 4% of them whatever the training (3.8 to 4.9),
and letting them into the list costs far more than they bring.** 4% of the thin row is +0.27 overall; the rows with
an id lose 1.1 to 4.1. Hiding ids in training cuts that loss to about a third (the model has met albums without an id
and ranks them more soberly) and does not remove it, and it finds no more thin albums: the thin row goes down a
little with more hiding, not up. By the bar's rule (total down more than 0.3) **hiding alone does not give a usable
stand-in; the next arm trains with thin albums in the pool**, as positives and negatives, so their place in the
order is learned and not left over. My expectation held in direction (found on the thin row, lost on the rest) and
was far too small in size for the reference's weights. Not counted: how many of the 300 places thin albums take.
Next: `e5c-train-all` (bar above this entry).
Findings: H4 noted (the stand-in's 4%, and the cost of letting thin albums in untrained).

## 2026-12-01 · e6c-layers-lr · the transformer's learning rate, never tuned: three times higher and lower
Bar: `e2b/u16384` (three seeds: recall@300 11.58, sd 0.06; the niche row 7.31; adds@300 +2.77), whose layers learn
at 0.001, a tenth of the tables' 0.01, a rate set once (03-topology-review.md, T10) and never tested. Two arms, one
seed at three cutoffs each (`e6c-layers-lr/spec.json`): `dense3` (0.003) and `dense03` (0.0003). Run now, beside
id hiding and the correction, because the person asked for the next steps in parallel and this one depends on none
of them; it is a piece of the final's comparison (two layers against four, "with the layers' learning rate"), not
the comparison. Rule: inside ±0.3 of recall@300 is a tie and a tenth stays; an arm outside it is rerun at three
seeds and, if it holds, is the rate both depths get in the final; D15's guard on the niche row applies. Expected: a
tie both ways. `dense03` a little down (-0.1 to -0.4: the layers' gradient norms were healthy at 0.001 in E6b, and
20 epochs is short for a rate three times lower); `dense3` anywhere in -0.2 to +0.2, with the first epochs to watch
(warm-up is 300 steps for both groups). Six runs of about 39 minutes, about $3.50.
Ran: 19dcaaa · `uvx modal run --detach A::experiment --spec e6c-layers-lr/spec.json`, then `A::experiment_board` ·
T4, six runs of 37 minutes, all finished.
Result (`e6c-layers-lr/summary-e6c.json`; one seed at three cutoffs against the reference's three):
| Arm | Layers' rate | recall@300 | Against `e2b/u16384` | Niche row | 50+ buyers | adds@300 |
| --- | --- | --- | --- | --- | --- | --- |
| `dense03` | 0.0003 | 11.40 | -0.19 [-0.44, +0.06] | 6.82 | 21.18 | +2.68 |
| `e2b/u16384` | 0.001 | 11.58 | | 7.31 | 21.28 | +2.77 |
| `dense3` | 0.003 | 11.65 | +0.07 [-0.19, +0.35] | 7.47 | 21.33 | +2.84 |

Reading: **a tie both ways; a tenth of the tables' rate stays.** As expected: three times lower is a little down
(and at the edge of the niche guard, -0.49), three times higher is level. The order of the three follows the
rate, so if anything the layers want more, not less, but 0.07 is a quarter of the band. At the higher rate the
layers' weights grow (norms 27.8 and 25.4 against 21.6 and 20.7) and their gradients shrink; nothing unstable in
the first epochs. The final's two depths both get 0.001; four layers may want its own look, since deeper stacks
are the ones known to be touchy about it.
Findings: none; a tie.

## 2026-12-01 · e2a3-correction-16k · does a weaker popularity correction bring the niche row back at 16,384
Bar: `e2b/u16384` (three seeds: recall@300 11.58, sd 0.06; the niche row, 5 to 49 buyers, 7.31; 50+ buyers 21.28;
adds@300 +2.77). The person's stance (D15) makes the niche row a guard, and 16,384 negatives cost it 0.43 against
4,096. The correction is the knob that trades the two rows: at 4,096 on the mean model (E2a, E2a2) going from full
to half to none moved the niche row 5.67, 6.31, 7.11 and the 50+ row 19.39, 19.20, 18.48, the total 10.31, 10.33,
10.17. So the arms are **weaker** corrections, `corr25` (0.25) and `corr0` (none), one seed at three cutoffs each
(`e2a3-correction-16k/spec.json`). (I offered the person "stronger, 0.75 and 1.0" in the question; that was the
wrong direction, read from memory and not from E2a's rows.) Rule, D15's: an arm inside ±0.3 of the reference on
recall@300 with a higher niche row wins the tie and is rerun at three seeds before it becomes the reference; an arm
more than 0.3 down on the total loses whatever its niche row. Expected: smaller moves than at 4,096, since the
batch's own negatives, the ones the correction is mostly about, are 6% of a step's negatives here against 20%:
`corr0` niche row +0.3 to +0.6, 50+ down about as much, the total -0.1 to -0.2 (a tie); `corr25` half of that.
Six runs of about 39 minutes, about $3.50.
Ran: 9f0e6f7 · `uvx modal run --detach A::experiment --spec e2a3-correction-16k/spec.json`, then
`A::experiment_board` · T4, six runs of 38 minutes, all finished.
Result (`e2a3-correction-16k/summary-e2a3.json`; one seed at three cutoffs against the reference's three):
| Arm | recall@300 | Against `e2b/u16384` | Niche row, 5 to 49 buyers | 50+ buyers | Own band | adds@300 | adds diff |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `e2b/u16384` (correction 0.5) | 11.58 | | 7.31 (seeds 7.37, 7.19, 7.36) | 21.28 | 17.59 | +2.77 | |
| `corr25` | 11.53 | -0.05 [-0.27, +0.18] | 7.71 | 20.95 | 17.58 | +2.90 | +0.13 [-0.04, +0.31] |
| `corr0` | 11.48 | -0.10 [-0.34, +0.15] | 7.75 | 20.81 | 17.40 | +2.88 | +0.12 [-0.07, +0.30] |

Reading: **a weaker correction gives the niche row back at no cost to the total.** Both arms tie the reference
overall and both lift the niche row by 0.4, to where it stood at 4,096 negatives (7.74), while keeping 16,384's
gain; the 50+ row gives up 0.3 to 0.5 and adds go up a little. As expected in size and direction for `corr0`
(+0.44 on the niche row, -0.10 overall); not as expected for `corr25`, which I put at half of `corr0` and which
does the same: the effect is all there by 0.25. The two cannot be told apart at one seed. By D15's rule a tie
with a higher niche row wins: **`corr25` is rerun at seeds 1 and 2** (`spec-confirm.json`), the smaller change of
the two and the one that keeps some correction. It becomes the default and the reference if, at three seeds
against three, its recall@300 interval includes zero or sits above it and its niche row is higher than the
reference's by more than 0.2 (twice the reference's seed sd on that row, 0.10).
Confirmation, 2026-12-01 (2c58d2c · `spec-confirm.json`, `corr25` at seeds 1 and 2 · T4, six runs of 38 to 39
minutes; `summary-e2a3.json` now holds three seeds against the reference's three):
| | recall@300 | Difference | Niche row, 5 to 49 buyers | 50+ buyers | Own band | adds@300 | adds diff |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `e2b/u16384` (0.5) | 11.58, sd 0.06 | | 7.31 (7.37, 7.19, 7.36) | 21.28 | 17.59 | +2.77 | |
| `corr25` (0.25) | 11.60, sd 0.10 | +0.02 [-0.05, +0.09] | 7.60 (7.71, 7.42, 7.66) | 21.20 | 17.64 | +2.84 | +0.07 [+0.02, +0.12] |

Both conditions of the rule hold: the recall@300 interval includes zero, and the niche row is 0.29 higher (more
than 0.2; higher at each seed, by 0.34, 0.23, 0.30). **`e2a3/corr25` is the reference from here and 0.25 the
correction's default.** The gain on the niche row is smaller at three seeds than seed 0 showed (0.29, not 0.40),
the cost on the 50+ row smaller too (0.08, not 0.33). No paired interval was computed on the niche row.
Findings: W16.

## 2026-12-01 · popularity-stance · the person on the flat 65,536 and on the lean to popular albums
Decision, no run. On 65,536 adding nothing, the person: "this is probably a data size issue, our dataset is too
biased and small for this to work". Not tested; it would show as the same arm gaining on a larger crawl, and as a
smaller gain on a subsample of this one. On the lean, their stance is D15 in the queue: a slight popularity bias is
fine, the ratio must not be hurt much, and the 5-to-49 row holds promising albums just getting traction. Asked how
to make it a rule, they chose a guard on the niche row with a tolerance above 0.3 (I set 0.5), and to keep 16,384
with a screen of the correction on it (the entry above).

## 2026-12-01 · e5a-iddrop · does hiding album ids at random in training regularise, and what does it cost
Bar: `e2b/u16384` (three seeds: recall@300 11.58, adds@300 +2.77, seed sd 0.06 and 0.11; by buyers 7.31 on 5 to 49
and 21.28 on 50+). Two arms on its config, one seed at three cutoffs each (`e5a-iddrop/spec.json`): `drop15` and
`drop40`, `id_drop` 0.15 and 0.4. In training every occurrence of an album (held, hidden or a negative) loses its
own id with that chance and is its band, label and genre only; at validation nothing is hidden. Inside ±0.3 of
recall@300 is a tie; outside it, the arm is rerun at three seeds. Decides the base for identity (next in the order):
identity needs band, label and genre trained to stand in for an id, and this is the cheapest way to train them. A
dose that ties or wins becomes that base, the higher of two tying doses first since it trains the stand-in more. If
both lose by more than 0.3, hiding costs too much at this width and identity gets its stand-in another way (thin
albums as positives and negatives in their own right). Expected: `drop15` a tie (-0.1 to +0.2), a little up on
5-to-49-buyer albums, whose id rows are the least trained; `drop40` down 0.2 to 0.5, on 50+ albums, where the id
carries most. Read beside recall: the two buyer rows, the band and label tables' update norms (should rise), and
"hidden album first" in training (should fall if this regularises at all). What it cannot show: how well the
stand-in ranks a thin album, since no thin album is scored yet; the runs' checkpoints are kept for that. Six runs
of about 39 minutes, about $3 (E2b's nine runs of 34 minutes were $4.73).
Ran: 34de1b9 · `uvx modal run --detach A::experiment --spec e5a-iddrop/spec.json`, then `A::experiment_board` · T4,
six runs of 37 minutes, all finished.
Result (`e5a-iddrop/summary-e5a.json`; one seed at three cutoffs against the reference's three):
| Arm | recall@300 | Against `e2b/u16384` | 5 to 49 buyers | 50+ buyers | Own band | adds@300 | adds diff | Hidden album first, training | Id table's norm |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `e2b/u16384` | 11.58 | | 7.31 | 21.28 | 17.59 | +2.77 | | 24% | 2,933 |
| `drop15` | 11.63 | +0.05 [-0.23, +0.31] | 6.50 | 21.76 | 17.53 | +2.84 | +0.07 [-0.15, +0.29] | 19% | 2,682 |
| `drop40` | 11.53 | -0.06 [-0.33, +0.22] | 5.90 | 22.02 | 17.80 | +2.54 | -0.22 [-0.43, -0.02] | 14% | 2,499 |

Reading: **both doses tie on the total and both fail the guard on the niche row** (D15, written after this bar:
0.5 at most; they lose 0.81 and 1.41). Hiding ids moves recall from albums with 5 to 49 buyers to albums with 50 or
more, the same trade as more random negatives, and buys nothing overall. I expected the niche row to go up a
little (its id rows being the least trained) and had it backwards: an album with few buyers is told apart from its
band's other albums by its id and by little else, so making the model lean on band, label and genre costs exactly
those albums. As a regulariser it does what it says in training (the hidden album is first 24%, 19%, 14% of the
time; the id table's norm shrinks) and validation does not move: this model is not overfitting in the way hiding
ids would fix. Neither dose becomes the reference. Whether one is still worth having for thin albums is `e5b`'s
question (the entry above this one).
Findings: N15.

## 2026-12-01 · ceiling · which of next month's purchases can any list reach
Bar: none to beat; a count, with what I expect written first. Every target of the benchmark (5,396 fans, three
cutoffs, v14) is put in one of seven kinds by what it takes to reach it as of the cutoff (`bench.kinds`): an album
with its own id in the candidate model (50+ buyers; 5 to 49), a thin album (1 to 4 buyers: in the catalogue by its
band, label and genre only; a band the fan holds, or another), an unseen album (no buyer before the cutoff, so in no
list built from purchases; a band the fan holds, a band sold before, a band unseen too). For each kind: its share of
recall's weight (a target weighs one over its fan's targets, so the shares sum to 100 and a list's points sum to its
leaderboard recall), and the recall inside it of today's candidates, the walk's 300, `e6/attn`'s 300 (seed 0) and
today's with the model's. Expected, from the strata the board already prints (0 on under five buyers, 7.7 on 5 to
49, 20.3 on 50+, 11.2 on all): about a quarter of the weight is under five buyers, more of it unseen than thin;
today's candidates hold some thin albums through the new-release source and no unseen one. Decides the order of
what follows: if thin albums and unseen albums of known bands together are more than 15% of the weight, identity
for albums with no id is worth more than anything tuned so far (the round has moved recall@300 by 2.3 points); what
is unseen with its band unseen too is the crawl's question, not the model's.
Ran: af72209 plus the working tree (the count's own code: `bench.kinds`, `bench.reach`, `train/app.py::ceiling`) ·
`uvx modal run A::ceiling_board` · CPU, four runs of about three minutes (the first could not hand its result back:
numpy values in it; two more to add the release-date counts), cents.
Result (`ceiling/summary-ceiling.json`; 9,000 fan-cutoff cases, 81,142 targets; the lists' columns are recall inside
the kind; a list's points over the kinds sum to its leaderboard recall: 15.30, 7.93, 11.18):
| Kind of target, as of the cutoff | Share of recall's weight | Today's candidates | The walk's 300 | `e6/attn`'s 300 | Today's with the model's | Release date known | Of those, released after the cutoff |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Own id, 50+ buyers | 45.75 | 24.5 | 15.1 | 19.6 | 33.4 | 72% | 7% |
| Own id, 5 to 49 buyers | 24.93 | 14.3 | 3.7 | 9.0 | 19.0 | 17% | 40% |
| Unseen, a band the fan holds | 10.93 | 0 | 0 | 0 | 0 | 34% | 98% |
| Unseen, a band sold before | 9.52 | 0 | 0 | 0 | 0 | 25% | 98% |
| Thin (1 to 4 buyers), another band | 5.50 | 0.4 | 0.4 | 0 | 0.4 | 4% | 46% |
| Unseen, band unseen too | 2.16 | 0 | 0 | 0 | 0 | 6% | 100% |
| Thin, a band the fan holds | 1.21 | 40.7 | 6.7 | 0 | 40.7 | 12% | 64% |

Reading: three things. **(1) The model can reach 70.7% of recall's weight and finds 15.8% of that** (today's
candidates 20.9%, both together 28.3%): most of what is missed is still on albums the model already scores, so the
work on the model itself is not near a ceiling. **(2) 22.6% of the weight is albums nobody we crawl had bought at the
cutoff, and they are new releases**: of the ones with a release date, 98% came out after the cutoff, inside the
30-day window. Nothing built at the cutoff could list them; half are by bands the fan already holds. I expected
"more unseen than thin", not that the unseen were this uniformly releases of the window. The dated ones are a third
of them and not a random third (dates come from the details arm, which reads the most-held albums), so 98% is firm
for those and a guess for the rest. **(3) Thin albums are 6.7%**, and today's new-release source already finds 41%
of the ones by a held band; the ones by another band (5.5%) nobody finds. The bar's rule fires as written (thin and
unseen of known bands are 27.2%, over 15%), but its premise fails: identity in the model can reach the thin 6.7%,
not the 20.5% released after the cutoff. If the model found thin albums of other bands at its 5-to-49 rate (9%)
that is +0.5 of recall@300: worth doing, smaller than the bar assumed. What the benchmark cannot show is identity's
use at serving, where the night is rebuilt daily and a release of the window can be listed the day after it is
known: a fixed cutoff scores every list as if it were 30 days stale.
Next: the person's order stands (the regularised arm with ids hidden, then identity), with identity judged on the
thin kinds, which have to be scored at validation first. New for the person (D14): how fast a new release becomes
known to us, and whether the benchmark should say what a nightly rebuild would reach.
Findings: the ceiling, under measuring; H6 and H4 noted.

## 2026-12-01 · e2b-confirm · 16,384 random negatives at three seeds, and 65,536 once
Bar: `e6/attn` (4,096 random negatives a step, three seeds: recall@300 11.23, adds@300 +2.64, seed sd 0.05 and 0.06).
`u16384` at seeds 1 and 2 beside E2b's seed 0 (`e2b-count/spec-confirm.json`): three seeds against three, fans
paired. It becomes the default and the reference if recall@300 is higher by more than 0.10 (twice the seed sd) with
the interval above zero. Expected: it holds, near E2b's +0.34. Beside it one screen (`e2b2-more/spec.json`):
`u65536`, one seed at three cutoffs, against `u16384`'s three seeds. Inside ±0.3 of `u16384` is a tie and 16,384
stays (65,536 costs more time a run); outside it, it is rerun at three seeds. Expected: a gain of 0.2 to 0.35 if
every four times more keeps paying a third of a point, so most likely inside the band; about an hour a run.
Ran: af72209 · `uvx modal run --detach A::experiment --spec e2b-count/spec-confirm.json` and `--spec
e2b2-more/spec.json`, then `A::experiment_board` on each · T4, nine runs, 39 min a run at 16,384 and 52 at 65,536;
Modal preempted one (`u16384`, 2026-10-15, seed 2) and ran it again from the start, so its `_failed` marker is one
attempt, not the run. December so far $8.26 metered, $0 billed (the ceiling, E2b's scoring, these runs, the boards).
Result (`e2b-count/summary-e2b.json`, `e2b2-more/summary-e2b2.json`; differences are arm minus reference, fans paired):
| Arm | Seeds | recall@300 | Against | recall@300 diff | adds@300 | adds diff | recall@100 diff | 5 to 49 buyers | 50+ buyers | Own band |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `e6/attn` (4,096) | 3 | 11.23 | | | +2.64 | | | 7.74 | 20.32 | 17.38 |
| `u16384` | 3 | 11.58 (sd 0.06) | `e6/attn` | +0.35 [+0.20, +0.49] | +2.77 (sd 0.11) | +0.13 [+0.02, +0.24] | +0.24 [+0.12, +0.36] | 7.31 | 21.28 | 17.59 |
| `u65536` | 1 | 11.55 | `u16384` | -0.03 [-0.28, +0.20] | +2.77 | +0.00 [-0.19, +0.19] | +0.07 [-0.15, +0.27] | 6.76 | 21.55 | 16.99 |

Reading: **16,384 holds and is the default and the reference** (bar: more than +0.10 with the interval above zero;
got +0.35 [+0.20, +0.49], the one-seed screen had said +0.34). The gain is on bands the fan has not bought from
(+0.41 [+0.25, +0.57]); own-band targets do not move (+0.20 [-0.05, +0.46]). **65,536 is a tie and 16,384 stays**
(inside ±0.3, and 13 minutes more a run). I expected +0.2 to +0.35 and was wrong: the third of a point for every
four times more stops between 16,384 and 65,536. What does not stop is the lean to popular albums: recall on
5-to-49-buyer albums falls at every step (7.74, 7.31, 6.76) while 50+ rises (20.32, 21.28, 21.55), and at 65,536
own-band targets fall too (-0.60 [-1.04, -0.17]). So past 16,384 the extra negatives only move the list toward
popular albums, and the two cancel. The count and the share still moved together.
Next: every later spec carries `"uniform": 16384` and names `e2b/u16384` as its reference. The thin end's loss
(5 to 49 buyers) is what the id-hiding arm and identity are judged against, beside the total.
Findings: W15 revised (flat past 16,384).

## 2026-12-01 · direction-review · the direction against the literature, and the person's order
The person asked for a critique of the direction (a search of the published work, each claim checked by three
readers, then my own reading). What held: the forward split on the whole catalogue is the recommended design and
rare in papers, so our measurements outweigh published priors; the model's lead over the walk is too large to be a
baseline artefact; the correction's flat response is expected once random negatives outnumber the batch's. What was
criticised: no end-to-end ranker check after ten experiments; the ceiling never measured (every arm scores 0 on
targets under five buyers, by construction); depth is the weakest lever (+0.25 on one seed, inside the tie band);
E6's `wide` does not test width (no regulariser anywhere in the model); the EASE and iALS bars are still soft;
knobs tuned one at a time on different bases. Not covered by any checked claim: hard negatives, the number of
negatives, several hidden carts a fan, the loss, dropout, cold-item embeddings.
The person's order (2026-12-01): the ceiling; beside it E2b's confirmation and a 65,536 screen; one regularised
arm with album ids hidden at random; identity for albums with no id; the final's candidates; then the diagram, the
listen log and the depth sample; then the harness gaps. **No ranker check now** (the person: the ranker is to be
iterated on heavily next, so a result on today's ranker might not hold). The tuned bars are parked, not in the order.
Findings: none (a review, no measurement).

## 2026-11-30 · e2b-count · how many random negatives, and in what share with the batch's own
Bar: E6's `attn` (two transformer layers; each step's negatives are the batch's 1,024 other hidden albums plus 4,096
drawn uniformly from the albums with an id, so 80% uniform; correction 0.5: recall@300 11.23, adds@300 +2.64, seed sd
0.05 and 0.06). Three arms, each changing only the uniform draw: `u0` (none: the batch alone, 0% uniform), `u1024`
(50%), `u16384` (94%). The correction follows the draw (it is computed from how often an album is expected among a
step's negatives). Each minus `e6/attn`, fans paired; one seed at each of three cutoffs against the reference's three
(a screen, as E6b: inside ±0.3 on recall@300 is a tie; a winner is rerun at three seeds). Recall first; adds@300 and
recall by the target's number of buyers beside it. Expected: `u0` loses, most on thin albums (an album is then a
negative only as often as it is bought, so most are never pushed away from anyone); `u1024` a small loss; `u16384` a
tie or a small gain, slower a step. E2c found no chosen kind that beats random (N13), so the count is judged on
random ones (the person, 2026-11-28: run it to get a sense of the share).
Ran: 5aaf898 · `uvx modal run --detach A::experiment --spec e2b-count/spec.json`, then `A::experiment_board` · T4,
four at a time, 9 runs, all finished; a run took 33 min (`u0`), 34 (`u1024`), 39 (`u16384`), against 34 for the
reference; $4.73 (Modal's metered cost for November 70.41 to 75.14). My watch on the runs stopped reading the volume
and reported a stall that was not one; the runs were unaffected.
Result (`e2b-count/summary-e2b.json`; each arm's one seed minus `e6/attn`'s three, fans paired):
| Uniform negatives a step | Recall@300 | Recall@300, new band | Recall@300, own band | Adds@300 | Level: recall@300, adds@300 |
| --- | --- | --- | --- | --- | --- |
| `u0` (none) | **-1.67 [-1.95, -1.41]** | -1.87 [-2.17, -1.57] | -1.38 [-1.90, -0.83] | -0.81 [-1.02, -0.59] | 9.56, +1.82 |
| `u1024` | -0.35 [-0.59, -0.12] | -0.54 [-0.82, -0.28] | -0.24 [-0.72, +0.21] | -0.09 [-0.28, +0.11] | 10.88, +2.55 |
| 4,096 (`e6/attn`, the reference) | | | | | 11.23, +2.64 |
| `u16384` | **+0.34 [+0.07, +0.58]** | +0.42 [+0.13, +0.69] | +0.00 [-0.42, +0.46] | +0.23 [+0.03, +0.43] | 11.57, +2.87 |
By the target's buyers as of the cutoff (recall@300 alone; the reference is the mean of its seeds), for 0 / 1,024 /
4,096 / 16,384: 5 to 49 buyers 8.53, 8.96, 7.74, 7.37; 50+ buyers 15.92, 18.81, 20.32, 21.13.

Reading: every four times more random negatives is worth about a third of a point, and it had not flattened at
16,384: 9.56, 10.88, 11.23, 11.57. `u16384` is outside the screen's tie band with its interval above zero, on recall,
recall@100 (+0.26) and adds; by the bar it is a winner to rerun at three seeds, not yet the default. It costs 15% more
time a run. **My expectation of where `u0` loses was wrong.** With no random negatives the model is *better* on thin
albums (8.53 against 7.74) and far worse on popular ones (15.92 against 20.32). The batch's own negatives are drawn
by popularity, so popular albums are pushed away most; random negatives fall evenly on every album with an id, so on
average on far less-bought ones (the share under 50 buyers was not counted); the more of them, the more the thin
albums are pushed away and the more the list leans popular. That is the
same axis as the correction (E2a), with one difference: there, leaning to the tail raised adds and cost recall; here,
more random negatives raise recall *and* adds, and the gain is on bands the fan has not bought from (+0.42; older
albums by new bands +0.52), none on owned bands. So it is not only a shift along popularity: the model is better.
Not separated: the count from the share. More random negatives here is also a larger share of them (0%, 50%, 80%,
94%) and more negatives in all; only a different batch size would pull those apart. And the correction's 0.5 was
chosen at 4,096: at 16,384 the list leans more popular, so the best strength may have moved.
Next: `u16384` at two more seeds (six runs, about $3.50), with one 65,536 screen beside it since the trend had not
turned; waits for the person, who is reviewing the direction (2026-11-30).
Findings: W15.

## 2026-11-30 · e6b-attention · what in the transformer carries E6's gain, and how deep
Bar: E6's `attn` (two transformer layers over the fan's purchases, 4 heads, the mean after them: recall@300 11.23,
adds@300 +2.64, seed sd 0.05 and 0.06). Three arms, each one change from it, all else as E6: `purchase` (no attention:
one hidden layer of 256 with GELU on each purchase's vector-plus-age before the mean, a residual starting at zero;
the transformer's per-purchase half without its purchase-to-purchase half), `attn1` (one layer), `attn4` (four).
Each minus `e6/attn`, fans paired; **one seed** at each of three cutoffs against the reference's three (a screen: a
difference inside ±0.3 on recall@300 is read as a tie, and a winner is rerun at three seeds before it becomes the
default). Recall first. Decides: if `purchase` ties `attn`, the gain is age-and-layer per purchase and attention is
dropped (simpler, twice as fast); if `attn1` ties, later arms run on one layer; if `attn4` leads by more than 0.3,
depth goes on. Expected: `purchase` recovers part of the gain, not all; `attn1` most of it; `attn4` no more than
`attn` (the curves flattened, and histories are sets, not long sequences).
Ran: b9e02ec · `uvx modal run --detach A::experiment --spec e6b-attention/spec.json`, then `A::experiment_board` · T4,
four at a time, 9 runs, all finished; a run took 19 min (`purchase`), 25 (`attn1`), 51 (`attn4`), against 34 for two
layers; $4.44 (Modal's metered cost 65.97 to 70.41).
Result (`e6b-attention/summary-e6b.json`; each arm's one seed minus `e6/attn`'s three, fans paired):
| Arm | Recall@300 | Recall@300, new band | Recall@300, own band | Adds@300 | Level: recall@300, adds@300 |
| --- | --- | --- | --- | --- | --- |
| `purchase` (no attention) | **-0.88 [-1.18, -0.57]** | -0.85 [-1.18, -0.51] | -0.31 [-0.97, +0.30] | -0.48 [-0.70, -0.24] | 10.35, +2.16 |
| `attn1` | -0.16 [-0.42, +0.10] | -0.27 [-0.54, +0.02] | +0.14 [-0.33, +0.65] | -0.08 [-0.30, +0.13] | 11.08, +2.56 |
| `attn4` | +0.25 [-0.04, +0.52] | **+0.47 [+0.18, +0.79]** | -0.13 [-0.63, +0.32] | +0.24 [+0.03, +0.46] | 11.48, +2.88 |

Reading: **the gain is the attention.** A layer on each purchase with its age, and no purchase seeing another, ends
where the plain mean did (10.35 against 10.33) although it fits training better: E6's other explanation (age changing
how much a purchase counts) is ruled out. By the screen's rule `attn1` is a tie with two layers and `attn4` is not a
lead (inside ±0.3 on recall@300). Read together the ladder is monotone, though: 0, 1, 2, 4 layers give 10.33, 11.08,
11.23, 11.48; the first layer is three quarters of it, and what depth adds after that is on new-band targets (four
layers +0.47 there, interval above zero). The deeper the tower, the *less* it fits training (loss at the end 6.11,
6.01, 6.22, 6.47; hidden album first in 30%, 31%, 28%, 25% of rows): nothing here is overfitting, and the deeper
towers may be under-trained at 20 epochs and a layer learning rate that was never tuned.
Next: the rule said later arms run on one layer; they stay on two instead, because two has its three-seed reference
(`e6/attn`) and one would need six more runs to get one, for 9 minutes saved a run. Four layers is not searched
further now: it goes to the final as a candidate, at three seeds and 40 epochs, with the layers' learning rate.
Then E2b on `e6/attn`.
Findings: W14 extended (it is attention; the depth ladder).

## 2026-11-28 · e6-topology · is the network itself the bottleneck: five single changes
Bar: E2a's `half` (today's network: an album a plain sum of four table rows, a fan the average, 64 dimensions; the
correction at 0.5, 20 epochs: recall@300 10.33, adds@300 +1.89, seed sd 0.13 and 0.08). Five arms, each one change,
chosen from the literature in `03-topology-review.md`: `wide` (256 dimensions), `untied` (separate tables for an album
held and an album scored), `mlp` (a hidden layer with GELU on the fan vector, a residual starting at zero), `attn` (a
two-layer transformer over the fan's purchases), `gate` (the album's parts weighted per album). Layers train at a
tenth of the tables' learning rate. Each minus the reference, seeds averaged and fans paired; three seeds, three
cutoffs, v14. Recall first (D11): an arm is a lead if its recall@300 is higher by more than 0.26 (twice the seed
spread) with the interval above zero; adds@300 and new-band recall are reported beside it. An arm whose validation
curve is still climbing over its last five epochs is not called at 20: it is run again at 40 first, so a larger
network is not dismissed at a budget tuned for a smaller one. Expected from the literature: width and untied tables
are the likeliest to help; layers on pure id vectors often do not (LightGCN). Moved ahead of E2b, the ceiling and
the ranker check by the person (2026-11-28): if the network is the limit, the later experiments say little.
Ran: c37d8bd (`wide`'s first seven runs) and be31a57 (the rest) · `uvx modal run --detach A::experiment --spec
e6-topology/spec.json`, resumed with `spec-first.json` and `spec-rest-{a,b,c}.json` after Modal's spending limit stopped
it, then `A::experiment_board --spec e6-topology/spec.json` · T4, four at a time, 45 runs, all finished; a run took 17
min (`gate`, `mlp`), 22 (`untied`), 34 (`attn`), 35 (`wide`); the 38 runs after the stop cost $13.94 (Modal's metered
cost 52.03 to 65.97), the first seven are inside E2c's figure.
Result (`e6-topology/summary-e6.json`; each arm minus `e2a/half`, seeds averaged, fans paired; 5,396 fans, three cutoffs):
| Arm | Recall@300 | Recall@300, new band | Recall@300, own band | Adds@300 | Level: recall@300, adds@300 (seed sd) |
| --- | --- | --- | --- | --- | --- |
| `attn` | **+0.90 [+0.67, +1.15]** | **+0.85 [+0.60, +1.11]** | +0.41 [-0.07, +0.91] | **+0.74 [+0.57, +0.93]** | 11.23 (0.05), +2.64 (0.06) |
| `mlp` | +0.06 [-0.14, +0.27] | -0.04 [-0.27, +0.21] | +0.34 [-0.07, +0.72] | +0.20 [+0.04, +0.37] | 10.39 (0.21), +2.09 (0.10) |
| `untied` | -0.07 [-0.29, +0.14] | -0.08 [-0.31, +0.16] | -0.46 [-0.85, -0.07] | -0.08 [-0.23, +0.08] | 10.26 (0.18), +1.82 (0.02) |
| `wide` | -0.23 [-0.41, -0.02] | -0.61 [-0.84, -0.39] | +1.45 [+1.01, +1.88] | -0.17 [-0.31, -0.02] | 10.11 (0.12), +1.72 (0.11) |
| `gate` | -0.29 [-0.49, -0.11] | -0.16 [-0.37, +0.04] | -0.71 [-1.08, -0.37] | -0.09 [-0.24, +0.05] | 10.04 (0.10), +1.80 (0.07) |

Recall@100 for `attn`: +0.87 [+0.68, +1.09]. On standalone singles nothing moved for `attn` (+0.05 [-0.38, +0.44]).
Reading: **the transformer over the fan's purchases is a lead by the bar, and the only one.** It is ahead at every
cutoff and seed (the runs' own validation: 10.79, 11.27, 11.40 against 9.78, 10.15, 10.96), most of it on bands the
fan has never bought from, and it adds 40% more to today's candidates than the reference did. It is not capacity:
the two layers are 0.1 M parameters beside 70 M of tables, and its training loss ends *higher* than the reference's
(6.19 against 6.07) while it validates higher: a better-shaped fan vector, not a better-fitted one. No arm was still
climbing at the end (each gained 0.05 or less over the last two epochs, the learning rate by then near zero), so none
is rerun at 40 on that rule. The literature's two favourites lost: `wide` fits the training carts far better (loss
4.57, the hidden album first in 47% of rows against 31%) and spends it on bands the fan already owns (+1.45) at the
cost of new ones (-0.61): memory, not generalisation, with no regulariser in the run. `untied` is a tie, `gate` a
small loss. `mlp` ties on recall and adds a little (+0.20). What the transformer does that the mean cannot is one of
two things, and this experiment does not say which: each purchase passes through a layer together with its age (so
age can change how much a purchase counts, where the mean only adds an age vector to the total), or purchases inform
each other. Detail and curves: `NOTES.md`.
Next: E6b: which part of the transformer carries the gain, and whether one layer is enough or four are better.
Findings: W14 added (attention over the purchases); N14 added (width, untied tables, weighted parts, a layer on the
fan vector); H1 and H2 noted.

## 2026-11-28 · e2c-kinds · do negatives chosen for the fan beat negatives drawn at random
Bar: E2a's `none` (the batch's own negatives plus 4,096 at random, no correction, 20 epochs: adds@300 +2.07, recall@300
10.17, seed sd 0.08 and 0.11). Four arms add, for each fan, negatives of one kind on top of those: `exposed` (other
albums of the bands the fan buys from) or `twostep` (albums of fans who share an album with this one), 16 or 128 a
row. Each minus the reference, seeds averaged and fans paired: adds@300 and recall@300 on all, new-band and own-band;
three seeds, three cutoffs, v14. An arm becomes the default only if its adds@300 is higher by more than 0.15 (twice the
seed spread) with the interval above zero. Expected, and the reason the share is an arm: both kinds are close to what
a fan buys next. `exposed` should cost own-band recall (those albums are the easiest future purchases) and may not
matter to adds, since the new-release source already covers owned bands. `twostep` draws from what the walk would
recommend, so at 128 a row it may push real targets down; at 16 it may sharpen the model where random negatives are
too easy. Also recorded each step: how many chosen negatives were found, and how often one outranks the hidden album.
The number and share of negatives (E2b) follows on whichever kind wins (the person's order, 2026-11-28).
Ran: 7a1ff21 · `uvx modal run --detach A::experiment --spec e2c-kinds/spec.json`, then `A::experiment_board` · T4, four
at a time, 36 runs, all finished; cost not separated from E6's, which ran beside it (Modal's metered cost 34.02 to 52.03
for both).
Result (`e2c-kinds/summary-e2c.json`; each arm minus `e2a/none`, seeds averaged, fans paired):
| Arm | Recall@300 | Recall@300, own band | Recall@300, new band | Adds@300 |
| --- | --- | --- | --- | --- |
| `twostep-16` | -0.21 [-0.30, -0.14] | -0.46 [-0.60, -0.32] | -0.07 [-0.14, +0.00] | -0.04 [-0.10, +0.01] |
| `twostep-128` | -0.93 [-1.07, -0.80] | -1.65 [-1.90, -1.40] | -0.57 [-0.69, -0.46] | -0.26 [-0.36, -0.18] |
| `exposed-16` | -0.67 [-0.81, -0.53] | -2.45 [-2.73, -2.18] | **+0.15 [+0.04, +0.27]** | -0.13 [-0.22, -0.05] |
| `exposed-128` | -1.88 [-2.09, -1.67] | -5.98 [-6.40, -5.54] | -0.21 [-0.38, -0.04] | -0.58 [-0.72, -0.45] |
Reading: neither kind helps and more of either hurts more: the dose-response the bar expected. Both kinds are drawn
from where a fan's next purchases are, so they are false negatives often enough to cost more than their hardness
buys. Exposed negatives do exactly what they say: they teach the model that a fan does not want more from the bands
they own, and own-band recall falls by 2.5 points at 16 a row and 6 at 128. The one gain in the table is real but
small: at 16 a row, new-band recall rises 0.15, the model's attention moved off owned bands. Two steps out at 16 a
row is nearly free and nearly useless. Random negatives stay the default. Not tried: negatives from the middle of a
ranking, which avoid the top where the false negatives are.
Next: E6 (the network), stopped at Modal's limit with 7 of 45 runs done. E2b after it.
Findings: N13.


## 2026-11-28 · e2a2-below-zero · does pushing popular negatives harder than their share add more still
Bar: E2a's `none` (no correction: adds@300 +2.07, recall@300 10.17, seed sd 0.08 and 0.11, 20 epochs). The correction
at -0.5 and at -1 (a popular negative counts more than once) minus it, seeds averaged and fans paired: adds@300 and
recall@300 on all, new-band and singles, and recall by buyers; three seeds, three cutoffs, v14. An arm replaces `none`
only if its adds@300 is higher by more than 0.15 (twice the seed spread) with the interval above zero. Expected: adds
rises a little more at -0.5 and turns over by -1, where the list gives up too many popular targets.
Ran: 17462d6 (and cdff6d2 for one run again) · `uvx modal run --detach A::experiment --spec e2a2-below-zero/spec.json`,
then `A::experiment_board` · T4, four at a time, 18 runs of 17 min; Modal interrupted four containers and ran them again
on its own, and I ran one of those a third time by mistake; $6.72 (Modal's metered cost 25.52 to 32.24).
Result (`e2a2-below-zero/summary-e2a2.json`; each arm minus no correction, seeds averaged, fans paired):
| Correction | Adds@300 | Recall@300 alone | Recall@300 alone, new band | Absolute adds@300 | Absolute recall@300 |
| --- | --- | --- | --- | --- | --- |
| -0.5 | -0.02 [-0.10, +0.06] | -0.63 [-0.74, -0.51] | -0.59 [-0.73, -0.46] | +2.05 | 9.55 |
| -1 | -0.35 [-0.47, -0.23] | -1.70 [-1.87, -1.51] | -1.54 [-1.74, -1.33] | +1.72 | 8.47 |
The whole knob, at 20 epochs: full +1.64 / 10.31; half +1.89 / 10.33; **none +2.07 / 10.17**; -0.5 +2.05 / 9.55; -1 +1.72 / 8.47.
Reading: it turns over where expected. Past zero the list keeps trading popular targets for less-held ones (5 to 49
buyers: 7.1, 7.9, 8.2; 50+: 18.5, 16.8, 14.1) but stops gaining anything the other sources lack, and its standalone
recall falls fast. No correction is the best point: the most added, for the smallest loss alone. The default stays
`correction: 0`.
Next: E2b (the number of uniform negatives), then E2c (exposed and neighbourhood negatives, new code). Modal's limit
has about $10 left.
Findings: W13, the range added.


## 2026-11-28 · e2a-correction · how strong should the popularity correction be
Bar: E1c's `epochs20` (the full correction, 20 epochs to the end of the schedule: adds@300 +1.64, recall@300 10.31, seed
sd 0.09; D10: arms are compared at 20 epochs). `half` (0.5) and `none` (0) minus it, seeds averaged and fans paired:
adds@300 and recall@300, on all, new-band and singles; three seeds, three cutoffs, v14. An arm replaces the full
correction only if its adds@300 is higher by more than 0.18 (twice the seed spread) with the interval above zero;
otherwise the full correction, which is the derivation's, stays. Expected: without the correction popular albums are
pushed down for being drawn often as negatives, so `none` should lose recall on albums with 50+ buyers and may gain on
the tail. (A first launch at 40 epochs with its own reference arm was stopped before any run finished, when the person
moved D10 to 20 epochs.)
Ran: 97b6288 · `uvx modal run --detach A::experiment --spec e2a-correction/spec.json`, then `A::experiment_board` · T4,
four at a time, 18 runs of 17 min, $5.25 with the stopped launch (Modal's metered cost 20.27 to 25.52).
Result (`e2a-correction/summary-e2a.json`; each arm minus the full correction, seeds averaged, fans paired):
| Correction | Adds@300 | Adds@300, new band | Recall@300 alone | Recall@300 alone, new band | Recall@300, singles |
| --- | --- | --- | --- | --- | --- |
| half (0.5) | +0.25 [+0.18, +0.32] | +0.27 [+0.18, +0.36] | +0.02 [-0.08, +0.13] | -0.03 [-0.14, +0.08] | +0.30 [+0.14, +0.47] |
| **none (0)** | **+0.42 [+0.32, +0.53]** | +0.41 [+0.30, +0.52] | -0.14 [-0.28, +0.02] | -0.27 [-0.43, -0.11] | +0.54 [+0.32, +0.79] |
By the album's buyers as of the cutoff (recall@300 alone, mean of seeds): 5 to 49 buyers 5.7 with the full correction,
6.3 at half, 7.1 with none; 50+ buyers 19.4, 19.2, 18.5. Absolute: `none` adds +2.07 (seed sd 0.08), recall@300 10.17.
Reading: as expected in direction, and it wins on the bar's metric. Without the correction, popular albums are pushed
down for being drawn often as negatives, so the model's list leans to the less-held albums: it finds a quarter more of
the 5-to-49-buyer targets and a little less of the 50+. Alone that is a wash (recall@300 -0.14, interval through zero).
But today's sources already hold the popular albums, so a list that leans away from them adds more: +0.42 over the
full correction, clear of the 0.18 floor. By the bar the default becomes no correction, and adds@300 at 20 epochs
moves from +1.64 to +2.07. Two cautions. Standalone quality on old new-band targets fell (-0.71), which matters where
the model is used alone (Like this), not where it feeds the ranker. And the trend had not turned over at zero, so the
best strength may lie past it: a list is complementary because it avoids what the others already found.
Next: E2a2: the correction below zero (-0.5, -1), where popular negatives count more than their share.
Findings: W13.


## 2026-11-27 · e1c-length · how long does the floor need, when every schedule runs to its end
Bar: E1b's `random-all` (40 epochs at most, stopped after six flat epochs: adds@300 +1.79, recall@300 10.36). The same
model at 10 and at 20 epochs, the learning rate decaying to zero over exactly that length, no early stop; each minus
the reference, seeds averaged and fans paired; three seeds, three cutoffs, v14. If 20 epochs is within the noise floor
of 40 (0.30 adds, 0.50 recall@300) with an interval that includes zero, 20 epochs to the end of the schedule becomes
the default for E2 onward (half the cost); if 10 is too, 10. If both are clearly below, the default is 40 and a longer
arm is queued. This also says whether the late gain was the decaying rate (short schedules reach the same place) or
the number of steps (they do not).
Ran: 2d71b47 · `uvx modal run --detach A::experiment --spec e1c-length/spec.json`, then `A::experiment_board` · T4,
four at a time, 18 runs (10 epochs: 10 min a run; 20 epochs: 17 min), $4.01 (Modal's metered cost 16.26 to 20.27).
Result (`e1c-length/summary-e1c.json`; 5,396 fans, three cutoffs, three seeds an arm; differences are against 40 epochs):
| Epochs, schedule run to its end | Adds@300 (seed sd) | Recall@300 | Adds@300 minus 40 epochs | Recall@300 minus 40 epochs |
| --- | --- | --- | --- | --- |
| 10 | +1.23 (0.09) | 9.83 | -0.56 [-0.70, -0.42] | -0.53 [-0.73, -0.33] |
| 20 | +1.64 (0.09) | 10.31 | -0.15 [-0.28, -0.05] | -0.06 [-0.22, +0.11] |
| 40, stopped after six flat epochs (E1b) | +1.79 (0.15) | 10.36 | | |
| about 10 to 14, stopped mid-schedule (E0) | +0.99 (0.04) | 9.24 | | |
Reading: both things matter. Ending the schedule matters: ten epochs with the rate decayed to zero reach 9.83 where
runs stopped at about the same length with the rate still high reached 9.24. And steps matter, with diminishing
returns: 10 epochs is clearly short, 20 gets the recall of 40 and 92% of its adds, with the adds interval just clear
of zero. By the bar as written (20 becomes the default only if the interval includes zero) the default stays 40
epochs; but that is the person's trade to make, since 20 halves the cost of every later experiment (D10). A fixed
length is also the steadier ruler: seed spread 0.09 at 10 and at 20 epochs, against 0.15 to 0.25 under the stop rule.
Next: E2, negatives, once D10 is answered. From here every run trains a fixed number of epochs to the end of its
schedule, with no early stop.
Findings: W12 revised.


## 2026-11-27 · e1b-patience · the two random-cart labels again, neither cut short
Bar: `random-all` (E0's label) under the same new stop rule: no gain in 24 validations (six epochs), 40 epochs at most.
`random-before` minus it, seeds averaged and fans paired: adds@300 and recall@300, all and new-band; three seeds, three
cutoffs, v14. `random-before` replaces E0's label only if its adds@300 is more than 0.08 higher with the interval above
zero. Also read: how far `random-all` under the longer rule moves from E0 (9.24, +0.99): if by more than the noise
floor, the longer rule becomes the default and E0's reference is these runs.
Ran: 751a25d · `uvx modal run --detach A::experiment --spec e1b-patience/spec.json`, then `A::experiment_board` · T4,
four at a time, 18 runs of about 34 min, 2 h 20 min in all, $7.56 (Modal's metered cost 8.70 to 16.26).
Result (`e1b-patience/summary-e1b.json`; 5,396 fans, three cutoffs, three seeds an arm):
| | `random-all` (E0's label), long rule | E0, short rule | `random-before` minus `random-all`, long rule |
| --- | --- | --- | --- |
| Adds@300 | **+1.79** (seed sd 0.15) | +0.99 (0.04) | -0.06 [-0.22, +0.08] |
| Recall@300 | **10.36** (0.25) | 9.24 (0.06) | +0.16 [-0.04, +0.35] |
| Recall@300, new band | 8.54 | 7.33 | +0.11 [-0.12, +0.31] |
| Recall@100 | 5.61 | 4.86 | -0.03 [-0.18, +0.13] |
| Recall@300, singles | 5.56 | 4.96 | +0.50 [+0.16, +0.85] |
Reading: two results, and the second is the larger. (1) Under a rule that lets both finish, the two random-cart labels
tie on the bar's metric: E0's label is kept, as the bar said a tie would. (2) The same model, same label, same
learning rate, trained to the end of its schedule instead of being stopped after two flat epochs, is 1.1 points of
recall@300 and 0.8 points of adds better than E0: the short stop rule was costing more than any label choice in E1.
A full run's curve never flattens until the learning rate reaches zero (2026-10-15, seed 0: 8.9 at epoch 5, 9.9 at
10, 10.5 at 21, 11.2 at 31, 11.3 at 40; new band 7.0 to 9.5). Most runs were still going at the 40-epoch cap, so these
runs cannot say whether the gain is from more steps or from the rate decaying, nor where it ends. Per the bar, the
long rule is the default from here and these `random-all` runs are the round's floor: adds@300 +1.79, recall@300
10.36, with a noise floor of 0.30 and 0.50 (twice the seed sd; larger than E0's because a few runs still stopped early).
Next: E1c: how long. The same model at 10 and 20 epochs with the schedule run to its end, against these 40.
Findings: W10 and W11 revised; W12.


## 2026-11-27 · e1-hidden · which cart is hidden, and may the context come from after it
Bar: E0 (a random cart hidden, every other cart as context; adds@300 +0.99, recall@300 9.24, new band 7.33). Each arm
minus E0, seeds averaged and fans paired (`bench.versus`): adds@300 at equal budget, on all and on new-band targets, and
recall@300; forward at three cutoffs, validation fans (select half), v14 with singles; three seeds an arm against E0's
five. An arm replaces E0's label only if its adds@300 is more than 0.08 above E0's (twice the seed spread) with the
paired interval above zero. A tie keeps E0's: it has the most examples and no train-serve argument against it was shown.
Arms: `random-before` (a random cart, context only from carts before it) and `newest` (the newest cart hidden). Nothing
comes after the newest cart, so the plan's 2 x 2 has three distinct cells, and E0 is the third.
Ran: 1cbbfe7 · `uvx modal run --detach A::experiment --spec e1-hidden/spec.json`, then `A::experiment_board` · T4,
four at a time, 18 runs, 11 to 46 min a seed over its three cutoffs, $2.47 (Modal's metered cost 6.23 to 8.70).
Result (`e1-hidden/summary-e1.json`; each arm minus E0, seeds averaged, fans paired, 5,396 fans, three cutoffs):
| Arm | Adds@300 | Adds@300, new band | Recall@300 | Recall@300, new band | Seed sd of recall@300 |
| --- | --- | --- | --- | --- | --- |
| `newest` | **-0.85 [-1.00, -0.69]** | -0.96 [-1.15, -0.78] | -1.33 [-1.57, -1.08] | -1.73 [-1.99, -1.49] | 0.09 |
| `random-before` | -0.16 [-0.29, -0.03] | -0.17 [-0.32, -0.01] | +0.01 [-0.16, +0.20] | +0.04 [-0.15, +0.22] | 0.30 (E0: 0.06) |
Reading: hiding only the newest cart loses clearly. It is the arm that matches serving, and it has one fixed example a
fan: the model has the training set by heart after two epochs (60% of rows with the hidden album first, against 25% for
E0) and validation falls from there. More examples beat a closer match to serving. Restricting a random cart's context
to earlier carts neither helps nor clearly hurts: recall ties, adds is 0.16 lower with an interval that just excludes
zero, and nothing suggests that letting the model see later carts as context costs anything forward in time. So the
person's a-temporal framing stands, in its simplest form: E0's label is kept.
One thing makes the second row unfair: `random-before` learns more slowly (its long run was still rising at epoch 22,
at 9.80 on one cutoff) and the stop rule (no gain in eight validations, two epochs) ended some of its runs at epoch
seven, a point lower; hence its seed spread, five times E0's. The review's R4 warned of exactly this.
Next: E1b: both random-cart arms again under a stop rule that waits six epochs, so the slower learner is not cut short.
Findings: W11 and N12.


## 2026-11-27 · e0-floor · what does the simplest model score, and how much do seeds move it
Bar: the walk's next 300 (today's candidates with them: 17.85 [17.30, 18.45]; without: 15.30), adds@300 at equal budget
and recall@300 alone, forward at 2026-08-15, 09-15, 10-15, validation fans (select half), release v14 with singles.
The model: the fan as a mean over their purchases with age, K = 1, own id + band + label + genre, in-batch and 4,096
uniform negatives, a random cart hidden with all other carts as context. No drop rule: this is the floor, and its
five-seed spread becomes the noise every later difference has to clear twice over. One stop: if, tuned, it cannot
pass popularity's recall@300 alone (3.67), the harness is suspect and E1 waits until that is explained.
Steps: one run to time it and read its curves (`e0-floor/spec-first.json`); temperature, learning rate and batch size
on one cutoff, one seed (`spec-tune.json`); then five seeds at three cutoffs (`spec.json`).
Ran: c528ce8 (first), 76292b1 (tuning), 2b140ae (the fifteen) · `uvx modal run --detach A::experiment --spec
e0-floor/<spec>` then `A::experiment_board` · T4, four at a time; a run 8 to 16 min, 21 runs, $3.90 of Modal's metered
cost (2.34 before, 6.23 after, read from `modal billing summary`).
Result (`e0-floor/summary-e0.json`, `LEADERBOARD.md`; 5,396 fans, three cutoffs, five seeds):
| | E0, mean of seeds (sd over seeds) | Each seed's fan interval | The walk |
| --- | --- | --- | --- |
| Adds@300 against the walk's next 300 | **+0.99 (0.04)** | lowest [0.67, 1.20], highest [0.74, 1.28] | 0 by definition |
| Adds@300, new-band targets | +1.12 | about [0.74, 1.46] | |
| Recall@300 alone | 9.24 (0.06) | about [8.8, 9.7] | 7.94 [7.52, 8.36] |
| Recall@100 alone | 4.86 | | 4.09 [3.82, 4.40] |
| Recall@300, new band | 7.33 | | 5.77 [5.39, 6.14] |
| Recall@300, singles | 4.96 | | 3.53 [3.03, 4.07] |
Tuning (one cutoff, one seed): learning rates 0.001, 0.003 and 0.01 and batches 512 to 2,048 all end between 8.5 and
9.2; 0.01 at batch 1,024 was kept. By cutoff: 8.67, 9.10, 9.96 (seed sd 0.08 to 0.22 at a single cutoff).
Reading: the simplest model in the plan, with no layer and no activation, already puts more of next month's purchases
in its top 300 than the walk does, and its 300 are worth about one point more candidate recall than the walk's next
300, with every seed's interval clear of zero. So the round's bar is met at the floor, and the question for E1 to E8
changes from "can a candidate model earn a place" to "what improves on this one". Why it beats the walk is not yet
known: it has what the walk lacks (band, label and genre vectors, a learned weighting of old against new purchases),
and E5 and E4 will say which matters. Seeds barely move it (0.04 on adds, 0.06 on recall@300 over three cutoffs), so
the noise floor is 0.08 and 0.13; fans are the larger uncertainty (about 0.28 either side), which a paired comparison
between arms removes. Not shown: that the ranker gets better with these candidates (E9), and the stop condition's
other bars (the nightly ranker's row, a tuned iALS, EASE on more albums) are still missing from the leaderboard.
Next: E1, what is hidden. The harness needs one addition first: a paired difference between two arms.
Findings: W10.

## 2026-11-27 · harness · the benchmark, the training harness and the tracking
Bar (not an experiment): done when (1) the round's release is pinned on the research Volume; (2) the baselines' rows
at three cutoffs are on the leaderboard, forward in time, nothing after the cutoff; (3) each piece of our own code
(the metric, the cases, the carts and masking, the loss) has a test seen failing for the right reason; (4) a ten-fan
overfit run on Modal drives the loss to near zero and every recorded signal is read back from the Volume.
Not in this entry: the nightly ranker's own row, EASE on more albums, a tuned iALS, the nested sizes. They are queued.
Ran: 405b5f8 and after · `uvx modal run A::pin`, `A::bench --no-write` (smoke: one cutoff, 200 fans, 4.5 min),
`--detach A::bench_start` then `A::bench_board` (three cutoffs, 3,000 fans each, 8 cores, 40 min), `A::overfit` (T4, under
2 min), `modal serve A` (TensorBoard). Self-checks: `bench/test_bench.py` (9), `train/test_data.py` (10),
`train/test_model.py` (8), `train/test_run.py` (2); 34 mutations of the code on a copy, every one caught after three
tests were added. Cost: not read from Modal.
Result: (1) v14 is pinned: 17 files, 1.62 GB, every sha256 the manifest's. (2) `LEADERBOARD.md`: 5,396 fans over cutoffs
2026-08-15, 09-15, 10-15. The walk R@300 7.94 [7.52, 8.36], BLEND 8.66 [8.22, 9.11], EASE 5.05, popularity 3.67. Today's
candidates (walk 300 + EASE 300 + new releases) hold 15.30 [14.79, 15.85] of the next 30 days' purchases; the walk's next
300 take that to 17.85, EASE's next 300 to 16.32: the control a new source is weighed against is the walk's. The same
sources as the night builds them (no singles): 14.41. (3) Tests: as above. (4) Overfit on ten fans: loss 0.0003, every
hidden album first, and the CSV, the TensorBoard events (scalars, gradient and weight histograms) and the checkpoints
read back from the Volume; TensorBoard serves them.
Reading: the harness reproduces the night's own gate in level (the walk 4.1 and BLEND 4.4 at @100 here; 4.19 and 4.86
on v11 at one cutoff) so the benchmark and the night agree on what they measure. Singles as items give today's sources
+0.9 points of candidate recall for nothing: the loader fix is worth doing whatever the model does. Two things went
wrong on the way and are in the learning log: a run called dead from a quiet log, and TensorBoard's internals written
from memory (its own server is used instead).
Next: E0. Open in the harness: the nightly ranker's row, EASE on more albums, a tuned iALS, nested sizes, 300 / K
lists, resume after a lost container, cost on the card (`QUEUE.md`).
Findings: singles (the data today); the candidate recall of today's sources (W9).

## 2026-11-27 · research-key · does the new key read releases and nothing else
Bar: done when a run on Modal reads the newest release's manifest with the key and is refused a write and another bucket.
Ran: `uvx modal run ml/research/v2-models/train/app.py::check` · app `bandpass-research` (ephemeral), CPU, under a minute.
Result: releases `v13`, `v14` listed; `v14`'s manifest read (332,423 fans, 36,930,639 edges, 2,057,548 albums, built
2026-11-27 09:07 UTC); a delete in the releases' bucket: AccessDenied; a list of `bandpass-archive`: AccessDenied.
Reading: the key is scoped as meant. Two things for the benchmark: the data is 65% more fans than the Mac's v18 that
FINDINGS quoted, and the bucket holds only two releases, so a pinned release has to be copied before it is swept.
Also set today: Modal's usage limit, $42.50 (the Starter plan's most).
Next: the benchmark; its first step is the pin.
Findings: the data line (the server's release against the Mac's).

## 2026-11-27 · sign-off · the plan and four decisions
Bar: none (decisions).
Result: the person signed off `PLAN.md` (D5). $100 a month on Modal with GPU (D1); the research key now (D2);
TensorBoard on Modal, no outside service (D6); a depth sample in the crawl, the change to be approved first (D4).
Next: the person makes the key and raises the limit (D2a); the benchmark is built meanwhile, tests first.
Findings: none.

## 2026-11-27 · design-review · the plan against the literature and a cold reader
Bar: done when every design choice in phase 3 either cites what supports it or is an experiment, and the experiment
order is final.
Ran: 18 web searches (summaries, no paper read in full); an independent reviewer given the files and no conclusions.
Result: `02-design-review.md` (15 points and what each changed); `PLAN.md` phase 2 (benchmark, training harness,
recorded signals) and phase 3 (experiments E0 to E9) rewritten.
Reading: the literature's weight is on the measuring, not the model: leakage through derived inputs, repeats
inflating gains, tuned simple baselines, seeds. Three changes follow from it that the first draft lacked: scenes and
codes built as of the cutoff, a mean-pooled baseline and a noise floor before any question, K moved after negatives.
Next: D1, D2, D5, D6; then the benchmark.
Findings: none (published work is not our finding; what we confirm on our data will be).

## 2026-11-27 · cg-spec · the towers and the target, after the person's feedback
Bar: none (design).
Ran: reading. `ml/dataset/build.py` lines 336 to 346 and 545 to 557 (the fold, the buyer counts); six web searches,
read as summaries.
Result: `PLAN.md` phase 3 revised. The fan tower is a set with purchase age as a feature, not a sequence; K fan
vectors, best dot product; the scene path as a collaborative semantic id; no mixture of experts in the CG. The target
is hidden carts, with one knob from random carts to the newest. Buyer counts are already post-fold.
Reading: the a-temporal framing removes the history-length skew of a date cut, and RHCB already matched the forward
order in round 1. The risk it leaves is context from after the hidden cart, which serving never has; the knob tests it.
Next: D5.
Findings: none.

## 2026-11-27 · scope · the person narrows the round
Bar: none (decisions).
Result: one list (For you, web and phone, the server's); Albums, Labels and Fans leave the web for everyone; New to me
becomes a filter; the random slot goes; the browser's graph stays. Two models: one new candidate generator and the
ranker we have. Albums only. No architecture search: one architecture, experiments on inputs, labels and negatives.
Reading: the round's bar is now one number, the ranker's recall@100 with and without the new source.
Next: D5, the sign-off of the architecture and the order of questions in `PLAN.md` phase 3.
Findings: none.

## 2026-11-27 · production-map · which model powers which feature
Bar: done when every recs surface names its model, where it runs and its code, read from the code.
Ran: reading only. `src/recommend/` (`learned.ts`, `model.ts`, `profile.ts`, `slice0.ts`, `likeRead.ts`),
`src/worker/recommend.ts`, `src/sync/lists.ts`, `server/like.mjs`, `ml/local/recs.py`, specs 014 to 021, tag `v2.4.0`.
Result: `01-production.md`. Two places run models (browser, server); both main lists are two-stage; the store's 2.4.0
has neither (`v2.4.0` holds no `learned.ts`).
Reading: a new model enters through the nightly ranker, as a candidate source or as features. Radio has no model.
Next: the jobs diagram and one traced example per surface.
Findings: the production sketch now names what the store carries.

## 2026-11-27 · setup · the log, the findings and the plan
Bar: none (no experiment).
Ran: reading only. `FINAL.md`, `lead/decay`, `lead/scenes`, `lead/slope`, `like/out/result.json`, the v18 manifest,
`ml/data/recs/model/eval.json`, `ml/service/nightly-server.sh`, `ml/local/recs.py`. Not re-read: `r0/` to `r3/`
syntheses in full (taken through `FINAL.md`).
Result: `../README.md`, `../FINDINGS.md`, `PLAN.md`.
Reading: round 1's conclusions are on a graph a sixth of today's and on order-blind models; the nightly ranker (W2) was
never part of it and is now the bar. Listens exist only for listed fans, so listening is a metric and a small personal
layer, not a pre-training target.
Next: phase 1, `01-production.md`. Four decisions wait on the person in `QUEUE.md`.
Findings: created.
