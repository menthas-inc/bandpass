# r2-tracks notes

Direction: "The track buyer". 1,478 of the person's 1,688 purchases are single tracks; every round-1 decision was made at album.

## 2026-10-17, setup

- Read BRIEF.md, lib/*.py, r0/SYNTHESIS.md, r1/SYNTHESIS.md, r0/testbed/bar.md, r1/person/grid.py and its 2024 tables, r1/supply/rev.py and track.py.
- The user request relayed by the harness: launch if the work does not depend on the current data collection. It does not: everything here runs on the pin `crawl-20261017T222218` with 0 calls.
- The r1 person grid (`grid-2024-g72/track_*.parquet`) was computed on the round-1 pin `184704`, not this one. I recompute the track baselines on the round-2 pin rather than mix snapshots.

## What the data holds for choosing a track (explore.py, 0 calls)

- `tralbum_details` on the pin: 1,597 albums and 67 tracks, all synthesis-r0 (owned releases plus the 500 2-core sample). Each has `tracks[]` with `track_num` and `featured_track_id`.
- Export `release:` entries: 756, with `tracks[]` (num, id), no featured id.
- Collection answers: `tracklists` holds only the item's featured track (one entry), so it is no tracklist. But every track item carries `featured_track_number` (its position on its release) and every album item carries `featured_track` and `num_streamable_tracks`. 172,534 track positions, 86,854 albums with a featured id, 86,289 with a size.
- `featured_track_is_custom` is true on 1,294 of 149,923 album items (0.9%): a fan's own favourite track. Too rare to rank with; it also means a collection answer's `featured_track` is the fan's choice when custom, so the album's featured id is taken from tralbum_details first, then from non-custom items of fans other than the person.
- Buyer lists' `fav_track_title` and `featured_track_id` are null everywhere (round 1).

The person's targets on carts since 2024 (pre-ship 381 keys over 16 carts, 43 post-ship; 402 single tracks over 17 carts):
- 92.5% of single-track targets fold into an album; 88.8% have the album's full tracklist (the owned-release tralbum_details).
- Median tracklist 4 tracks (EPs), mean 6.9, max 83.
- The target is the album's featured track 37% of the time where the featured id is known; position 1 is 34% of known positions.
- 0.7% of targets are in an album the person partly owned before the cart, so album-level history exclusion costs almost nothing.
- 44 album-cart pairs have 2 targets, 7 have 3 or 4: the person sometimes takes two tracks off one EP.

**Disclosure.** These featured and position rates were looked at on the person's held-out targets before prereg.md was written. In-sample track buyers and the ranker's result were not. The fan task is the fresher population for the within-album ranker.

## Literature

Thin for this exact question. What I found and why it matters:
- Two-stage / coarse-to-fine retrieval (RecSys Challenge 2018 analysis, arXiv 1810.01520; MindRec, arXiv 2511.12597; HimiRec): the first stage wants recall, the second precision. Here the first stage is the album, where in-sample counts aggregate over a release's tracks, and the second is the track, a set of 2 to 10 siblings.
- Bundle recommendation survey (arXiv 2411.00341) and the RecSys '25 reproducibility study: exposure depends on both the bundle and its items, but nothing on which item to lead with.
- Track position and popularity: only industry blog analyses (Audiomack's Dalla Riva; Billboard) say early tracks and singles take most streams. No peer-reviewed effect size. Our own data says position 1 is a third of the person's picks.
- Degree facts from BRIEF: 81.7% of page keys are known to one fan, falling to 79.5% at album fold. So a track's own buyers are mostly 0 or 1, which is why the album should be the counting unit and the track a re-rank inside it.

## 2026-10-17, runs (tracks.py person|fans, analyse.py, check.py; all on the pin, 0 calls)

- check.py passes: the album stage's per-case exclusion arithmetic equals a stage rebuilt with the exclusions; within()
  keeps n and removes owned tracks.
- Frozen on R0 fans T1: album window w=30 for the two-stage (1.34 against 1.28 at 60), direct track window w=120 (0.97),
  the same as round 0's fan-validated track choice.
- H2 survives on both populations: r* minus random within album, person +24.2 [+13.6, +37.4] cart-level; fans pooled
  +7.6 [+5.6, +9.6] fan-clustered. r* is the best within-album ranker on both.
- H3 is killed on the person: two-stage minus direct -0.15 [-1.68, +1.29]. Fans: T1 +0.37 [-0.17, +0.86], T2 +0.86
  [+0.26, +1.61], T3 +1.05 [-0.23, +3.27].
- The shipped recs card leads with `rel.tracks[0]` (src/recommend/wiring.ts:171), i.e. position 1. Post hoc: r* minus
  position, fans +7.1 [+5.3, +9.0], person +5.9 [-4.5, +15.8] (discordant 70 to 35).
- Not done from the prereg: the album stage under the index tie-break (only the seeded order ran). Direct popularity
  has both.
- Caveat found: on this pin the direct track pop w=120 level on the person is 3.61 (single tracks, macro), against 1.55 on
  round 1's pin (all track targets). The pin adds bg-round0's overlap-selected pages, which are selected on the person's
  future purchases; it inflates both lists, so the paired differences are less affected than the levels.
- What failed or is weak: position alone is at random on fans (+0.5 [-1.2, +2.2]) while the person picks track 1 often
  (+18); the fans' 39% of albums with unknown size make 1/n an overestimate there (on known sizes r* is +15.1).
- 1,294 custom featured tracks (a fan's favourite) exist; too rare to test. Left out.

## 2026-10-17 23:00 UTC, review 1 (critique-1.md)

- The user request relayed again: launch if not dependent on the current data collection. The uniform holdout
  (`holdout-2026-10-18.csv`) is that collection: 319 of 1,924 jobs done at 23:00 UTC. So everything in this pass runs on
  the pin; the holdout rerun is registered (prereg addendum 1) and deferred, not run on a partial snapshot.
- Fresh population found without new data: the R0 **train**-bucket fans. r\* has no fitted parameter, so a train fan is
  an untouched test fan for r\* against featured and position. The validation fans were spent by round 2 and the critic.
- Prereg addendum 1 written and hashed at 23:03 UTC before any run (P1-P5). Kills not moved: H2, H3 and the 8-cart kill
  stay as registered and are reported as such.
- tracks.py gains an `r1` flag: thr_m rankers, target times (for 72 h carts), the index tie-break album stage, the
  own-items negative control, track-level RP3beta and EASE, an RP3beta album stage. Writes `*_r1.parquet`; without the
  flag it writes the round-2 files. `analyse_r1.py` checks the round-2 columns reproduce.
- OOM: the review-1 builds were killed (exit 137) four times. The machine has 7.75 GB for Docker, and five to seven
  other agents' jobs hold 5-6.5 GB. The track graph at T1 on this pin is 4,945 fans x 133,037 tracks with a degree-2
  core of 33,905 tracks (BRIEF's 13k was the 20-item graph), so baselines.EASE holds V = X'U at 34k x 5k plus (V**2) per
  call. `Ease32` in tracks.py computes the same scores without V (x V = (X x')' U; diag(P) accumulated in chunks once
  per lambda), float32; `check_ease32.py` asserts it matches baselines.EASE in both the dual and the primal. The dense
  per-case blocks (RP3beta, own items) are computed one case at a time. Builds run one at a time.
- A zsh slip: `$args` does not word-split in zsh, so one chained run passed "fans train r1" as a single argument and ran
  the round-2 val build instead; stopped, rerun with literal arguments.

## 2026-10-18 ~01:30 UTC, review-1 results (results_r1.md)

- Reproduction: the review-1 rows' round-2 columns equal the round-2 rows (val fans 9,157 x 53; person strict 402 x 49).
- P1, fresh R0 train (471 fans, 2,457 carts, known size): r\* - featured +3.89 [+2.71, +5.01]; r\* - tracks[0] +6.09
  [+4.58, +7.44]; featured - tracks[0] +2.20 [+1.04, +3.37]. Every cutoff has r\* - featured and r\* - position above
  zero. The registered kill does not fire. Val (seen): +2.08 [+0.48, +3.75] and +5.53. Person strict: ties.
- P2: m = 1 (= r\*) wins on train (38.4, then 38.0 at m = 2 ... 34.5 at featured). The threshold does not help: what r\*
  loses on zero-buyer targets (22 vs 30 for featured) it more than wins on targets with buyers (56 vs 40). That split
  conditions on the label, so it is not a rule; a rule on the album's own buyer total is untested.
- P3: no direct track ranker beats the two-stage list on val fans (best direct pop w=120 minus two-stage pop -0.47
  [-0.85, -0.13]). RP3beta and EASE at track level sit at 0.3-0.9% R@100, near the own-items control (0.29). The RP3
  album stage is below popularity (album R@100 -0.78 [-1.38, -0.14]); its album ranks track all-time popularity
  (Spearman with pop-all ranks shows the same medians), so the gap is the 30-day window RP3 lacks. The carry-over factor
  could not be tested: no ranker raised album R@100. EASE's lambda was best at the grid's edge (5000).
- P4: index tie-break -0.07 [-0.20, +0.07]; H4 tau 0.67 [-0.33, 1.00] over four rankers.
- Decision: direction 1 stays (conviction up a little, causal question open: P5). Direction 2 is dropped as a bet; what
  is left of it is a measurement convention (album stage x within-album C), reported as a finding.
