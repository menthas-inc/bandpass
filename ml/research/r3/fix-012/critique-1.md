# r3-fix-012, critique 1

Reviewer: critic 1 (round 3). Scripts and outputs in `critic1/` (0 calls). Verdict: **promising**. The registered
result holds up: 012f is below the graph baselines under RHC, ties under RH, and TC does not settle it. The headline
bet ("not an equal, made of own-band hits") rests on a post hoc split. I reran that split in its fair, symmetric form:
it survives, but the mechanism is not the one the report names. Direction 2 is weak as it stands.

## What I checked and reproduced

- **Prereg.** The text before Addendum 1 hashes to `69641fe2`, the first line of `prereg.sha256` (18:47 UTC =
  14:47 EDT). The smoke run (15:04 EDT), the first TC rows (15:09) and every scored parquet come after it. Addendum 1
  hashes to `fdfc2cb6`, and the train-bucket and TC blend rows (20:52 and after) come after that. The exploration
  (`blend_explore.py`) is val only. The new-band split, the subsamples and the 3,000 cut are labelled post hoc. Clean.
- **012f fit.** Refit in `critic1/restricted.py` on the same RH graph: weights identical to `log_rh.txt` (walk 0.939,
  ownBand 0.753, nbBand -0.918, ...), 1,501 training cases, all from train-bucket fans outside every design.
- **RH separation.** `rh_cases` drops every held (fan, album) pair from all edge sources (p100 and buyer lists) before
  `as_of`, so popularity and the walk are recomputed without them. RP3 removes the case's own row (degree minus one,
  own row zeroed); 012's walk does the same; EASE drops evaluated rows. No self-path to a target.
- **TC.** A strict as-of graph at T. The history is the fan's own page before the cart start, up to T + 30 d. Those
  post-T items enter only as query items, never as graph edges. Acceptable.
- **No sampled negatives.** Full-catalogue ranking. 012f scores only its 1,000-row cut, so anything outside it is a miss.
  That is how it behaves when served.
- **Buckets.** Val selects b, train-bucket uniform confirms, the locked bucket is untouched (the lead review's rule).
- **Bands.** No placeholder band strings in the graph (`critic1/bands.py`), so own-band matches are real. Out-of-graph
  targets (18.6% under RH) all fall in "new" (`critic1/nb_class.py`). The "69% new-band" share includes them; among
  in-graph targets it is about 62%. Minor: it lowers the rates but changes no sign.

## The test the report should have run: both lists without the history's bands

The report's new-band split compares unmasked top-100 lists. A ranker that spends slots on known bands loses new-band
hits by construction. The round-4 PoC as written ("RP3 restricted to new-band candidates, against 012f") is also
asymmetric: only RP3 gets the restriction. I ran the symmetric version: every album by a history band masked out of
**both** lists, then scored on new-band targets that are in the graph. RH, train-bucket uniform, 2,967 cases, 24,449
new-band targets, fan bootstrap of 2,000 draws (`critic1/restricted.py`, `restricted_an.py`):

| | 012f | RP3 b 0.2 | RP3 b 0.25 | 012f - RP3 b 0.2 |
|---|---|---|---|---|
| unmasked, hits@100 per 100 new-band targets | 3.05 | 5.96 | 5.89 | -2.92 [-3.20, -2.64] |
| **masked (both), hits@100** | 4.21 | 7.19 | 7.24 | **-2.98 [-3.27, -2.69]** |
| masked, hits@20 | 1.48 | 2.70 | 2.72 | |
| new-band targets ranked at all | 9.1% | 78.5% | 78.5% | |
| known-band albums in the top 100 (unmasked) | 32.0 | 24.3 | 25.1 | |

RHC (2,899 cases, 40,286 new-band targets):
- masked: 012f 3.38, RP3 b 0.2 5.81, so **-2.43 [-2.68, -2.20]**;
- unmasked: -2.34 [-2.60, -2.13];
- ranked at all: 8.2% against 73.6%;
- known-band albums in the top 100: 29.4 against 23.7.

So the gap is real and survives the fair test. But it is not slot allocation: 012f spends only about 8 more of its 100
slots on known bands than RP3 does, and masking helps both by the same amount (+1.17 and +1.23). The gap is **reach**.
012f's 1,000-row prior cut contains 9% of the in-graph new-band targets; RP3 ranks 78%. "012's tie is made of
own-band hits" is half the story. Its own-band hits offset a candidate pool that barely reaches new bands. This changes
the remedy: a 012 rerank over RP3's pool is a live alternative to swapping rankers, and nobody has tested it. The
report's 3,000-cut test only measured overall R@100, not new-band R@100.

## Fatal flaws

None. The registered comparison is clean and the post hoc claim survives the symmetric rerun under RH.

## Major issues

1. **The bet goes beyond the registered verdict.** D1 registered a kill for "012 is an equal", and it did not fire: RH
   ties and TC's two-way interval is [-0.80, +0.12]. The claim "not an equal; the tie is own-band" comes from a split
   made after D1 to D4 and H5 were all read. It is a hypothesis for round 4, not a finding. My symmetric rerun supports
   it under RH (and RHC, see above), but that is also post hoc.
2. **The round-4 PoC is biased toward RP3.** It restricts only RP3 to new-band candidates and compares it with an
   unrestricted 012f. Both lists must be masked, and the kill should include R@20: the Albums tab is read from the top,
   and 012f leads RH at R@20 (+0.38) and nDCG@20 (+0.78).
3. **The mechanism is misnamed, and the alternative is untested** (see the table). The gap is the prior cut's reach
   (9% vs 78%), not ownBand taking slots. A served 012 whose candidates come from RP3's top 3,000 (or BLEND without
   the band cap) needs testing before "swap the ranker" is the only option.
4. **TC does not confirm.** The fan interval is below 0 but the two-way interval is not. My per-cutoff check
   (`critic1/tc_pop.py`): 012f minus RP3 b 0.1 is negative at 5 of 6 cutoffs on train uniform and 5 of 6 on val, so the
   direction holds, but the brief's "the cutoff confirms" is not met. Not reported:
   - on val R0 under TC, pop60m is first (3.42 R@100, against RP3 b 0.1 at 3.04);
   - RH and TC orderings agree at Kendall tau +0.27 (R0: -0.24). The brief requires saying which models move and why
     when the two diverge. The report gives only the number, and 012f is the model that moves most (first under RH,
     below RP3 and EASE under TC).
5. **Direction 2 contradicts the registered H5.** H5 registered BLEND as one mixed list and it was promoted on its rule
   (RH +3.15, RHC +0.79, TC two-way [-0.16, +0.50]). Direction 2 then argues against mixing, citing a post hoc
   new-band cost. Two lists versus one is a product call. No layout was measured at a fixed number of slots, for
   example 80 discovery plus 20 own-band against BLEND's top 100.
6. **Direction 2 skips the brief's confound check (item 4).** The own-band signal runs through Bandcamp's feed
   exposure: fans follow the bands they buy from, and the feed pushes those bands' new releases. The brief requires a
   check on fans whose purchases are not feed-driven. It is only proposed (about 400 `following_bands` calls), not run.
   As it stands, the 37 to 42 known-band hits per 100 are likely exposure, which is exactly the bias the person asked
   us to stop rewarding.
7. **Direction 2's baseline is too weak.** Its kill compares the own-band list with RP3 b 0.2, a ranker never built
   to order a band's own albums. The bar has to be the trivial own-band rankers:
   - newest album first (what the feed shows);
   - most popular album first;
   - owned-album count alone.
8. **Unequal tuning.** EASE keeps lambda 1000 from an earlier pin and RP3 keeps alpha 0.5; only RP3's b is tuned. BLEND
   gets b and w. This is conservative for direction 1 (the baselines are weakened), but it inflates H5's "promoted over
   the best baseline". The brief requires an equal tuning budget.

## Smaller points

- TC new-band intervals are fan bootstrap only, with no fan x cutoff interval.
- "012f" is not exactly the served ranker for the person: the served one has a 3,000 cut, the wishlist seeds and the
  social term. The fan task turns all three off. Transfer to the person is reported as untested, which is honest, but
  direction 1 is a claim about the person's Albums tab.
- The repeat-versus-explore decomposition is standard. Li, Jiang, Liang and de Rijke, "A Next Basket Recommendation
  Reality Check" (TOIS 2023), show that most metric gains in next-basket recommendation come from repeat items. Cite it.
  The finding is useful here but not novel.

## Tests demanded

1. Register the symmetric new-band test (both lists masked) under RH, RHC and TC (two-way), at R@100 and R@20. RH is
   done above as a post hoc check.
2. 012f as a reranker over RP3's top 3,000 (no band cap), against RP3, on new-band and all targets. This separates the
   cut's reach from the learned order.
3. Equal-budget tuning on val: EASE lambda and RP3 alpha with b, the same grid size as BLEND.
4. The own-band list against newest-first, popular-first and owned-count rankers within known-band targets, under TC
   two-way. Split by follow before the cart (the 400 calls) before any slot is built.
5. The two-list layout against BLEND at an equal slot count, on all and new-band targets.
6. The person's rolling holdout for 012.2 as served against RP3 b 0.2, labelled exposure-confounded. A diagnostic
   only, but direction 1 changes the person's tab.
7. Explain the RH/TC divergence: which models move and why, and R0 under TC, where popularity wins.

## What would change my mind

On direction 1:
- If the symmetric masked test reaches 0 under TC two-way, or reverses under RHC, the discovery gap is a random-holdout
  artefact.
- If 012f reranking RP3's pool matches RP3 on new-band targets, the fix is the cut and not a ranker swap.

On direction 2: if known-band lift holds on fans who did not follow the band before the cart, and beats newest-first,
I would upgrade it.
