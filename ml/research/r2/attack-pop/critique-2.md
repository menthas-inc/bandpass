# Critique 2 of r2-attack-pop (the redo)

Verdict: **weak**. Every earlier fatal flaw and major issue is resolved, by withdrawing the claims or correcting them. The new direction ("ship an interleave of pop2 and EASE") is a different problem. It beats its weaker parent, not the best baseline. It loses to its own registered sibling on the replication. A kill criterion it wrote with the data in hand already fires, and the report does not say so.

What survives, and is useful for Synthesis 2: **do not retire 012 to pop2 alone.** On random fans pop2 ties or loses to rp3 and EASE. Its value is concentrated on new releases (the N interaction, +6 to +13 points).

Artefacts:
- critic2_checks.py, with output in critic2_out.txt.
- critic2_ties.py, with output in critic2_ties.txt.

Both read only rows_fan.parquet and fanW.pkl. Neither touches the locked bucket's rows.

## Earlier findings, ruled

| Earlier finding | Ruled | Why |
| --- | --- | --- |
| F1: the feed replica is mostly pop2 | resolved | Withdrawn. Feed-only F' is reported (+6.81 [+2.72, +12.59]). |
| F2: E/U is a proxy for R30 | resolved | Accepted. The mechanism is withdrawn; within not-R30 the figure is +0.97, Holm 1.0. Direction 1 is withdrawn. |
| M3: specificity | resolved | Corrected to 0.42, with U purity 5/10. |
| M4: AUC 2024+ is post hoc | resolved | Dropped from every claim. It does survive Holm, which is noted. |
| M5: B overclaimed | resolved | B is now undecided. |
| M6: person-only | resolved | The fan holdout was run, with transfer measured (tau -0.20). The new direction is judged on the holdout. |
| M7: direction 1's kill criterion | resolved | Withdrawn. The criterion stays in the prereg and is not re-scored. |
| M8: direction 2's replay | resolved | Withdrawn. |

## Reproduction and leakage

- My uniform-val mixE minus EASE is +0.51 [+0.16, +0.90]; they report +0.51 [+0.17, +0.89]. The tables match.
- **Cutoff.** `ek.as_of(W, T)` at monthly T, with targets in [T, T+30d). The history is the fan's own pre-T page items. EASE drops the evaluated fans' rows, and rp3 gets `selves`. pop2 counts the evaluated fan's own pre-T edges, which is legal because targets are after T. The person's albums are excluded from targets and candidates.
- **Selection.** Uniform fans are in the holdout because they bought one of the person's items, possibly after T. The person's items are not targets, so this is selection of an ego-adjacent population, not target leakage.
- **Buckets.** fan.py keeps `val` and `train` only, and `rows_fan` holds no locked rows (asserted). Locked fans' pre-T edges are in G as graph data, which is normal.
- **Ties.** evaluate() breaks ties by entity index (tie_seed None). pop2's tie block at rank 100 is 1 to 4 items (critic2_ties.txt), so this is immaterial.
- **Prereg order.** Addendum 2, with H3 and both blends, was frozen before fan.py ran. The hash and file times agree. Addendum 3 was written after out_fan.txt existed.

No leak found.

## New problems

### Fatal

**1. The shipped candidate does not beat the best baseline on the primary population.**

The evidence standard says beat the best of the baselines, not the weakest. On the uniform holdout the best single baseline is rp3: 2.23 against EASE's 2.03 on val, and rp3 minus EASE is +0.37 [+0.18, +0.56] on train. H3's "best parent" rule compares mixE only with EASE.

| Comparison | uniform val | uniform train | val + train |
| --- | --- | --- | --- |
| mixE minus rp3 | +0.32 [-0.06, +0.71] | -0.12 [-0.40, +0.15] | -0.01 [-0.24, +0.21] |
| mixE minus mix rp3 | -0.01 [-0.24, +0.28] | **-0.17 [-0.35, -0.01]** | -0.13 [-0.27, +0.01] |

- The claim "the interleave of pop2 and EASE is the replacement to ship" rests on beating EASE, a baseline that rp3 already beats.
- On the replication bucket, mixE loses to the other blend registered beside it.
- Choosing EASE over rp3 as the partner amounts to picking whichever blend cleared its own parent.

On the evidence, the uniform holdout ranks rp3, mix rp3 and mixE as tied, and all three above pop2.

### Major

**2. K-ooe already fires on data that was in hand when it was written, and the report does not say so.**

Addendum 3 registers K-ooe on "val + train pooled, 1/pi". At the time, out_fan.txt already held both ooe buckets.

- Pooled, 1/pi weighted: mixE minus EASE is **-0.13 [-0.25, -0.03]**. The upper bound is below 0, so by their own rule the blend is not shipped to out-of-ego fans.
- The report quotes only ooe val (-0.06 [-0.14, 0.00]).

A criterion written after the data was seen is not a prospective test. One that fires and goes unreported is a misreport.

**3. The intervals ignore cutoff-level variance.**

The standard asks for a bootstrap "over fans and over cutoffs". The 12 cutoffs share one graph per T and one global pop2 list, yet the bootstrap is over fans only. A two-way (fan x cutoff) pigeonhole bootstrap gives:

| Comparison | uniform val | val + train |
| --- | --- | --- |
| mixE minus EASE | [-0.10, +1.38] | [+0.01, +0.67] |
| mixE minus pop2 | [-0.07, +1.34] | [+0.27, +1.02] |

- The headline p 0.003 does not survive on val.
- Per cutoff, mixE minus rp3 is negative in 6 of 12 months.

**4. 012 is absent from the fan holdout.**

The direction is "retire 012 to X", but 012 was not run on the holdout. The only pop2 minus 012 figure is on the person (+2.92), and the person is diagnostic.

**5. K-locked is cheap but underpowered, and it is not decisive on the question that matters.**

- The locked bucket holds 428 holdout ids, about the size of val (389).
- At the pooled effect (+0.31) with a locked SE of about 0.18, P(mixE minus EASE lower bound > 0) is about 0.41. A real effect of the pooled size is more likely killed than confirmed.
- A pass would still not show that mixE beats rp3, because rp3 is not in the criterion.
- The +0.51 headline is the val draw. The pooled estimate is +0.31, which is the honest effect size to plan on.

**6. Direction of the gradient: the blend's value tracks closeness to the person.**

| Population | mixE minus rp3 |
| --- | --- |
| R0 (ego-crawled fans, selected by overlap) | +0.58 [+0.32, +0.84] |
| uniform buyers | -0.01 |
| out-of-ego fans | -0.22 [-0.51, +0.05] |

pop2 is in-sample ego popularity: the graph was crawled outward from the person, so its counts encode the ego's taste. That is plausibly why it helps near the person and taxes everyone else. This is worth stating as the finding, and it says the person's own figure is not a neutral tie-breaker.

### Minor

- Transfer tau of -0.20 over 5 rankers has no resolution: one swap moves it by 0.2. mixE is not in the set either.
- N, the release-date stratum, rests on the 35% of targets with a known date (4 to 6% on ooe), and those dates come from ego-crawl discographies. The N interaction is large enough to survive this, but its size is selected.
- Protocol: pop2 and the blend are timing methods, so the time cutoff is the right protocol for them, per the steer. The random-holdout run and the tau between the two protocols (steer item 3) are Synthesis 2's to run. A pop2 rebuilt "as of today" under the random holdout is not the same ranker.

## Tests demanded

1. Restate H3 against the best single baseline (rp3) and against mix rp3, on uniform val, train and pooled, with a fan x cutoff interval. Critic run: mixE minus rp3 pooled is -0.01 [-0.24, +0.21].
2. Report K-ooe as registered, pooled. Critic run: -0.13 [-0.25, -0.03], so it fires.
3. Add 012 (the port, frozen) to fan.py on the uniform holdout. This costs 0 calls.
4. Rewrite K-locked so it includes rp3 and mix rp3, with a power statement at the pooled effect. Or pre-register a pooled train+val+locked test with its power, if the locked bucket is to decide.
5. Report the R0, uniform and ooe gradient of mix minus rp3 as the main result, with one sentence on why ego popularity helps only near the ego.

## What would change my mind

Either of these on the uniform holdout, with fan x cutoff intervals:
- mixE (or mix rp3) beats rp3 with a lower bound above 0, pooled or on the locked bucket under a criterion that names rp3;
- the blend, restricted to N-eligible slots (pop2 only for releases in the last 90 days), beats rp3 with a lower bound above 0.

Either would make "blend in pop2" a measured gain over the best co-purchase ranker, rather than a gain over the weaker one.
