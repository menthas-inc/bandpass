# r3-density notes

Direction: elasticity of the graph rankers' gain over popularity per unit of density; replay of ring v0 against
alternatives; background crawler v1; depth (second pages) vs fan-out (new fans' first pages).

## Reading (2026-10-18)

- BRIEF.md, r2/SYNTHESIS.md, r2/LEAD-REVIEW.md (binding), lib/*.py, r2/synthesis/rescore.py, policies/ring/run.py,
  policies/design-v3/run.py, PINS.md.
- **Trap in the shared harness.** `lib/evalkit.as_of` keeps buyer-list edges only for the person's items, and
  `admissible` keeps only fans that a list of the person's items names. Ring v0's 17.5k lists are of *other* releases,
  and its 17.5k pages are of fans recurring across those lists. If many ring fans are not on a list of the person's
  items, the shared RH graph never sees them: the crawl buys density the evaluation throws away. Checked below.
- **Trap 2.** `r2/synthesis/rescore.py` `world()` loads `out/W.pkl` if it exists, and that pickle is from the round-2
  pin (written 00:25). Run with BP_PIN on the new pin, it silently scores the old world. Flag to the lead; I build my
  own edge tables (extract.py) instead.

## Literature, and why it matters here

- Adomavicius & Zhang 2012 (ACM TMIS, "Impact of data characteristics on recommender systems performance"):
  subsample a rating matrix to vary its characteristics, regress accuracy on them. Density, shape and the Gini of item
  popularity explain most of the variance. That is the design of my nested-subsample test: vary density by nested fan
  samples, regress the *paired gain over popularity* rather than the level.
- Deldjoo, Bellogin & Di Noia 2021 (IP&M, "Explaining recommender systems fairness and accuracy through the lens of
  data characteristics"): the same regression explains up to 90% of accuracy variation for classical CF. The
  characteristics they find most explanatory include density and the popularity concentration, which suggests
  reporting the share of degree-1 items and the Gini next to the k-core.
- Poudel & Bikdash (BDMA 2022): accuracy loss of SVD-CF under user/item subsampling; loss is roughly log-linear in
  the number of users kept. Prior for my functional form: delta vs log(fans).
- Leskovec & Faloutsos 2006 ("Sampling from large graphs") and Gjoka et al. 2010 ("Walking in Facebook"): snowball
  and BFS-style crawls over-sample high-degree nodes and densify faster than random-node samples, at the price of
  bias toward the hub. That is the person's "does density pull toward the popular centre?" question; measure the
  popularity of what each policy adds.
- Laishram, Erdem Sariyuce et al. 2018/2019 ("Core discovery in hidden graphs", DKE): k-core detection when each
  edge probe costs a query; greedy probing of nodes with the highest known degree bound wins. Our "probe" is a
  page or a list (a whole star of edges per call), so the analogue is: pick the node whose star most likely lands
  inside the current core.
- Heckathorn 1997, respondent-driven sampling: with logged inclusion reasons a chain-referral crawl can be
  re-weighted later. Ring v0 logs reward and rank but not inclusion probabilities, so its fans are training data only.
- Steck 2019 (EASE), Christoffel et al. 2015 / Paudel et al. 2017 (RP3beta): the graph rankers under test.
- Ardalani et al. 2022 and Zhang et al. 2023 (scaling laws for recommendation): power-law gains in data size, which
  makes "per doubling of fans" the natural elasticity unit, not "per call".

## Log
- extract.py (5 shards, about 3 min): 60,095 answers, 3.80 M page items, 4.70 M list memberships. bg-ring pages 17,517
  (98.6 items, 94% say more is available), bg-ring lists 17,564 (244 buyers each, 12.7% have more: v0 prefers complete
  lists, as designed). depth-probe 500 second pages (86 items, 73% have a third). holdout first pages 4,310 (77 items,
  58% have more, so "91% have more" is a ring/bg-round0 figure, not the uniform fans').
- extract.py's date parse came out in seconds (pandas datetime64[s]); dg.load multiplies by 1000 and asserts.
- RH-d world: 928 uniform val cases, 13,618 targets; pages-only graph 38,969 fans x 529,738 ents, 3.43 M edges, 49%
  degree-1 ents, 10-core 37,136 x 64,310 (2.40 M edges).
- H1 (prereg): RP3* minus pop (pop all-time is the better popularity everywhere) on all targets: k1 +9.99 [+9.01,
  +11.00], k10 +7.37; k10 minus k1 -2.62 [-3.47, -1.83]. K1 did not fire. P1a holds. P1b FAILED: on 10-core targets
  delta rises with k (+3.88 [+2.90, +4.98] at k10 vs k1).
- H1-post (not preregistered, explains P1b): the same trimmed walk graphs ranked over a frozen candidate universe (the
  full graph's 10-core albums). RP3* R@100 k1 8.10, k2 8.05, k3 8.23, k5 8.26, k10 8.23: flat. Leaves carry no path
  signal; trimming them only removes competitors (P1b's rise) and reachable targets (P1a's fall). So degree-1 share and
  k-core size measure the candidate set, not the ranking signal.
- Shared-harness check (out/adm.txt): 4,471 of 38,971 fans with a page are not admissible in lib/evalkit, 3,980 of them
  ring v0's (22.7% of its pages); and as_of drops all 17,564 ring lists (other releases' lists). The shared RH harness
  sees about 3/4 of what v0 buys. Flag for the lead: train on dg-style graphs (all pages), or fix as_of.
- H2 (prereg, out/h2.md): RP3* minus pop by nested fan fraction 1/16 .. 1 (3.3k .. 39k fans): +4.09, +5.16, +6.89,
  +8.19, +9.99. Slope per doubling of fans +1.48 [+1.28, +1.70]; K2 does not fire. Frozen 10-core candidate universe:
  +0.85 [+0.71, +0.99] per doubling (so a bit over half of the gain is ranking signal, the rest reach). rp3 (b 0):
  +1.04 all, +0.44 frozen. Popularity flat at 0.79-0.89 at every fraction (it does not need density). No sign of
  saturation: increments per doubling +1.07, +1.73, +1.30, +1.80. Per unit: +1.43 per edge-per-node, +2.26 per million
  10-core edges, -31 per unit of degree-1 share. Per call at today's size: 1.48 / (ln 2 x 39k) = +0.0055 points per 100
  pages: tiny per call, +1.5 per doubling.
- desc.py (out/desc.txt): per call, depth-probe second pages 79.7 edges, 79.9% of albums held by another page fan,
  14.6% from 2026, median year 2024, 16 new albums; uniform first pages 69.3 edges, 81.4% held, 29.9% 2026; ring pages
  91.4 edges, 95.6% held, 62.7% 2026, 4.0 new; bg-round0 89.2, 93.9%. So second pages are NOT leaves: they close
  loops about as often as a uniform fan's first page, and they are where the catalog (pre-2026) lives. Ring lists: 244
  memberships a call, 76.6% new pairs, but 263k list-only fans (175k with 2+ memberships).
- H4 first rows: v0 from B0 (5,005 paged fans) at 500 .. 3,000 calls triples the 10-core edges (208k -> 647k) and
  leaves RP3* R@100 flat (5.77 -> 5.74). The added edges sit on albums with a mean of 71-101 base holders: v0's list
  reward (holders x coverage) aims at the in-graph popular centre.
- calib.py (out/calib.txt): v0's page reward (lists naming the fan at pick time, 25-40 for the picks) does not predict
  what the page adds: Spearman with albums held by 2+ others -0.07, with edges +0.08. Every recurring fan's page closes
  85% of its albums into the 2+ holders set. The reward is a good filter (>= 3) and a weak order.
- H3b (prereg; 300 calls of my own, read through the service, plus 96 second pages in the pin; 393 val cases, +68.9
  albums of history on 72.3): adding the case's own second page to its history LOWERS RP3* R@100 on its first-page
  targets: -1.66 [-2.18, -1.15]; rp3 -1.05 [-1.54, -0.60]; pop +0.02. P3b fails. Reading: the hidden targets are
  random items of the newest 100, so older purchases dilute the walk's row-normalised history (drift). A protocol
  confound too: RH never hides an older item, so depth cannot be rewarded on the case. For the product: the person's
  full collection (read weekly) should enter the walk recency-weighted or capped, not flat. Other directions' business;
  one line in the report.
- H4-post (not preregistered): ring lists on top of the full pages graph, memberships of paged fans only (no list-only
  rows): RP3* 10.85 -> 10.00 (3,000 lists) -> 9.42 (all 17,564); pop flat; reach unchanged. Lists HURT even when they
  only add (older) edges between nodes we already hold. Reading: a list is a complete census of one album's buyers,
  while every other album is seen only through sampled pages; 17.5k albums chosen by in-graph holders get inflated
  degree and co-occurrence, and the walk drifts to them. Item-selected edges bias the co-occurrence estimate; this is
  the respondent-driven-sampling point (inclusion depends on the item) on the item side.
- H2 under RHC (prereg control): slope +0.80 [+0.65, +0.95] per doubling (all candidates), +0.57 frozen; rp3 +0.59.
  Holds, about half the RH slope (cart siblings carry part of RH's).
- H5 (addendum 1): coverage of selected fans with a page is 0.60-0.89 at every N, below the 90% bar, so H5 is
  formally untested. On the paged part: delta at N 5 / 15 / 30 / 60 / all = +2.95 / +4.70 / +6.02 / +7.13 / +9.28
  (first page); N 30 minus N 15 +1.31 [+0.90, +1.76] (K5 does not fire); Jaccard first page vs all pages 0.80 / 0.85 /
  0.87 / 0.89 (P5b holds: one list page is enough). The per-list N acts only through the number of fans it brings.
- H4 (prereg): K4 FIRES. At 3,000 calls from B0 (5,005 paged fans): delta gain v0 +0.00 [-0.27, +0.29]; ring-lists
  -0.27 [-0.54, -0.02]; ring-pages +1.00 [+0.61, +1.41]; overlap-first +0.90 [+0.58, +1.27]; design-v3 +1.67 [+1.25,
  +2.15]; uniform +1.61 [+1.12, +2.11]; depth (904, half of them the old repeat pages) +0.41 [+0.18, +0.64]. Paired
  against v0: design-v3 +1.68 [+1.19, +2.17], uniform +1.61 [+1.09, +2.18], ring-pages +1.00 [+0.62, +1.40].
  10-core edges per call run the other way: lists 235, v0 146, ring pages 68, overlap-first 53, design-v3 37, uniform
  19. Spearman(10-core edges per call, gain) over the six = -0.89; Spearman(reach gain, gain) = +0.89. Closed share:
  uniform 0.29 (lowest) is the best per call. The density steer's measure is anti-correlated with what pays.
- P4's order was wrong: I predicted ring pages >= overlap-first > design-v3 ~ uniform. Pages of the case population
  (buyers of the person's items, at random) beat the loop-closing pages.
- H3 full base (prereg): depth +0.15 [+0.03, +0.28] for 406 calls, fan-out (uniform fans) +0.077 (sd over 20 draws
  0.063); depth minus fan-out +0.073 [-0.052, +0.213]: a tie. K3 does not fire. Per call depth adds more albums (18.2
  vs 13.8) and the same 10-core edges (44 vs 45).
- H3 at a one-eighth base (5,691 fans): depth +0.15 [-0.05, +0.37], fan-out +0.274 (sd 0.072), depth minus fan-out
  -0.122 [-0.352, +0.115]. A tie again; at small graphs new fans lean ahead.
- v1 replay (h4v1.py: 75% uniform ring-1 pages in hash order, 25% depth-probe second pages in hash order, the depth
  pool caps it at 404 so 13% at 3,000): +0.24 / +0.84 / +1.46 / +1.91 at 500 / 1,000 / 1,600 / 3,000. Against
  overlap-first -0.09 / +0.48 / +1.01 (500, 1,000, 3,000); against v0 +1.92 [+1.37, +2.50] at 3,000; against
  uniform +0.30 [+0.08, +0.56] at 3,000, -0.15 at 500.
- Train-bucket confirmation (decided after val; nothing fitted; 2,967 cases; 1,500 calls because the uniform pool
  shrinks to val + locked fans): gains v1 +0.75 [+0.55, +0.96], uniform +0.75, design-v3 +0.76, ring pages +0.40,
  overlap-first +0.37, v0 +0.17 [+0.02, +0.32]. v1 minus overlap-first +0.38 [+0.15, +0.60]; minus v0 +0.58 [+0.32,
  +0.83]; minus uniform -0.00 [-0.10, +0.10]. H2 on train: +6.22 .. +10.85, slope +1.14 [+1.04, +1.24] per doubling.
- Disk: a collection page is 236 KB raw (items 220 KB, tracklists 26 KB); 223 GB free on the data disk. v1's daily
  ceiling set to 25,000 (about 6 GB a day) and a 40 GB free-space guard. Compression is the prerequisite for 8 weeks.
- report.md: the harness refuses report files from subagents, so the report is in the structured output only.
- EASE lambda 1000 (heavy slot, h2e.py) at 1/16, 1/8, 1/4: R@100 4.28 / 5.45 / 6.96; minus pop +3.40 / +4.56 / +6.17;
  slope +1.38 [+1.14, +1.65] per doubling, RP3* over the same three +1.40 [+1.12, +1.70]. Stopped before 1/2 and the
  full graph to give the heavy slot back (the full dual Gram is 39k x 39k).
- v1 dry run on the pin (old five-pass bootstrap, 31 min): paged 38,971; ring-2 frontier (3+ lists) 146,790; first 20
  picks 5 second pages + 15 ring-1 pages, as designed. Merged two passes since; bootstrap still a known shortcut.

## After critique 1 (2026-10-18, evening)

- Read critique-1.md and critic1/*.py. Accepted without rerunning: the v1 replay's depth share was 68-94% orphan second
  pages below 3,000 calls (critic1/quick.py), so it measured fan-out; true depth adds +0.05 [-0.18, +0.29]. The
  preregistered decision rule picks design-v3 (tie-break 37 vs 19 10-core edges per call), not v1.
- prereg.md Addendum 2 written and hashed (out/prereg.sha256, 20:16 UTC) before late.py, tc.py, lists_tuned.py and
  ease_lists.py ran: H6 (late base with draw variance, K6), H7 (lists at tuned beta, K7), H8 (TC at 6 cutoffs + the
  person, K8 = the first report's TC criterion), K9 (prospective three-arm test in v1). Decision rule: reported as
  picking design-v3, amended (tie-break replaced by K9) because the tie-break metric is the one H4 found anti-correlated
  with gain.
- First late.py run had a bug: it removed every bg-ring page from the base (11,989 paged fans). Fixed to remove only the
  reserved last 3,000; base 26,506 paged fans.
- ring1/run.py: DEPTH_SHARE 0; three arms (R1U ring-1 hash order, R1O ring-1 by lists naming them, R2 non-ring-1 fans on
  3+ lists), equal turns, arm logged in `parent`; ring1 frame is now a Counter. Self-check updated and passing. v1 has
  not been started (data/policies/ring1/ is empty); ring v0 (policies/ring/run.py) is still running on the host.
- H7 (prereg grid): beta tuned on 1,000 train cases is 0.25 for both graphs. Val: lists minus pages at tuned beta -1.43
  [-1.76, -1.10]. Per beta: 0 -1.75, 0.25 -1.43, 0.5 -0.11 [-0.32, +0.11], 0.75 +0.02, 1.0 -0.18. Best lists graph
  9.42 vs best pages graph 10.85 (val), 11.22 vs 12.51 (train). K7 does not fire: the critic is right that the harm
  vanishes at beta 0.5, but beta 0.5 is worse for both graphs; at each graph's own best beta the lists still cost 1.4.
- H5 coverage gap: at N 30 about 3,900 selected fans have no page (13,125 x 0.30); 90% coverage needs about 2,600
  pages. They are buyers of the person's items, so v1's ring-1 arms fetch most of them anyway: re-run H5 on the next pin.
- H7 exploratory finer grid (lists_tuned.py 0.15 .. 0.45, not prereg): train-tuned beta 0.25 (pages) and 0.35
  (pages+lists); val lists minus pages at those betas -1.25 [-1.55, -0.95]. Lists' best is 9.60 vs pages' best 10.85.
- H6 (late.py, an_late.py -> out/late.md; base 26,506 paged fans, 1,500 calls, 5 or 3 draws, two-level bootstrap):
  RP3* gain uniform +0.35 [+0.14, +0.60], design-v3 +0.23 [+0.03, +0.45], ring pages +0.04, v0 -0.01, overlap-first
  -0.04, ring lists -0.06. Contrasts: uniform minus overlap-first +0.39 [+0.16, +0.66] (P6a holds, K6 does not fire);
  minus ring pages +0.31 [+0.06, +0.59]; minus design-v3 +0.12 [-0.14, +0.39]; minus v0 +0.36 [+0.08, +0.68]. rp3:
  uniform minus overlap-first +0.38 [+0.16, +0.62]. Draw sd 0.04-0.14. P6b fails in part: uniform separates from ring
  pages here, not in the critic's setup (+0.13 [-0.10, +0.36], last 1,500 ring pages, 31k base): call it borderline.
- H8 (tc.py, an_tc.py -> out/tc.md; draw 0, 6 cutoffs, 424-471 val cases each): gains are within +-0.4 everywhere.
  Mean over cutoffs: v0 +0.18 [-0.01, +0.36], ring pages +0.08, design-v3 -0.06, overlap-first -0.07, uniform -0.09.
  Uniform below v0 at 5 of 6 cutoffs: **K8 FIRES.** uniform minus v0 -0.27 [-0.50, -0.06]. Kendall tau RH vs TC over
  the five policies -0.40 [-0.80, +0.40]; P8 fails. The orderings are opposite.
- K8 robustness (tc.py 1 / 2, an_tc_draws.py -> out/tc_draws.md, not prereg): over draws 0-2 uniform minus v0 -0.21
  [-0.45, -0.02] with draw variance; uniform below v0 at 5, 6, 4 of 6 cutoffs by draw. Ring lists alone +0.13 [-0.09,
  +0.37] under TC. So under TC the list policies lead (timing: v0's lists are of recent releases the graph already
  holds), under RH they trail.
- Person diagnostic (4 of the 6 cutoffs have targets: 61, 64, 40, 40; history 1,314-1,354 albums): almost nothing
  moves at 1,500 calls; v0 loses 1-4 hits at every cutoff (mean -3.3 points), overlap-first one hit at one cutoff.
  Kendall tau val RH vs the person +0.60 (only v0 and overlap-first move). Exposure- and selection-confounded.
- Consequence applied: ring1/run.py ARMS default ("R1O",) = overlap-first pages over the whole ring-1 frame (K8's
  preregistered consequence). K9's three arms are one constant away; the lead decides. Unpaged ring-1 fans by lists of
  the person's items naming them: 110,298 (s 1: 74,396; s 2: 19,747; s 3: 8,664; s 4+: 7,491), so R1O differs from
  hash order only for its first ~36k calls (r1s.py).
- H2 under TC (h2tc.py -> out/h2tc.md, not prereg): slope per doubling +0.33 [+0.23, +0.43] (per cutoff +0.16 to
  +0.46), against RH +1.48 and RHC +0.80. Positive under every protocol, 4.5x smaller under TC. At full size RP3* is
  2.3-3.6% R@100 under TC against 1.0-1.6% for the better popularity.
- lists_tc.py (not prereg, out/lists_tc.md): lists minus pages under TC, RP3 minus pop, mean over cutoffs: beta 0
  -0.76 [-1.06, -0.50], 0.25 -0.51 [-0.83, -0.21], 0.5 +0.18 [-0.11, +0.42]. Best beta per graph: pages beta 0 +1.80,
  lists beta 0.25 +1.14: lists cost 0.66 at best vs best. So v0's TC lead is not its memberships on paged fans; likely
  its list-only fans (min_list 2 rows) and recency.
- ring1/run.py: when ARMS has no R2 and ring 1 is used up, ring-2 pages follow before any list (else the K8 default
  would fall straight to lists). Self-check covers it.
- prereg Addendum 3: K10 (TC slope on the next pin, upper bound below +0.1). Hashed.
- ease_lists.py waited on the heavy lock the whole session (other agents' heavy jobs); not run.
- report.md: refused again by the harness (subagents may not write report files); the revised report is the structured
  output.
