# r2-attack-pop pre-registration

Written 2026-10-17 before any ranker row of the tests below was computed. Only exposure-flag counts (counts.py) were
seen. Pin `crawl-20261017T222218`, 0 crawl calls. Album unit. Carts = `ek.cart_origins(W, since="2021-01-01")`,
pre-ship only, each predicted from the as-of graph before it. The 2024+ subset is reported beside it (spent targets).

Frozen rankers (no tuning here; configurations from round 1): `pop2|w=30,g=0.5` (structure, frozen on fans);
`pop|w=60`; `rp3|a=0.5,b=0` (loop arm); `ease|l=3000` (supply); `012` port (l2=0.01, steps=120); `ctl|own`;
`ctl|random`. Comparators X = {rp3, ease, 012, own}. "Best other" = the X with the largest mean on the stratum.

Intervals: cart-level bootstrap of per-cart means (4,000 resamples, seed 0) primary; micro hits with discordant
counts beside. "Above zero" means lower bound > 0. MDE = 2.8 x bootstrap SE. No multiplicity correction: 4
comparators x 4 tests; every claim is labelled with the count.

## A. Exposure confounding (the first test)
Exposure at cart origin T (exposure.py): F90 = a fan the person followed before T has a dated edge (buyer-list
mod_date or page purchase) to the album in [T-90d, T); Bnew = the album's band or label was followed (dated) or owned
before T and the album was released in [T-90d, T+30d). E = F90 or Bnew. U = not E (603 targets, 51 carts).
U0 = no followed fan ever had it before T and band/label never followed or owned (216 targets, 45 carts), secondary.
Per cart, R@100 over the stratum's targets only; ranking over the full candidate set.
- A-lose: pop2 - X on U has upper bound < 0 for some X  ->  "pop loses on unexposed targets" (the attack wins there).
- A-kill (the attack dies): pop2 - X on U has lower bound > 0 for every X in {rp3, ease, 012}.
- Otherwise: undecided; MDE reported.
- A-int: per cart with both strata, (pop2 - X on E) - (pop2 - X on U). Above zero -> pop's margin is concentrated on
  items Bandcamp was already pushing. Reported for each X.

## B. Selection: graphs without bg-round0
- K: 100-item pages of fans fetched by round0-pages100, r0-replay or synthesis-r0's off-world design only (no
  bg-round0-only fans, no H14 picks, no 20-item export pages); buyer lists kept. Non-strict (its selection is by
  design, not by an overlap threshold; strict would drop the off-world 1 and 2-4 strata). Plus `htpop2`, pop2 with each
  fan weighted 1/pi (R0 1000/5001; off-world strata from design-r0.csv; r0-replay fans weight 1).
- K2: the full pin with bg-round0-only fans' 100-item pages removed (they fall back to their 20-item page). Strict.
- B-lose: pop2 - X upper bound < 0 for some X on K or K2.
- B-kill: pop2 - X lower bound > 0 for every X in {rp3, ease, 012} on K2 and on K.
- B-artefact: pop2 - best other includes zero on K or K2, and (Δ_full - Δ_K2), paired by cart, is above zero.
  Δ_full is from A's full strict run.

## C. Order within the universe
Per cart, mean evaluate() AUC (tie_seed=0) over in-universe targets, full strict graph, all targets and U.
- C-lose: X - pop2 lower bound > 0 for some X  ->  pop loses on order.
- C-kill: pop2 - X lower bound > 0 for every X in {rp3, ease, 012}.
Also within the 012 port's scored pool (structure's pool AUC), reported.

## D. The served 012.1 list against plays
T = recommend:result generatedAt (2026-10-15 18:19 UTC); the pin's as-of graph at T, non-strict (as real012.py).
Clicks: albums played >= 30 s before T, not owned at T, minus the pass's engaged items (critic 2). Lists of 193
(the served length): served 012.1, pop2, pop|w=60, pop60m, rp3. Hits@40, @100, @193; difference served - pop2 with a
bootstrap over click albums (4,000).
- D-lose: served - pop2 hits@193 lower bound > 0  ->  pop2 loses to the served ranker on real plays.
- D-kill: pop2 - served lower bound > 0.
- Otherwise undecided at that n. Secondary: clicks also minus albums in Bandcamp feed stories (walk) dated before T.

## E. Post-ship cart with logged exposure (descriptive)
The 2026-10-08 cart. Observed exposure: a feed story (walk) for the album dated before the cart. Reported: the
proxy E against observed exposure (confusion), and pop2 - X on story-unexposed targets with a target bootstrap. One
cart, possibly caused by Bandpass: never decisive.

## Addendum 1, written after D and E were read (served.py) and before any row of A, B, C or F was read

Read so far: D (all ties at n = 219 engaged-free clicks; 159 of them are albums with a Bandcamp feed story) and E (on
the 10-08 cart, 25 of 37 targets had a followed-fan feed story before the cart; all 4 of pop2's top-100 hits were
story-exposed). That suggests a control the prereg lacked:

F. `ctl|feed`, a replica of Bandcamp's followed-fan feed as a ranker, legal at T: log(1 + the number of fans the
person followed before T with an edge to the album in G in [T-90d, T)) + 0.01 x pop2 / max(pop2) (popularity only
breaks ties). Full strict graph, the 55 carts since 2021, R@100, cart-level interval, frozen (no tuning).
- F-replica: pop2 - ctl|feed includes zero or is below zero  ->  "on the person, ego popularity is not shown to add
  anything over a replica of Bandcamp's own feed"; the retire-012 swap would serve what Bandcamp already shows.
- F-adds: pop2 - ctl|feed lower bound > 0.
- Also reported on U (where ctl|feed is near zero by construction, so it only says where pop2's hits are).

## Addendum 2, 2026-10-18 00:50 UTC, after critique-1 and before any row of the tests below

Read before writing this: critique-1 and its outputs (critic1_out.txt: R30 and N placebo strata on the person, feed-only
F). No fan-holdout row and no blend row exists yet. The original kill criteria above stay as written; directions that do
not survive are withdrawn, not re-scored under new rules.

Fan holdout (the 2026-10-18 steer). Snapshot `crawl-20261018T004154` (exploration; holdout crawl 1,924 of 2,000 done
there, plus the pin's 76). Album unit, `ek.as_of(W, T, "album")` non-strict (the fan-task default; strictness is a
person-selection rule), monthly T 2025-10-01 .. 2026-09-01, horizon 30 days. A case = a fan with >= 3 history albums
before T on its 100-item page and >= 1 new album in [T, T+30d), the person's albums excluded. Strata reported
separately: uniform (holdout-2026-10-18.csv), R0 (round0-pages100), ooe (ego-out-design.csv, weighted 1/pi within the
stratum). Bucket val is primary; train is a replication (no ranker here is trained, so train fans are a fair second
sample); locked untouched. Metric R@100 per case; intervals: bootstrap over fans (4,000, seed 0), cases of one fan kept
together. Frozen rankers: pop2|w=30,g=0.5; pop|w=60; rp3|a=0.5,b=0; EASE l=3000 (bl.EASE, evaluated fans' rows dropped);
ctl|random. Target strata: R30 = some fan in G has an edge to the target in [T-30d, T) (pop2's window term); N = release
date in [T-90d, T+30d). The follow-based E of test A is not computable on fans (no follow lists): not tested there.

- H1 (pop2 on fans): pop2 - X on uniform val. H1-pop: lower bound > 0 for every X in {rp3, ease, pop|w=60}.
  H1-lose: upper bound < 0 for some X. Otherwise undecided.
- H2 (the window mechanism on fans): pop2 - X (X in {rp3, ease}) on R30 and on not-R30 targets, and the interaction
  (in - out, per fan with both). H2-mech: interaction lower bound > 0 and pop2 - X on not-R30 upper bound <= 0.
  H2-person-only: not-R30 pop2 - X lower bound > 0 (pop2 does not depend on its window on fans). Same for N, reported.
- H3 (the new direction, a frozen blend): mix = SU.merge([order(pop2), order(rp3)]) (alternate, skip repeats), and
  mixE = the same with EASE. Best parent = the larger of pop2 and rp3 (EASE for mixE) on the stratum.
  H3-win: mix - best parent lower bound > 0 on uniform val. H3-kill: mix - best parent point estimate <= 0 on uniform
  val. Otherwise undecided; then the train replication decides by the same rule. Reported on R0 and ooe beside it.
- Person (diagnostic, exposure-confounded): mix on the 55 pre-ship carts since 2021, strict, R@100, cart bootstrap.
  Reported only; it never decides.
- Holm: the person tables (A, B, C, F, the R30/N cells) are restated with Holm-adjusted p-values (two-sided bootstrap
  p, 4,000 resamples) over every cell reported; a claim stands only if Holm p < 0.05.

## Addendum 3, 2026-10-18 02:20 UTC, after H1-H3 were read: kill criteria for the next round (new, not moved)

The original directions 1 and 2 are withdrawn (see report.md, "Changes after review"); their kill criteria above stay
as written and are not re-scored. One new direction, "ship pop2 only inside an interleave with EASE", gets these:
- K-locked (decisive, 0 calls): in the final report, on the locked bucket's uniform-holdout fans, the same protocol as
  fan.py (snapshot of that round, monthly T over the last 12 months, horizon 30 days, R@100, fan bootstrap):
  mix|pop2+ease - EASE lower bound <= 0, or mix|pop2+ease - pop2 lower bound <= 0  ->  the direction is dead.
- K-ooe: on the out-of-ego stratum (val + train pooled, 1/pi weights), mix|pop2+ease - EASE upper bound < 0 -> the blend
  is not shipped to fans outside the ego graph's taste (it would be a pop2 tax there).
- K-person (diagnostic, never alone): on the person's 55 carts, mix|pop2+ease - pop2 upper bound < -1.0 point -> say so
  beside the holdout verdict; it does not decide.
No mixing share, window or lambda is tuned before K-locked; a tuned variant is a different hypothesis with its own
registration.
