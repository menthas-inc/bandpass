# r3-dataset, critique 1

Verdict: **promising** as infrastructure (direction 1), **weak** as crawl-planning evidence (direction 2). Evidence 2/5,
novelty 2/5. No ranker was compared, so nothing here moves a model ordering. What is under review is whether the
substrate and the per-source value claims hold up.

My checks are in `critic1/` (0 crawl calls): `check_v2.py`, `diag_v2.py`, `ucore_pagefans.py`.

## What holds

- **Pre-registration is genuine.** The sha256 of `prereg.md` matches `36a3e94d…`. It was written at 14:47 local; the first
  parse log is 14:55. D1 to D4 and their kill criteria came before the runs.
- **D2 (incremental = one-shot):** the script compares chunk by chunk with `DataFrame.equals`. It is credible.
- **D1** fired as written, and the report says so. The trace fits one count (36,206 fans) and checks five others at that
  prefix. Those five are not independent of the prefix choice, but agreement within 0.04% on five counts is convincing.
- **Self-exclusion and buckets in `bench.py`:**
  - The person is excluded from edges and memberships, and `excluded = mine & ents`.
  - A hidden (fan, ent) leaves page edges and list edges alike.
  - The bucket and seed functions are asserted equal to evalkit's.
  - There are no sampled negatives.
  - The locked bucket raises in `population()`.
- **Leak check on the proposed `lists="all"` knob:** I ran this one myself. On v2 RH (929 val fans, 21,517 hidden
  targets), 2,772 hidden targets also have the fan's own buyer-list membership of the same release. In **0** of them does
  that membership survive under a different entity string. The knob does not leak the exact target. I did not check
  sibling leakage (a track list membership of a hidden album whose track does not fold).

## Major issues

1. **v2, the release recommended for the cloud run, was never parity-tested, and it does not reproduce the round's
   cases.** I ran `critic1/check_v2.py`:
   - v2 RH against the harness's pin RH: 929/929 common fans, but only **56.6% identical target sets**. That is the same
     figure as "v1 as built", which the report calls a failure.
   - The person is not the cause. With the export's owned set substituted, v2 is still 56.6% (`diag_v2.py`).
   - The fans' page pools grew between the pin and the exploration snapshot. In the examples, 200 albums grew to 299,
     90 to 184 and 200 to 282, and only 10 of the 403 differing fans have the same pool.
   - The README's line "On a release with the person's full collection (v2 on) it reproduces the round-3 shared harness"
     is therefore false for v2.
   - D3 passed only on v1 with a post-hoc substitution of the export's owned set. The data card itself says the export
     is not a source of the release. **No shipped release has passed D3 as pre-registered.**
2. **"Makes every later experiment comparable" holds within one release, not across releases.**
   - The hidden set is a seeded draw over the fan's current pool. Whenever a fan's page grows, its targets are drawn
     again.
   - The brief requires elasticity: the delta per added call, per unit of density, per data source. That needs a case
     set held fixed across releases, for example a frozen `cases.parquet` per round with history restricted to the pin's
     pool. The loader cannot give a paired across-release comparison today.
3. **A round-level claim in the structured report is wrong.** It says: "every agent's ego graph and seeded hidden draws
   were built from a person collection with 880 of 1,688 items."
   - `evalkit.load_world` takes `owned` from the **export** (`lib/evalkit.py:87`), which holds 1,688 items.
     `parity.py`'s own aux log shows the harness with the export's owned set.
   - Only this direction's v1 was truncated. The harness the other agents used was not.
   - The notes state it correctly. The structured summary inflates it into a finding about the whole round.
4. **D4(a) and D4(b) are close to tautological.**
   - A "usable case" is defined as a known-pi design fan with at least 5 page albums. Removing design-page calls removes
     design fans, so "design pages buy about 800 cases per 1,000 calls" is roughly one case per call by construction.
   - Reachable targets mostly fall with the fans' own targets, which the report concedes.
   - This is bookkeeping, not data value. It cannot tell whether design pages beat ring pages at improving an estimate,
     for example the width of a paired interval.
5. **D4(d) overstates the value of buyer lists about twofold.**
   - The union 10-core counts list-only fans: 93,021 core fans against 38,970 page fans. `bench.graph` drops any fan
     without a page, even with `lists="all"`.
   - I restricted the core to page fans (`critic1/ucore_pagefans.py`, heavy slot, 5 draws). Loss per 1,000 calls:

     | Source | All fans (the report) | Page fans only (loadable) |
     | --- | --- | --- |
     | bg-ring lists | 165.5 k | 88.4 k [87.6 k, 90.0 k] |
     | round0-buyers lists | 125.9 k | 78.1 k |
     | bg-ring pages | 48.7 k | 48.7 k |

   - My all-fans figures reproduce theirs.
   - Lists still beat pages on the union core, but by 1.8x, not 3.5x. The 168 k figure in crawl proposal item 3 is
     for a graph no protocol builds.
6. **No downstream metric for any crawl claim.**
   - Core edges, cases and dates are proxies. The brief says density that does not move the ranking is not the goal,
     and the report has no ranker-recall delta per 1,000 calls for any source.
   - The 20-draw intervals cover only which past calls were removed. They do not cover what the next calls buy.
   - The D4 kill ("intervals overlap on every metric") could hardly fire, since the sources differ structurally by
     design. It was not a test of the planning claim.
7. **The band_details proposal (5,000 calls) has no evidence of value.**
   - "The age route needs dates" is asserted. No ranker gain from release dates is shown.
   - The yield projection (50,145 albums) assumes each call dates every undated album of its band, including albums
     filed under a label's band id, and the past rate came from owned-band calls.
   - The 500-call yield kill is cheap and decisive about **yield**, not about value. Gate it on the age route showing a
     paired gain first.
8. **The cloud upload conflicts with the brief.** BRIEF.md says "All of it stays on this laptop." I found no mention of
   cloud in the brief or the round documents. The release carries:
   - the person's fan id and full dated collection (`manifest.person_fan_id`);
   - 347 k third-party fan ids with dated purchases.

   "The person wants cloud tuning" is unverified here. Before any upload, ask the person, and pseudonymise the ids.
   Outside the laptop, the locked bucket becomes honour-only.

## Minor

- The reach ceiling (0.86) is computed on every page fan's degree, not on the ego graph `bench` builds. It is an upper
  bound on the loader's own ceiling.
- TC history includes the fan's items between T and the cart start, which are not in the as-of graph. This is
  inherited from the harness and reproduced faithfully. Say so in the card.
- `vintage.py` hardcodes the person's fan id. It is not a fixture, but it is an identifier in the repo.
- D4 never measured synthesis-r0, synthesis-r1, round0-pages100 or band_details (out of memory). The report says so.

## Tests demanded

1. Rebuild a release from the pin with the person re-crawled, or with only the person's rows patched in. Rerun D3 as
   pre-registered with no substitution.
2. Freeze the round's RH, RHC and TC case manifest (fan, history, targets) as a release file. Show that a later release
   evaluated on the frozen cases gives paired deltas.
3. Redo D4 with a downstream metric: the paired recall@20 change of the round's best baseline (EASE or RP3β) per 1,000
   calls removed, by source. Count the union core over page fans only.
4. Before the cloud lists knob: check sibling leakage under `lists="all"`, and get the person's explicit consent for
   any upload, with pseudonymised ids.
