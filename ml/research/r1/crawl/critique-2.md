# r1-crawl, critique 2 (second review)

Verdict: **weak**. Evidence 2/5, novelty 2/5.

The revision is honest. H20 is conceded, the co-purchase rankers and density curves were run, the post-hoc rules are
admitted, and amendment 4 (16:53:26) predates breadth2.py (16:53:54) and every r2 output. But both of Direction 1's
headline gains fail cheap reruns on data already held, for the same reason. The as-of evaluation values a fan by how
far back its page reaches before T. It does not value it as another fan or as a bigger page. Direction 2's replay is
of a different rule from the one run.py would run.

Scripts and outputs: `critic2/` (depth_asof, breadth_popall, breadth_decomp, breadth_ws; .py, .csv, .md). All runs:
0 calls, pinned 184704, strict, pre-ship, album, 9 origins, origin-level 95% (two-level over 20 subsets where noted).

## New fatal flaw: H22's depth gain is an evaluation artifact

H22 compares the 100-item page cut at T with the export's 20-item page cut at T. The export page holds the 20 newest
items of 2026, so for a 2024 origin it is nearly empty before T. A 20-item page fetched at T would hold the 20 newest
items *before T*. Rerun with that arm ("20T", the 20 newest pre-T items of each fan's 100-item page), same 980 fans:

| ranker | 100 | 20T | 20x (H22's arm) | 100 - 20T | 100 - 20x (H22) |
|---|---|---|---|---|---|
| pop60 | 1.32 | 2.01 | 1.82 | -0.69 [-2.08, +0.00] | -0.51 |
| popall | 2.61 | 1.89 | 0.79 | +0.71 [-0.67, +2.10] | +1.82 |
| rp3 | 2.25 | 2.60 | 0.88 | -0.35 [-2.30, +0.90] | +1.38 |
| ease | 2.08 | 3.66 | 0.61 | **-1.58 [-3.86, +0.46]** | +1.47 (H22's pass) |

The EASE "pass" reverses sign against the production-equivalent page. "Full first pages help" is refuted as a ranking
claim. The decision it backs (keep 100-item pages) is the shipped state, so nothing is lost, but it is not evidence.
The author named this confound and still reported H22 as passing. Exploratory: the 20 newest pre-T items rank at
least as well as 100 under every co-purchase ranker. That points to a time-decay effect, not a crawl effect.

## New major: H21's breadth gain lives in the 980 world-sample pages

H21's universe mixes 980 fans with 100-item pages and 4,021 with export 20-item pages, which are mostly after T.
Decomposition (`breadth_decomp`):

| cell | pop60 | popall | rp3 | rp3 hits |
|---|---|---|---|---|
| all 5,001 (H21 full) | 2.65 | 1.81 | 3.11 | 12 |
| the 980 world-sample fans alone | 1.32 | 2.61 | 2.25 | 11 |
| the 4,021 fans' 20-item pages only | 0.79 | 1.61 | 1.61 | 7 |

The other 4,021 fans add **one** RP3 hit (+0.85 [+0.00, +2.56] in R@100, through per-origin weighting). A random 1k
subset holds about 196 world-sample fans. So H21's "1k -> 5k" is in effect "about 200 -> 980 fans with deep pages",
and the per-1,000-calls rate is wrong by about a factor of 4. Clean curve, all fans with 100-item pages
(`breadth_ws`, 20 hash subsets):

| ranker | 200 | 400 | 700 | 980 | gain 200 -> 980, two-level 95% |
|---|---|---|---|---|---|
| pop60 | 0.79 | 1.00 | 1.27 | 1.32 | +0.53 [-0.22, +1.45] |
| popall | 1.05 | 1.37 | 2.02 | 2.61 | **+1.55 [+0.37, +2.95]** |
| rp3 | 1.12 | 1.72 | 2.17 | 2.25 | +1.14 [-0.26, +2.70] |
| ease | 1.13 | 1.50 | 1.82 | 2.08 | +0.96 [-0.11, +2.18] |

On a clean universe, breadth pays under all-time popularity and not under RP3 or EASE. This is exploratory and was not
preregistered. It supports the author's mechanism (counts) and contradicts the operational rule "judge under RP3 or
EASE, never pop60". It also undoes the mechanism argument. On H21's own universe, all-time popularity gains only
+0.77 [-0.15, +1.90] (`breadth_popall`), so H21's RP3 gain was not "the count effect any counter sees" either. The
shuffle null (fan- and item-degree preserved) is a degree-weighted popularity, not plain counting. Real minus shuffled
is +1.00 [+0.00, +2.71], which is undetermined.

## New major: the kill rule for Direction 1 is loose and the ranker untuned

"Best co-purchase ranker" at each checkpoint takes the maximum of two upper bounds. RP3's alpha alone moves the 1k -> 5k
gain from +1.86 (alpha 0.5) to +2.54 [+1.01, +4.19] (alpha 1). Beta 0.5 gives +1.81. RP3 is untuned (standard item 4),
so the continuation rule has a free knob. Name the ranker and its parameters now, tuned on the fan-task validation
bucket, never on the person. All-time popularity beats pop60, RP3 and EASE at 980 clean fans, so it must be in the set.

## New major: H24 is not the replay of run.py

- **Different rule.** replay_cr orders the census by s_T descending and runs a 150-list phase. run.py orders by bands
  of current shared with hash order inside a band, reads no lists, and uses all ~3,280 held lists. Its p = 0.01, where
  the replay uses 0.2. The contract's curve must be of the policy that runs.
- **The gain over shipped is lists150's.** census-random is lists150 with one slot in five replaced by a random draw
  below 5. Its +1.30 over shipped at 1,000 calls is the shared list phase. Its page order loses -1.23 [-2.18, -0.42]
  to lists150's, which is about **half** of lists150's +2.53, not "a third". The 2,000-call figure is also half.
- **No identifiability alternative was weighed.** The world sample and the 800 off-world design pages already give
  known-pi samples below the census. A 1-in-20 random slot, or none, was not replayed.

## New major (bug): the random stratum silently stops

In run.py, `round` advances only when `len(picks) < room`, that is when the census is also exhausted. At p = 0.01
over about 100k buyers below 5, round 0's sample is about 1,000 fans. After about 5,000 pages the random slots fall
through to the census, and the stratum is gone for the rest of the 7,500-page plan. The proposal assumes about 1,500
random pages. A minor bug as well: `st["paged"]` excludes every page the policy ever fetched, so the docstring's
30-day census refresh never happens. The inclusion log omits the rank that the contract asks for.

## Other

- H25 rejects the density reward on a universe of 20-item export pages, where R@100 is 0.1-1.1% and the ceiling 1-10%:
  the same truncation artifact. The test could not have adopted anything. Its own exploratory row
  (density-greedy - census-random, pop60 +0.73 [+0.11, +1.42]) favours density over the proposed policy, and
  census-random fails the same R@100 test against shipped (-0.46). Steer 1 is answered in form; the answer is
  "untested", not "rejected".
- In H25, census-random runs out at about 890 pages, so its 2,000-call rows are not at equal budget.
- Micro effect sizes stay at single-digit hits of 326 everywhere.

## Earlier issues, ruled

| # | issue | resolved | why |
|---|---|---|---|
| F1 | H20 breadth anchor | yes | Conceded and killed. Amendment 4 is new hypotheses, not a looser retest. |
| M1 | "only adding a fan"; the 0.5/1,000 transfer | yes | The rate is withdrawn and composition conceded. H23 is honestly undecided. |
| M2 | pop60-only conclusions | yes | RP3 and EASE were run. Their gains fail the reruns above (new issues). |
| M3 | depth null without a paired interval | yes (as raised) | It is paired now, but against the wrong counterfactual (new fatal). |
| M4 | census by current shared leaks at checkpoints | yes | Bands plus hash within a band. Current >= s_T, so a completed band read at s_T >= its lower edge is selection-consistent. |
| M5 | Steer 1 unanswered | yes | H25 run. Its power is near zero (see Other). |
| M6 | no replay curve | no | H24 replays a different rule from run.py, and its gain is lists150's. |
| M7 | per-draw pi | yes | Bernoulli per round in the design. Implementation bug noted above. |
| M8 | post-hoc rules | yes | Conceded. The lookahead applies to future checkpoints only. |
| M9 | small-N fragility | yes | LOO and micro added. Still 9 origins. |

## On "launch what does not depend on data collection"

The author is right that H14 on complete picks and the 10k checkpoint wait on bg-round0's queue. Three things need 0
calls and no new data, and should run before run.py is started:

1. Replay run.py's actual order on designval's open population at 500, 1,000 and 2,000 calls, against shipped, against
   lists150's page order and against census with no random stratum: bands, hash within a band, all lists held, no list
   phase, p and the random share as deployed.
2. Fix the round bug and log the rank.
3. Rerun H25 on the world sample's 100-item pages, or on 194849's 100-item pages, so the density test has power.
