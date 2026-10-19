# r2-attack-pop notes

Direction: attack "ego-graph popularity (pop2) beats every ranker for the person; retire 012".

## Reading (2026-10-17)
- BRIEF.md, lib/*.py, r1 SYNTHESIS, structure mech.md / r2.py / critic2_person_cb.py, loop real012.py / critic2_real.py,
  supply rev.py (feed-mix universe), synthesis audit.md.
- r1 P3 (pop2 - 012 on 16 album carts since 2024, +4.70) ran on the 184704 snapshot; round 2's pin is 222218.

## Literature, and why it matters here
- Cañamares & Castells, SIGIR 2018, "Should I follow the crowd?": popularity's offline effectiveness depends on how
  discovery (exposure) relates to relevance. If the observed purchases are those the platform exposed, and the platform
  exposes what is popular, offline popularity looks good whether or not it helps discovery. This is exactly the
  person's case: purchases are organic labels under Bandcamp's feed (followed fans' purchases, followed bands' releases).
- Jadidinejad, Macdonald & Ounis, TOIS 2021 (arXiv 2104.08912), "The Simpson's paradox in the offline evaluation of
  recommendation systems": a small set of items heavily exposed by the deployed system confounds the comparison;
  stratify by exposure, and the order of systems can flip between strata. Our stratifier is not popularity but a direct
  exposure proxy from Bandcamp's own surfaces.
- Liang, Charlin, McInerney & Blei, WWW 2016 (ExpoMF): clicks = exposure x preference. Popularity models exposure.
- Steck, KDD 2010 / RecSys 2011: MNAR test sets favour popular items; popularity-stratified recall.

## Data facts found
- `walk:<person>` in the export holds 1,301 Bandcamp feed stories (fp 1,057 followed-fan purchases, nr 196 new
  releases, np 48 pre-orders), 2026-09-15..10-14, from 104 fans. Real exposure log for the one post-ship cart (10-08,
  43 purchases; 17 of them have a story). Pre-ship carts have no such log: proxy needed.
- Followed bands at the pin: 1,000, truncated at 2019-12-31 (synthesis-r1's follow job has landed live, but synthesis-r1
  is not drained, so I do not use it). Owned band/label before T counts as followed (purchase auto-follows the artist).
- Release dates: 61,187 keys from tralbum_details and band_details; 87.9% of 2021+ album targets have one.
- Page provenance at the pin: bg-round0-only 2,204 fans; R0 (round0-pages100, also in bg-round0) 1,000;
  synthesis-r0 1,291 (504 H14 picks + 787 off-world design); r0-replay 700.
- Listen origins are null on 490 of 497 plays; so plays cannot be split by surface.

## Population sizes (counts.py, flags only, before any ranker row)
- 2021+ pre-ship album carts: 55 carts, 1,004 targets. E (F90 or Bnew) 39.9%; unexposed 603 targets on 51 carts;
  U0 (no followed fan ever, band never followed/owned) 216 targets on 45 carts.
- 2024+: 16 carts, 326 targets; unexposed 160 on 15 carts; U0 39 on 14.

## What ran, and what happened
- served.py (D, E). D: everything ties at n = 219 engaged-free click albums; 159 of the 219 have a Bandcamp feed story
  before T, so the plays mostly measure Bandcamp's feed. E: on the 10-08 cart, 25 of 37 album targets had a feed story
  (all fp); proxy E agrees on 20 of 25 (sens 0.80) and 5 of 12 unexposed are flagged (spec 0.58).
- run.py full | K | K2: OOM-killed several times in the shared 7.75 GB box. Fixes: one as-of graph at a time
  (person_cases builds all 55 at once), and a float32 EASE (run_lib.ease32; top-200 identical to bl.EASE, max rel diff
  3e-6, check_ease32.py) for the last carts. Rows resumed per cart, so carts before the switch used bl.EASE.
- feedctl.py (addendum 1, F): pop2 - ctl|feed +0.58 [-0.15, +1.41]. F-replica fires.
- htpop2 (1/pi-weighted pop on K) is far worse than pop2 (-2.80 on all): the overlap-1 off-world stratum's
  1/pi = 320 swamps the counts. Unweighted in-sample counts are what work; design weights do not help ranking.
- Δfull - ΔK is about zero for every comparator: bg-round0's selection does not inflate pop2's margin. K loses power
  (MDE 2.2-2.5 against 1.5 on full), so pop2's lead over rp3/EASE is not shown on K.

## 2026-10-18 00:45 UTC, picking up after critique-1 (verdict weak)

Accepted, checked against my own files:
- F (fatal 1): ctl|feed equals pop2 on 14 of 55 carts; feed-only (no pop2 tie-break) loses to pop2 by +6.81 [+2.72,
  +12.59] (holm.py recompute). "The feed replica matches pop2" is withdrawn.
- R30 (fatal 2): all 59 pop2 hits are R30 targets; outside R30 pop2 loses to rp3 -0.95 [-1.72, -0.34] and EASE -1.22
  (both survive Holm). E's interaction within not-R30 is +0.97 [0.00, +2.09] (Holm 1.0). The follow-based exposure
  mechanism is not identified; what is identified is that pop2's whole margin is its 30-day window term.
- Specificity (major 3): the crosstab rows are E, so spec = 5/12 = 0.42 and U's purity on the 10-08 cart is 5/10. My
  0.58 was the false-positive rate. Corrected.
- AUC 2024+ (major 4), B (major 5): post hoc / undecided. holm.py: 120 cells, 42 survive Holm; the U 2024+ AUC cell
  survives (p < 1/4000) but stays post hoc on spent targets; B: Δfull - ΔK2 stays undecided.
- Direction 2 (major 8): attribution in team-draft already credits the arm that placed the item; withdrawn.
- Direction 1's forward kill criterion (major 7): left as written in the prereg; the direction is withdrawn instead.

New: addendum 2 (fan holdout H1-H3, the frozen pop2+rp3 / pop2+EASE blends, person blend diagnostic, Holm), hash
168fbcbc... in prereg.sha256, frozen copy prereg.addendum2.frozen.md, before any row.
- 00:51 fan.py started on crawl-20261018T004154 (holdout 1,924 of 2,000 done there; the live queue still has
  bg-round0 and synthesis-r1 jobs, nothing here waits on them). Fans with pages: uniform 1,572, R0 810, ooe 397;
  val 697, train 2,082.
- 01:02 person_mix.py started.
- 01:05 person_mix: mix|pop2+rp3 - pop2 -0.21 [-0.89, +0.45], - rp3 +0.99 [+0.30, +1.83] (55 carts).
- fan.py OOM-killed twice (exit 137): bl.EASE's V (core x fans, float64) and then my first LowEASE kept V^2 chunks.
  LowEASE now keeps only den for the one lambda; checked against bl.EASE on a 600-fan dual graph (top-200 identical,
  max rel diff 4e-6). Graphs: 8,957 to 9,422 fans, 131k to 219k albums, core 40k to 78k. 12 T, 4,027 s.
- 02:15 fan results (out_fan.txt). Cases: uniform val 1,388 (295 fans), train 4,218 (907); R0 val 967 (193); ooe val
  349 (64).
  H1 undecided on uniform val (pop2 - rp3 -0.21 [-0.71, +0.31], - EASE -0.02, - pop60 -0.16); on the train replication
  pop2 loses to rp3 -0.78 [-1.14, -0.43] and EASE -0.41; on ooe it loses (-0.76 [-1.45, -0.13] val). Ties on R0.
  H2: not-R30 pop2 - rp3 -0.55 [-0.80, -0.35] (mechanical: pop2's top 100 are all window items), R30 interaction +0.01
  [-1.62, +1.58] on uniform val: H2-mech not met. The N (release) interaction is large everywhere but ooe: +6.38
  [+3.87, +9.03] uniform val. pop2's value on fans is new releases; on everything else it loses ~1 point.
  H3: mix|pop2+rp3 undecided (val +0.32 [-0.02, +0.67], train +0.05). mix|pop2+ease H3-win: val +0.51 [+0.17, +0.89]
  (p 0.003), replicated on train +0.25 [+0.03, +0.47] (p 0.026). Two blends registered, so two chances; the val p
  survives x2.
  Transfer: Kendall tau person vs uniform holdout over {pop2, pop60, rp3, EASE, mix rp3} = -0.20 (val and train).
- 02:20 addendum 3 (new kill criteria, K-locked on the locked bucket at the final report), hash b4506845...
- 02:22 person_mix.py ease (K-person diagnostic for mix|pop2+ease) started.
- 02:50 person mix|pop2+ease (rows_mix2.parquet, log_mix2.txt): - pop2 -0.41 [-1.05, +0.20], - EASE +0.81 [+0.10,
  +1.63], micro 55 vs 59 vs 43 of 1,004. K-person does not fire (upper bound -> not below -1.0).
- report.md: the harness refuses report files from a subagent again; the revised report (with "Changes after review")
  is the structured output. Status: finished.
