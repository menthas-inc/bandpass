# r3-dataset, critique 2

Verdict: **strong** for the one surviving claim. v1p plus the frozen val manifests is a valid shared comparison
substrate. Evidence 4, novelty 2. Direction 2 is dropped correctly. One headline number is overstated about 3.3x, and
the crawl proposal still over-reads D6.

## What I checked and reran

- **Prereg order.** `prereg.md` now hashes to 89de3d3f, which matches `prereg.addendum1.sha256` (21:10 UTC = 17:10
  local). Every addendum output is later: release-v1p 17:12, parity-v1p 17:13, d5 17:18, d7 17:26 to 17:32, d6 17:42.
  - The D3 outcome on v1p was foreseeable from the 16:55 export-owned diagnostic. But D3's thresholds were set in
    round one, so this does not weaken them.
- **The v1p patch.** It contains exactly the 17 `collection_items` responses of requester `r3-dataset` (68,757 to
  68,789), and nothing else past 65,594. I checked this in the manifest and the snapshot's jobs table.
- **D3 as written on v1p.** Read `out/parity-compare-v1p.log`, with no export substitution:
  - RH: 929/929 case fans, 97.1% identical targets, history Jaccard median 1.0.
  - RHC: 909/909, 98.7%.
  - TC: 426/426 and 470/470, both 100%.
  - This passes.
- **Frozen manifests.** All cases fall in the val bucket. The person is never a case and `pi` is never null.
  `bench.population` still raises on the locked bucket.
- **Is a frozen case really frozen on v2?** (`critic2/check_frozen.py`, out: `critic2/check_frozen.json`)
  - Entity fold drift v1p to v2: 0 of 986,112 common item keys change entity. The frozen targets keep their meaning.
  - Case-fan graph rows beyond the frozen history: 426 fans and 1,515 entities, identical on v1p and v2. These are the
    fans' memberships of the person's items. No new own data reaches a case fan on v2.
  - Frozen targets present in the graph: 0.824 on v1p and 0.829 on v2. History present: 0.9996 on both.
  - The paired delta with the case's history as the query, so the fan's list edges are out: +0.085 [-0.042, +0.214].
    That is the same as the row query.

## Rulings on critique 1

| # | Issue | Resolved | Why |
| --- | --- | --- | --- |
| 1 | v2 never parity-tested; no release passes D3 as written | yes | v1p passes D3 as pre-registered, with the patch verified to be the person's 17 calls only. v2 is excluded and the README says so. |
| 2 | Comparable only within a release | yes | Split.freeze / split(frozen=). D5a: frozen equals live on v1p. D5b: 100% evaluable on v2. My checks: no fold drift and no own-data leak on v2. The size of the gain is overstated (new issue 1). |
| 3 | False "880 items for every agent" claim | yes | Withdrawn. evalkit used the export. |
| 4 | D4(a)/(b) tautological | yes | Replaced by D6, a downstream R@100 loss with case fans held fixed, so it no longer counts cases. |
| 5 | D4(d) overstated buyer lists | yes | My page-fan figures are accepted, and no proxy is used for planning. |
| 6 | No downstream metric | yes | D6 measures RP3* R@100 per 1,000 calls with a kill that could fire. It fired (tau -0.085) and direction 2 was dropped. RP3* only, RH only, 5 draws. |
| 7 | band_details without value evidence | yes | Withdrawn: no consumer routes on crawled dates. |
| 8 | Cloud upload against BRIEF | yes | Withdrawn. README line 51 and the card say it stays on this laptop. |

## New problems

1. **"11.6x narrower" is a straw comparator.** D5c's "unpaired" interval bootstraps the two live splits
   independently, but they share all 929 fans. A fan-paired live comparison (same fans, redrawn targets) gives:
   - live: -0.288 [-0.735, +0.157], width 0.89;
   - frozen: width 0.25.
   - So freezing narrows the interval **3.5x** (about 12x in variance), not 11.6x. Crawl proposal item 1's "redrawn
     about 1.45" half-width should read about 0.45. The pre-registered D5c test (narrower than unpaired) still passes.
     The claim is real, only its size is inflated.
2. **The crawl proposal still ranks sources from D6 after the D6 kill fired.**
   - Only round0-buyers lists separate from the ring, round0 and synthesis-r1 pages. That is the ego admission rule
     (3,568 graph fans lost per 1,000 calls), not information, and ego=False was not run.
   - Holdout and design pages (0.15 to 0.20) overlap ring pages (0.04 [-0.07, 0.16]).
   - "Ring lists -1.8 points when included" is wrong in two ways. D7b turns on every membership (lists='all'), not
     ring lists alone. And RP3*'s alpha and beta were not retuned for the denser graph. r3-density H7 did tune, so
     the sign likely holds, but this run is not that evidence.
   - The `separated` flag in an_d6.py is also true trivially, because bg-ring lists have a degenerate [0, 0] interval.
3. **Frozen manifests do not freeze the person.**
   - `_frozen` recomputes `mine`, `had` and `excluded` from each release. When the person buys a frozen target later,
     that target becomes unrankable (always a miss) in the later arm only.
   - When the person's set grows, ego admission changes too. That is a legitimate treatment, but it is not labelled
     as one.
   - v1p to v2 is unaffected (the same re-crawl), but any later release will be. Store the person's set, or the
     cutoff on it, in the manifest, or drop the targets in the new `mine` from both arms.
   - There is also no guard against fold drift. It is 0 today, but a target that silently re-keys would read as a
     recall loss. Add an assert.
4. **The value of the substrate rests on one release pair**, 3,200 responses apart, with a null delta. Per-call
   elasticity is promised, not shown. EASE was not run, and TC frozen deltas were not reported.
5. **The residual 2.9% RH target mismatch on v1p is still not decomposed.** It is under threshold, so this is minor.

## Tests demanded

- Report D5c against the fan-paired live comparator, and correct "11.6x" and "1.45" everywhere.
- Freeze the person's owned and wishlist sets, or their cutoff, in the manifest, and assert zero fold drift of frozen
  targets on load.
- Score the next snapshot's release on the frozen RH and TC cases with the round's best tuned baseline (EASE and RP3*),
  paired, and report the delta per 1,000 added calls.
- Strike crawl proposal item 3, or rerun D6 with ego=False and a retuned D7b before using it.
