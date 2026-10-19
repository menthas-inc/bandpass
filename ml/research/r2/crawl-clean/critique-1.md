# Critique 1 of r2-crawl-clean

Critic 1, 2026-10-17. 0 calls. Reruns are in `critic1/checks.py`; outputs are `critic1/{leak,tie,fan}.csv` and `*.log`.

## Verdict: weak (evidence 2/5, novelty 1/5)

census-v2 is a reasonable, cheap default. It is r1's census with the random fifth removed and no list calls. The authors
say themselves that its order is not distinguishable from today's frontier once the lists are held (E6: +0.10
[-0.37, +0.58]; E1: v2 - shipped-held +0.56 hits per 100 calls).

The evidence offered for the specific proposal does not hold up:
- 14,015 pages, 78% of them in the 5-9 band;
- stop at overlap 5;
- no random slot.

The replay curve does not cover the band the census would crawl. The breadth verdict rests on a coin-flip ranker
tiebreak. The off-world strata in E4 are labelled with future information. Every verdict is read on the person's 16
carts, which the brief's 2026-10-18 steer no longer allows to decide anything. The kill criteria cannot realistically
fire.

One finding goes the authors' way. My fan-task rerun shows that world breadth does pay on fans.

## What I checked and found

### 1. E1's curve says nothing about the proposed crawl (fatal for the evidence claim)

I recomputed census0's first 2,000 picks at each of the 9 quarterly origins (`checks.py head`).
- At every origin there are 3,236 to 5,561 fans with s_T >= 10. So the 500, 1,000 and 2,000-call budgets never reach the
  5-9 band.
- About 88% of the picks (1,753 to 1,769 of 2,000) are export-graph fans. Those fans are already paged today.

E1 therefore measures the head of the census, replayed from an empty crawl. The proposal is the tail: 10,951 unpaged
5-9 fans and 2,980 unpaged 10-19 fans. It starts after 5,000 or more pages already held. No offline number describes
the value per call of that tail against today's policy.

The headline "+3.58 [+1.26, +6.38] over shipped" also has another source. Shipped is charged 682 list calls for lists
that are already held. Held lists are worth +2.69 on their own (shipped-held - shipped). The report concedes this, but
the summary and the policy docstring still lead with +3.58.

### 2. The off-world strata in the clean universe are partly defined by the outcome (major)

The strata 1, 2-4 and 5+ are labelled by current shared. Current shared includes buyer memberships on items the person
acquired after T. A fan who bought the person's future target before T has a higher current shared. That same purchase
is what feeds pop60's count for the target.

Measured on the 16 pre-ship carts (`checks.py leak`):

| stratum | fan-cart admissions | s_T below the stratum label | pre-T buyers of the person's future items | target incidences | incidences from those buyers |
|---|---|---|---|---|---|
| off 5+ | 3,250 | 1,219 (37%) | 893 | 84 | 49 (58%) |
| off 2-4 | 5,805 | 1,306 | 721 | 126 | 57 (45%) |
| off 1 | 2,798 | 0 | 0 (structural) | 15 | 0 |

- 37% of E4's "off 5+" fans were below the census at T, and 58% of that stratum's target incidences come from fans
  selected on future overlap. E4's off 5+ value of "+0.37 per 100 pages" is therefore inflated.
- "off 1 = +0.00" is close to a construction artifact. A fan whose single share is a pre-T item cannot be a pre-T buyer of
  the person's future items, or its current shared would be 2.
- The authors invoke exactly this bias to discount runpy's E6 win (+1.41 [+0.34, +2.97]). They do not apply it to E4,
  where it supports their conclusion.
- E1 (as-of bands, post-stratified) and E5 (s_T >= 5 for every fan) are clean on this point. E4 is not, so "nothing below
  overlap 5 pays per page" from E4 is not evidence.

On quarterly origins, E4 itself has off 2-4 at +0.29 [+0.00, +0.74] per 100 pages, above the world step (-0.03). The
"stop at 5" claim is cart-only.

### 3. H27a passes only under the tiebreak winner (major)

On fan validation, pop w=60 scores 2.5928 and pop w=30 scores 2.5874 (e3-fan.csv). They differ by 0.005 points, and
idxmax picked w=60. I reran H27a with the authors' bootstrap (`checks.py tie`), world all - 200, carts:
- pop60: +1.45 [+0.23, +2.80] (reproduced);
- pop30: +1.31 [-0.38, +3.53];
- pop120: +0.98 [-0.14, +2.40].

Under the effectively co-named ranker, the registered kill ("includes zero under the named ranker") fires. On
quarters, pop30 gives -0.27 [-0.83, +0.22]. The micro difference is 13 against 7.8 pooled hits over 16 carts. "Breadth
moves the person's ranking" is not established.

### 4. Every verdict is read on the person (major)

BRIEF's 2026-10-18 steer is binding and supersedes item 2. Under it, the primary metric is a fan holdout of thousands of
carts. The person is diagnostic only: "A result that holds only on the person is not a result."

The prereg (18:44) predates the steer (BRIEF mtime 18:55), but every experiment from E1 on ran after it. The fan task is
used only to name the ranker. The `holdout` crawl (2,000 uniform buyers, logged pi) is not used. Nor are the 500
out-of-ego buyers.

I ran the missing test in its simplest form (`checks.py fan`). On R0 validation fans at T1 to T3 (422 fan-cases), I held
the case fans fixed and compared the other admissible world fans, 200 (20 hash subsets) against all:
- pop60: +0.56 [+0.30, +0.83];
- pop30: +0.66 [+0.37, +0.97];
- RP3: +0.56 [+0.32, +0.79];
- popall: +0.09 [-0.07, +0.24].

Breadth over world fans does pay on fans. That is the authors' strongest available evidence, and they did not run it.
It is still world-sample breadth (overlap >= 9), not the 5-9 tail, and not the uniform holdout.

### 5. The kill criteria cannot realistically fire (major)

- **The checkpoint lookahead rule.** It continues while the upper bound of the gain over a doubling is >= 0.5 R@100 points
  per 1,000 calls on 16 carts. E4's smallest non-structural per-page interval (off 2-4, carts) has an upper bound of 0.17
  per 100 pages, which is 1.7 per 1,000. That is above the bar even for a stratum the authors call worthless. Only a
  doubling with literally no hit change would stop the census.
- **The ranker in that rule was changed.** r1's amendment says "under the best co-purchase ranker". It now reads pop
  w=60, which is not a co-purchase ranker, and the change is not logged as a deviation.
- **The H23 kill is a conjunction.** It needs "B - base includes zero AND B - A below zero". On the exploration preview it
  already fires for popall (B - A -1.95 [-4.32, -0.12], B - base -0.33 [-1.03, +0.36]) and for RP3 (-1.68
  [-3.20, -0.32]; -0.50 [-1.32, +0.14]). Only pop60 escapes. In the preview, B's pooled hits are below A's: 13.7 against
  17.
- **E5 pin.** B - base = +0.47 [+0.01, +1.14] is "more fans help": A - base is +0.56. That is not evidence for the 5+
  population in particular.

### 6. Removing the only known-pi slot is the wrong trade (major)

The random stratum is dropped for 0.18 hits per 100 calls. That figure is a reach proxy on the person. The result is a
policy with pi = 0 below overlap 5, forever. The claim "nothing below 5 pays" then becomes unfalsifiable from its own
data, and the off-policy logging the brief asks for is lost.

"A separate design sample enqueued by the synthesis" is a promise, not part of the policy.

### 7. The density test (E6): the registered rule was overridden (minor)

The registered rule says "adopted". The authors decline to adopt it. On the substance they are right: one cell of 18,
1.7 micro hits, a reversal at 250 calls. But the prereg's decision rule was bad, and the override should be logged as
a deviation rather than argued in prose.

The noise is visible elsewhere in E6. census0's own R@100 falls from 2.77 at 250 calls to 2.45 at 500.

### 8. The contract (minor)

- **Location.** The brief: "Round 2 must fix the crawler and move it to `ml/policies/<name>/run.py`." It is still under
  `research/r2/crawl-clean/policy/`, and `ml/policies/` does not exist.
- **The checkpoint count.** `distinct` counts every fan with any first page in the snapshot, including the holdout's
  2,000 and other requesters' fans. The 10,000 checkpoint will fire at an unpredictable point, not after "about 3,050
  pages".
- **Each loop rescans every collectors body in the newest snapshot.** With no new snapshot, exclusions rest on
  `state.mine` alone. That is acceptable but undocumented.

## The leakage check

- **Global cutoff.** Edges are dated before T throughout: p100 by exact `purchased`, lists by `mod_date`, pop windows
  as-of. There is no month-floor leak on 100-item pages.
- **Buckets.** E3 and my fan rerun use val only. The locked bucket is untouched.
- **Self-exclusion.** The person is not a graph fan, and s_T uses only items held before T.
- **The leak found.** The clean universe's off-world stratum labels and sampling frames depend on current overlap, which
  includes the person's post-T items. See section 2: E4 is affected, E5 is not, and E6 is affected, as the authors note.
- **E1's estimator.** It is design-sound within cells. The P:none fallback (6,034 high-current-overlap fans valued by
  other cells' band means) probably understates their y, but it carries 1 to 6% of the estimate.

## Tests demanded

1. **Replay the operating range.** Give E1 a start state with the export graph and every currently paged fan already
   fetched, at budgets of 2,000 to 14,000. Compare census-v2 with shipped-held, a uniform-over-s>=2 rule and a
   1-in-20-random variant on that tail.
2. **Rerun E4's stratum steps with strata by s_T at each origin.** Weight by the cell's pi, or restrict to cells whose
   label equals the as-of band.
3. **Run H27a and E5 on the fan holdout** as the primary:
   - the round0 hash sample, designval off-world, out-of-ego and the new holdout, pi-weighted;
   - the uniform and out-of-ego strata reported apart;
   - case fans fixed, graph breadth varied.
   Report the person beside it, labelled as exposure-confounded.
4. **Report H27a under pop30, pop60 and pop120 together.** Name the ranker by a rule that is robust to ties: the
   simplest of the configurations within one SE.
5. **Replace the checkpoint rule with a decisive one.** Stop at a doubling unless the lower bound of the fan-holdout gain
   per 1,000 calls exceeds the cost-weighted bar. Fix the ranker in the rule to what r1 registered, or log the change.
6. **Keep a 1-in-20 Bernoulli slot below overlap 5 in the policy itself**, with pi logged, or show that the synthesis's
   design sample is enqueued and recurring.
7. **Move the policy to `ml/policies/census-v2/run.py`** and count the checkpoint over this policy's own fetches.

## What would change my mind

Two results together:
- on the fan holdout (pi-weighted, thousands of carts), a replay starting from today's paged set that shows census-v2's
  5-9 tail adding R@100 per call with a lower bound above zero, and beating shipped-held and a random-slot variant at
  equal calls;
- an s_T-labelled E4 that still shows below-5 pages at zero while 5-9 pages are positive.

Under those I would rate this promising to strong. It is cheap to run (about 14,000 calls, a few hours of queue).
