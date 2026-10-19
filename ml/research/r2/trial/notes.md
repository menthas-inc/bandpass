# r2-trial notes

Round 2, direction "The online trial, made runnable". Pin: data/snapshots/crawl-20261017T222218.db. Export
bandpass-export-2026-10-17.json. 0 crawl calls planned. The user's relayed request: launch the research if it does not
depend on the current data collection step. It does not: every input is the export, the pin and the extension's code.

## Read first (2026-10-17 18:3x)
- BRIEF.md, r0/SYNTHESIS.md (skimmed), r1/SYNTHESIS.md, lib/{bpdata,evalkit,baselines}.py.
- r1/loop: prereg (amendments 1-2), notes, critique-2, seq3.py (+log), critic2_{seq,real,days}.py, real012.py, anchor.py.
- r1/person: lag.py, critic2/lagpair.py, critique-2 (D1 sections).
- Extension: src/recommend/metrics.ts (MODEL_VERSION 012.1, origin "albums@012.1"), src/recommend/wiring.ts (Build on
  press, and on opening the recs tab when the stored result is older than 30 min), src/worker/recommend.ts (one
  `recommend:result:<fan>` record, overwritten per Build: no history), src/worker/player.ts (origin on ticks and seen).
- pop-ship (r2) had only explore.py and an empty parity/ when the prereg was frozen: the popularity arm is pop60m.

## Facts from the code that matter for the trial and D1
- A Build retrains with a fresh held-out sample: the served 012.1 list changes at every Build. The draft must be seeded
  per page view and logged with the Build it drew from, or no credit can be traced.
- The result record keeps only the latest Build. The gap from the last Build to a cart is unrecoverable today.
- Because the tab rebuilds when opened after 30 min, the Build-to-cart gap equals the time since the person last opened
  the recs tab. A cart made after a recs session the same day has a gap under a day; a cart made outside Bandpass weeks
  after the last recs visit has a gap of weeks. The log settles which happens.

## Literature (why it matters here)
- Radlinski, Kurup, Joachims 2008 (CIKM): team-draft interleaving. Fair under clicks that ignore the rankers.
- Schuth, Sietsma, Whiteson, Lefortier, de Rijke 2014 (CIKM), "Multileaved comparisons for fast online evaluation":
  team-draft multileaving (TDM), the design amendment 2 adopted.
- Hofmann, Whiteson, de Rijke 2011 (CIKM) and 2013 (TOIS), "Fidelity, soundness, and efficiency of interleaved comparison
  methods": existing interleaving methods are sound but none has fidelity; TDI can infer a preference that the rankers'
  quality does not support, in particular when the lists share documents. Motivates the real-list null.
- Radlinski & Craswell 2013 (WSDM), optimized interleaving: construct lists so that random clicks give no preference.
- Oosterhuis & de Rijke 2017 (CIKM), "Sensitive and scalable online evaluation with theoretical guarantees" (PPM):
  TDM inherits TDI's lack of fidelity; their counterexample (rankers 2 and 3 identical, ranker 1 different, position-biased
  clicks) biases the comparison against the odd ranker out. That is our case: rp3 and pop60m share 90 (pin) to 148 (ext)
  of their top 200, and 012.1 is the odd one out. PPM scores document pairs with inverse-propensity weights.
- Chapelle, Joachims, Radlinski, Yue 2012 (TOIS): interleaving sensitivity; binomial per-query tests.
- Brost, Cox, Seldin, Lioma 2017 (SIGIR): TDM degrades with many rankers; not our scale (3).
- Good 2005 / Ernst 2004: permutation (sign-flip) tests, exact under symmetric exchangeability: the test's validity holds
  only if the instrument's expected D_d is 0 under the null. The real-list null checks exactly that premise.

## Inputs seen before the prereg (descriptive, lists.py)
- T = 2026-10-15 18:19 UTC (the stored Build). Served 012.1: 188 unowned albums.
- Top-200 overlaps. pin: 012.1&pop60m 19, 012.1&rp3 15, pop60m&rp3 90. ext (the extension's own graph): 20, 21, 148.
- Sessions at 6 h gaps: 5, credited albums (>= 30 s, distinct) 128, 72, 31, 97, 6. Same count as UTC days; the 10-07
  late-night block merges into 10-08.
- Origin-tagged 012.1 plays sit at served positions 36 to 63; albums first played from 10-14 sit at 3 to 187 in the
  served list. The person scrolls past the first page; depth 60 is the primary examination depth, 20 and 200 beside it.

## Prereg frozen
- 2026-10-17T22:43:45Z prereg.md sha256 ad4d7a3dfe1b5b86..., before nullsim.py/power.py exist.

## Run log
- 18:44 smoke (300 reps, ext 3team, K 60): N0 balanced; N1 type I 0-1 = 0.51. First launch of the six runs failed
  (zsh does not split "$a"); relaunched 18:47 with ${=a} and OMP_NUM_THREADS=2. Host load 67 -> 470 from other agents.
- 19:05 ext and pin 2team done; ext 3team per-click done (N1 K60 h1: 0-1 type I 0.456, drift +0.109 per credit, so
  draft-per-session vs per-click does not matter: the bias is in expectation).
- Pin 2team fails under N2 at K = 200 (0.43-0.85) and K = 60 h 0.25 (0.083), while ext 2team passes its primary cells.
  Reason: a two-team draft of K shows each list's top ~K/2 (depth 105 of 200). N2 equalises the lists' top-K click
  counts, but on the pin the 012.1 clicks sit deeper than pop60m's. The interleave measures quality at the depth each
  team fills, not at K. Exploratory, not in the prereg: `eqown`, the same nulls equalised at K / teams. Launched 19:10.
- 19:20 amendment 1 appended to prereg (H1 killed 108/108; pairs fails 12/108 on P1; two-team ext passes 0/36,
  pin fails at K 200 under N2; q_min = 1; top-60 credit window; final look uncapped; 30-credit session cap).
- 19:40 power_2team_final999_cap30: P(replace | 0.40), 8 weeks: logged 0.978/0.962/0.872 (h 1/0.5/0.25); BRIEF pace
  0.807/0.498/0.224; 16 weeks BRIEF 0.990/0.858/0.532. Null 0.007-0.017.
- report.md was refused by the subagent harness (as in round 1); the report is the structured output.

## Failed or not done
- The real-list power alternative's bisection used placed relevance mass: realised shares 0.42-0.43, not 0.40.
- The two-team null was not re-simulated with the uncapped final look at 12 and 16 weeks (drift at window 60 is -0.005 to 0).
- No click model can be checked against real data until the A/A runs; the A/A cannot test fidelity (both teams identical).

## Round 2, review 1 (critique-1.md), picked up 2026-10-17 19:38
- Correction: learned.ts splits by a fixed hash (learned.ts:10, 176-183). A Build is deterministic given the graph and
  now; lists change between Builds because the graph grows. "Fresh held-out sample per Build" above was wrong.
- Amendment 2 appended to prereg.md at 19:41 EDT before rev1 code: kappa-10 go/no-go, weighted statistic rule,
  per-Build seed and merged units, window-100 rule, arm = holdout winner, Build reruns; new tests H4 to H7.
  sha256 (whole file, amendments 1 and 2 included) 920c2f30fd7fbdfa...
- 19:5x builds.py (H7): importing lists.py re-dumped lists.pkl; contents verified equal key by key to the backup
  (bytes differ by set order), original bytes restored. Port012(served) at T shares 11 of the served top 60 (27 of
  200): below the frozen bar of 30, so H7 is NOT informative. The ext graph as of T-7d gives a 97-item list and as of
  T-14d and T-28d nothing at all: the export's pages are dated by fetch time, all within the last two weeks. Past
  Builds cannot be reconstructed from the export; only the Build log can supply them (amendment 2, item 6).
- 20:1x results (2,000 reps; bound + 2 SE = 0.0597):
  - Go figure, kappa 10, unweighted, P(replace | 0.40) 8/12/16 wk: logged h 1 0.572/0.784/0.901, h 0.5
    0.527/0.736/0.858, h 0.25 0.461/0.653/0.801; BRIEF h 1 0.406/0.616/0.753, h 0.5 0.290/0.455/0.596, h 0.25
    0.192/0.302/0.418. Null one-sided 0.015-0.024.
  - Weighted w(n) = 1/(1+(n-1)/11): logged h 0.5 8 wk 0.576 vs 0.527, +0.049 > 0.03, so by item 2 the weighted
    statistic replaces the unweighted one. Weighted: logged 0.613/0.815/0.926, 0.576/0.774/0.889, 0.502/0.700/0.843;
    BRIEF 0.451/0.650/0.787, 0.330/0.499/0.637, 0.228/0.340/0.439. Null 0.015-0.028.
  - kappa 3 (sensitivity): logged h 0.5 0.236/0.373/0.494; BRIEF h 0.5 0.176/0.288/0.369.
  - Window 100 (cap 50), kappa 10 unweighted: about the same as window 60 (logged h 0.5 0.535/0.742/0.862).
  - H4 KILLED: ext K 100 N2 0.110/0.123/0.215 (h 1/0.5/0.25); pin 0.096/0.126/0.205. N1 0.039-0.045. eqown passes
    (ext max 0.042, pin 0.044). Widening to 100 is not available: p_deep > 0.3 in the A/A means no-go.
  - H5 KILLED: 012.1 vs rp3, ext K 60 N2 0.095/0.122/0.153; K 100 N1 0.0625, N2 0.104-0.189; pin K 60 N2 0.065-0.114.
    An album-level rp3 arm is not eligible.
  - H6 PASSES: ext K 60 uncapped final, 84 d max 0.035, 112 d max 0.039 (0 of 12 cells over).
  - H7 not informative (port shares 11 of 60). Descriptive: port list at T (1 of 200 shared with pop60m) N2 h 0.25
    0.082; port at T-7d (86 of 97 shared with pop60m) passes, max 0.0525.
  - Mechanism, one line: N2 equalises click-set counts at K, the two-team draft shows each list's top K/2; the
    only pair and depth where the two agree is pop60m at K 60 on ext. The instrument validly decides top-K/2 quality
    (eqown passes everywhere) and nothing else.
  - p_deep on the only data (6 origin plays): positions 36, 47, 55, 63, 63, 63, so 3 of 6 deeper than 60 = 0.5.
- All rev1 runs finished (rev1_done.flag). report.md refused again by the subagent harness; the revised report,
  with its "Changes after review" section, is the structured output.
- Direction 1 changed: from "the trial, gated by an A/A" to "the A/A decides whether any trial is runnable";
  conviction 0.6 -> 0.25. Direction 2 unchanged, rationale corrected (fixed-hash split; past Builds unrecoverable).
- Not done: kappa is assumed, not measured; no band-level graph arm simulated (synthesis 2 has not picked one);
  AC-7 fixture test unwritten (no interleave code exists); credit is still plays, not kept music.
