# Critique 2: fix-012 (second review)

Verdict: **promising**. Evidence 4, novelty 2. No fatal flaw.

The narrow claim now meets the bar. It was registered before the run, TC confirms it two-way, val replicates it, and A2 shows the gap is 012's order and not only its cut: RP3|m finds more in-graph new-band albums than 012f|m. The ship recommendation goes further than that evidence. "Serve RP3|m instead of 012" drops BLEND, which the prereg promoted and A5 kept. The case for dropping it rests on a follow split that cannot identify exposure, and that split also has a unit bug.

## What I checked

- **Prereg hashes.** I recomputed each byte prefix.
  - Addendum 2, through A7, hashes to 04b0a77a (02:00 UTC, which is 22:00 EDT). The first addendum-2 outputs come after it: follows_probe.csv at 22:07, the smoke run at 22:12, and the first r4 TC parquet at 22:18 EDT. Registered before the run: yes.
  - Addendum 3 (A8, A9) hashes to 5172c7ff and only looks forward.
- **A1 to A5 tables.** I reran `r4_an.py` on the stored rows and got `out/tables_r4.md` again, identical except for dict key order.
- **r4 rows against the first pass.** 012f ranks are identical to the first pass on 127,206 RH rows, and RP3 b0.2 ranks match on 99.98%.
- **Leakage.** Nothing new. The masks are taken from the case's own in-graph history bands. 012f|m masks 012's own 1,000-row cut, which is the served behaviour. 012rr's pool is RP3's top 3,000 with history and the person's albums excluded. A2 refits on the same training cases. Buckets are as before, and the locked bucket is untouched.

## Earlier issues, ruled

1. **Headline beyond the registered result. Resolved.** A1 was registered before it ran, with both lists masked, @100 and @20, and TC two-way confirmatory. TC train gives +1.56 [+1.02, +1.99]; val replicates under all three protocols.
2. **Asymmetric PoC. Resolved offline.** Both lists are masked in A1. The new online test is asymmetric again; see N4.
3. **Mechanism misnamed. Resolved.** A2 reranks with 012 over RP3's top 3,000: -2.5 per 100 masked new-band targets under RH, RHC and TC. Both the refit and the unrefit weights lose. One limit remains: 012rr uses 012's features without RP3's score, and it is trained on 012's newest-fifth task. A2 rejects 012's features and objective, not learned reranking in general.
4. **TC does not confirm. Resolved for the discovery claim.** The masked new-band TC two-way interval is above 0. D1 on all targets still includes 0 under TC, and the report says so. A7's target-mix account (known-band 31% under RH, 6% under TC; out of graph 19% against 47%) explains why 012f falls five places from RH to TC.
5. **Direction 2 contradicts H5. Resolved.** Direction 2 is dropped, and A5 keeps BLEND over TWO by the registered rule.
6. **Feed-exposure confound. Not resolved.** See N1.
7. **Trivial own-band bars. Resolved.** NEW beats OB under TC, so the kill fired.
8. **Unequal tuning. Resolved for D1 and H5**, and neither verdict moves. EASE lambda under RHC is still only 1,000, and on the discovery metric itself EASE was never masked; see N3.

## New problems

**N1. The follow split cannot identify exposure, and it has a unit bug.** (Major.)

The bug is in `r4_an.py` line 138. pandas 3 parses `date_followed` to `datetime64[us]`, so `astype("int64") // 1_000_000` gives seconds, and these are compared with `origin` in ms. As a result `t < o` is always true and "followed after" can never occur. With the unit fixed (`critic2/autofollow.py`), the 219 known-band targets split as 144 followed before, 3 followed after and 72 unknown. The counts barely move.

The substantive problem is that Bandcamp follows the band when you buy from it:
- Over the 300 probe fans, 84% of (fan, followed band) pairs with a purchase of that band were followed within one day of the first purchase (9,651 of 11,509).
- Among the "followed before" targets, the same holds for 109 of 144.

So "followed before the cart" mostly means "owns the band", which is what makes a target known-band in the first place. This split cannot separate feed exposure from repeat buying, which is what the brief's item 4 asks for. The prereg itself labels the result "not settled (power)". The structured report's "own-band turns out to be followed-band exposure that Bandcamp's feed already serves" is unsupported.

A usable contrast exists. 16% of the bands that non-truncated probe fans bought from are not followed now (727 of 4,443), so those fans unfollowed them. That is the only group where feed exposure is switched off.

**N2. The ship recommendation is not the registered winner.** (Major.)

The registered record is:
- H5 promoted BLEND.
- A3 re-judged it: RH +3.00, RHC +0.79, TC two-way +0.21 [-0.14, +0.52].
- A5 kept BLEND over a split layout.

On all targets, masked RP3 is well below BLEND (TWO minus BLEND: RH -2.98, RHC -1.23). Serving RP3|m alone means choosing new-band discovery as the objective. That is a legitimate product call under the person's steer, but the report should present it as a product call. The evidence behind it is N1, and N1 does not hold. As written, "Serve RP3|m instead of 012" passes over the registered winner.

**N3. b 0.2 is not the best masked discovery setting under TC, and EASE|m is untested.** (Minor to moderate.)

Masked new-band @100 under TC (`critic2/b_masked.py`):
- b0.1|m minus b0.2|m: +0.42 [+0.22, +0.65] on train, two-way, and +0.58 on val.
- Under RH it is -0.37 and under RHC -0.13. The penalty depends on the protocol, and b0.2 is a fair compromise.

Unmasked new-band hits, which are a lower bound on the masked hits (`critic2/nb_lower.py`):

| Ranker | RH train | RHC train | TC train |
|---|---|---|---|
| EASE (lambda 1000) | 6.45 | 5.00 | 4.01 |
| RP3 b0.2 | 6.01 | 4.90 | 3.73 |
| RP3 b0.1 | | | 4.23 |

So EASE|m may well beat RP3|m on the very metric the bet rests on. "Beat the best baseline" is unmet for the discovery claim. Against 012f the claim stands.

**N4. A8 is asymmetric.** (Moderate.)

The test interleaves RP3 with history bands removed against 012.2 unmasked. 012.2's own-band items are the albums the person already plays through the feed, so "012.2 share ≥ 50%" can fire on exactly the exposure the direction chose to drop. There are two fixes:
- Mask both arms, or credit only plays of new-band albums.
- Keep early-skip as the guard.

At about 65 plays a week, 200 credited sessions is months. Say so.

**N5. Transfer is negative, and item 8 is not addressed.** (Moderate.)

The tau between the fan RH order and the person's order is -0.49. The brief's item 8 says that when the fan task's ranking does not agree with the person's, the fan task is not evidence. The steer makes the person diagnostic, so this cannot kill the result, but the report has to argue the conflict, not just label it. Two points matter for that argument:
- The person's tau rests on 16 carts. Three RP3 settings tie exactly at 2.74, and pop60m leads.
- The served list itself, RP3|m on the person's new-band targets, was never scored on the person.

**N6. A9 is close to a self-replication.** (Minor.)

The next pin shares most of its edges with this one, so it guards against drift, not against chance.

## Tests demanded

1. Rerun the follow split with the fixed unit. Then contrast own-band hits on bands the fan bought and does not follow (now unfollowed) against bands they still follow, as the brief's item 4 check. If that group is too small, say "not identifiable" and drop the exposure claim.
2. EASE|m and RP3 b0.1|m on masked new-band targets (RH, RHC, TC two-way): is RP3 b0.2|m the best discovery ranker, or only better than 012f|m?
3. A8 with both arms masked, or crediting only new-band plays.
4. The person: RP3|m against 012.2 masked on the person's new-band targets (diagnostic), with a bootstrap interval on tau.
5. State the product decision explicitly: BLEND, the registered winner, against RP3|m as the served discovery list. Either way, record BLEND's lead on all targets.

## Would change my mind

- **Toward strong:** EASE|m does not beat RP3|m on masked new-band targets, and the unfollowed-band contrast shows own-band hits fall when feed exposure is absent.
- **Toward weak:** EASE|m clearly beats RP3|m, or own-band lift holds on unfollowed bands. In the second case, masking throws away taste, not exposure, and BLEND should be served.

Checks: `critic2/autofollow.py`, `b_masked.py`, `nb_lower.py`, with their logs and `follow_state.parquet`.
