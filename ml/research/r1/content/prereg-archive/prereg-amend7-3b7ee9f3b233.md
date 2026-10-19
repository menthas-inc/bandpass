# r1-content pre-registration

Written 2026-10-17 before any ranking below is run. Only explore.py (target shares, no ranker) has run.

## Setup (frozen)

- Snapshot `crawl-20261017T184704.db`, `evalkit.load_world`, unit **album**, non-strict admissibility (strict on the person as sensitivity).
- Fan task: validation bucket, restricted to round0-pages100 fans (primary); all pages100 val fans reported separately. T1 = 2026-07-01, T2 = 2026-04-01, T3 = 2026-01-01, horizon 90 days.
- Person: `person_cases(W, "album")`, pre-ship origins (9) primary, post-ship reported separately. Interval: **origin-level** paired bootstrap (resample origins, per-origin recall@100 difference), 10,000 draws; a lower bound of exactly 0 does not exclude zero.
- **Cold-band supply** `C(T)`: album entities known anywhere in the snapshot, not in G at T, whose band has an album in G at T. It stands in for "fetch the discographies of the bands in the graph". Known leak, disclosed: membership in `C(T)` means someone in the snapshot bought it some time (up to Oct 2026), so real distractors (unbought releases) are missing. The probe below measures that inflation.
- Extended universe `U(T) = G.ents + C(T)`; evaluated with `evalkit.evaluate` on an extended Graph (cold columns empty). Every result reports two ceilings: warm (G only) and extended.
- Text: `paraphrase-multilingual-MiniLM-L12-v2`, local. Album text = "band_name - album title" (title from the album item, else a track's album_title). `text_noband` = title only. A case's profile = mean of its history albums' normalised embeddings. Score = cosine.

## Rankers

- `pop|w` popularity in-sample, window w in {60, 120, 365, all}; per metric the r0 choice (R@20 w=120, R@100 w=60, AUC w=365) is re-checked at T1 and the T1-best is frozen.
- `bt|lam`: warm albums by `pop|w`; a cold album gets lam x the mean `pop|w` of its band's albums in G. lam in {0.25, 0.5, 1}.
- `bt+text|lam,g`: log1p(bt) + g x (cos + 1), g in {0.25, 0.5, 1, 2}.
- `text`, `text_noband`: cos + 1 (everything ranked).
- Cold-only comparators: `bandpop` (= bt restricted to cold), `bandrp3` (band-unit RP3beta a=0.5 b=0.25, the album gets its band's score), `ctl|own` (history albums of the same band, popularity tie-break), `random`.
- Every free parameter selected on the T1 fan task per metric, frozen for T2, T3 and the person.

## Hypotheses and kill criteria

- **H1, text ranks cold albums.** Cold-only evaluation (targets in C(T), candidates C(T)): `text` minus `bandpop`, recall@100, fan task. Pass: paired interval above zero at T1, T2 and T3. Killed otherwise.
- **H2, beyond band identity.** `text_noband` minus `random` and `text` minus `ctl|own`, recall@100, cold-only, all three cutoffs above zero. If H1 passes and H2 fails, the text signal is band-name matching, not content.
- **H3, graph plus text on the whole universe.** `bt+text` minus metric-tuned `pop`, recall@100 on U(T): interval above zero at T1, T2, T3, AND `bt+text` minus `bt` above zero at all three (text adds beyond band transfer). Person: `bt+text` minus `pop|w=60` pre-ship R@100, origin-level interval; a claim only if its lower bound is above 0. A person point estimate below zero kills H3 for the person.
- **H4, band transfer alone** (`bt` minus `pop`, R@100, U(T), all three cutoffs above zero). Expected to pass on reach; it is a candidate-supply claim and is not believed until the probe bounds the distractor inflation (H5).
- **H5, probe (my calls).** 200 `band_details` for bands drawn uniformly from the bands in G at T1, 100 for bands of the person's cold album targets. Measures: releases per band, the share of a discography present in the snapshot (inflation = discography releases dated before T1 + 90 d / snapshot-known), and the `band_details` calls to cover every band in G. Kill for the discography generator: if real candidates exceed snapshot-known ones by more than 5x AND `bt` re-ranked with real distractors on the sampled bands loses its R@100 gain over `pop` (interval includes zero), discography supply is not worth crawling.
- **Transfer.** Kendall tau between the fan task (T1) and the person over the variant grid of `bt+text` and `bt`, R@100, with evalkit.kendall_boot.

## Tags and review text (when the synthesis's tralbum_details land)

- H6 (registered now, run later): on the 500-album uniform 2-core sample, tag-Jaccard / tag-embedding similarity to the fan profile (profile from the fan's history albums that have tags, i.e. owned-release entries and sampled albums) ranks held-out sampled albums above `text` on the same items. Kill: interval of tags minus text includes zero at T1. If the data have not landed by the end of the round, H6 is untested.

## Amendment 1 (written after H1 to H5 were read, before H7 and H8 run)

H1 to H4 results are in report.md. Text was killed; own band and band-level RP3 were the only cold rankers far above random. `ctl|own` breaks ties by in-sample album popularity, which is zero for every cold album, so beyond the own-band albums its cold order is index order (chance). Two new hypotheses, both on the cold-only task and the frozen setup above:

- **H7, a cold list ranked by band.** `own>rp3`: albums of the case's own bands first (by count of history albums of that band), then every cold album by its band's band-unit RP3beta score (a=0.5, b=0.25, unchanged), ties by index. Pass: `own>rp3` minus `bandrp3` AND minus `ctl|own`, cold-only R@100, fan task, intervals above zero at T1, T2 and T3. Person: origin-level interval of `own>rp3` minus `bandpop|w=365` reported; claimed only if the lower bound is above 0. Sensitivity (reported, not decisive): every cold album counted k=3 times (the new-release generator's measured 2.5x).
- **H8, a targeted discography crawl.** For the person's pre-ship cold targets, the share whose band is among the top N bands by the person's band-unit RP3 at the origin, N in {300, 1,000, 3,000}, against the top N bands by in-sample band popularity. Kill for "crawl discographies by the person's band score": RP3's share at N = 1,000 is not above popularity's (origin-level paired interval of the share difference includes zero or is below).

## Amendment 2 (written after H7 and H8 were read, before H10 runs)

H7 killed (own>rp3 below ctl|own at every cutoff); H8 killed (person band RP3 and band popularity pick the same bands). Results in report.md.

- **H10, out of ego.** The 500 r0-replay out-of-ego buyers (requester r0-replay, not admissible, so no row in G). At T1 and T2: history = their page albums dated before T, targets = page albums in [T, T + 90 d) not in history, universe U(T) as above (their history albums may be cold). Rankers frozen from above: `pop|w=60`, `ctl|own`, `text`, `text_noband`, `bandrp3` via the band graph with no self row, `bt+text|w=60,lam=1.0,g=2.0`. Kill for "content transfers out of ego": `text` minus `pop|w=60`, R@100, interval includes zero or is below at T1 or T2. `ctl|own` minus `pop|w=60` reported the same way.

## Amendment 3 (written after H10 was read, before H11 runs)

H10 passed as registered: out of ego, `text` minus `pop|w=60` R@100 is above zero at T1 and T2, and `text_noband` too. But `ctl|own` is far stronger, and text might only re-find a fan's own bands through shared title words.

- **H11, text beyond own band.** (a) Cold-only, targets whose band is NOT in the case's history: `text` and `text_noband` minus `random` R@100 (ranks unchanged, targets filtered). (b) `own>text`: own-band count first, then `text` cosine (replacing ctl|own's chance tie-break), minus `ctl|own`, cold-only R@100. Pass: (a) and (b) above zero at T1 and T2 out of ego AND (b) above zero at T1, T2, T3 on the in-ego fan task (r0 fans). Person: (b) origin-level, reported. Kill otherwise: text is then band identity in another form.

## Amendment 4 (registered for round 2, nothing below has run)

H11 killed. Results in report.md. Also found: evalkit breaks score ties by entity index, and entities sort by key, so albums ("a...") come before standalone tracks ("t..."). On cold-only own-band ranking that order is worth about 2 points of R@100 over a random tie-break (8.42 vs 6.53 in ego at T1). Every tie-break below is random (seeded) unless it is a named ranker.

- **H9, the person's own-band new-release list.** Needs synthesis-r0's 1,005 `band_details` (owned bands and labels). At each pre-ship origin t, the list holds releases of bands the person bought from before t, released in [t - 90 d, t) and not owned before t, ordered by the number of the person's albums of that band (descending), then release date (newest first), then random. Targets: every album target of the origin (warm or cold). Primary: the list's hits@100 minus `pop|w=60` R@100, origin-level paired interval. Kill: the interval includes zero or the point estimate is below zero. Also reported: a daily-feed variant (the list as of each purchase day, released in the 90 days before it) and the list's size per quarter.
- **H6 (unchanged from above)** runs on synthesis-r0's 500-album 2-core sample when it lands, with a random tie-break and the non-own-band restriction of H11(a) added: tags must rank non-own-band cold targets above random, or tags are killed as a transfer channel.

## Amendment 5 (2026-10-17, after critique-1, before any test below runs)

Nothing registered above moves. A hypothesis killed under the original protocol stays killed. A pass under the original protocol that fails under protocol R below is reported as failed. Copies of each version from now on are kept in `prereg-archive/`. Versions before amendment 4 were not archived and cannot be recovered; only their hashes in `prereg.sha256` remain.

**Protocol R (corrected cold-only protocol).** It is used for every re-read below.
- Candidates are C(T) minus self-only candidates.
  - For a fan case, a self-only candidate is an album whose every snapshot edge (page or list) belongs to the case fan.
  - For the person, it is an album with no page edge from any fan. Such an album is known only through the person's own data, or through buyer lists of the person's items, and those lists exist only because the person bought the item.
- Ties break by a seeded random draw (seed 0) for every ranker.
- `ctl|own` is redefined as own-band count plus a random tie-break. The in-sample popularity tie-break is 0 on every cold album.
- Ceilings are recomputed on G ∪ (C(T) minus self-only).

**Re-reads under protocol R.** These are the same kills as registered, on the same populations: H1, H2, H7, H11, and H10's cold-only rows. Re-reading cannot revive a kill.

**H5b, real distractors (completes H5's second clause, which never ran).**
- Probed set P: the 200 uniform bands of the H5 probe (snapshot crawl-20261017T194316).
- Targets: each case's cold targets whose band is in P.
- Candidates: two sets.
  - Full: every discography release of the bands in P dated before T + 90 d, plus the snapshot's C(T) albums of P that are not self-only. Both exclude G and the case's history.
  - New: discography releases of P dated in [T - 90 d, T + 90 d).
- Rankers: `own` (own-band count plus random), `bandpop|w=365`, `bandrp3`, `random`.
- Fan task: in ego at T1, T2 and T3 (r0 val fans); out of ego at T1 and T2.
- Kill for "own band ranks cold releases among real ones": `own` minus `bandpop|w=365`, R@100 on the full set, has an interval that includes zero at T1 in ego, or at T1 out of ego.
- H5's registered clause on the merged list is read off H4: `bt` minus `pop` already includes zero at k = 1. The full-discography generator is therefore killed as registered, because the inflation is 36x (above 5x) and there is no gain left to lose.

**H6 power gate (runs before any tags are used).**
- Count n, the cold targets at T1 (r0 val fans, in ego) that are in the 500-album 2-core sample and whose band is not in the case's history.
- Compute the minimum detectable difference of tags minus random R@100 at that n: 80% power, two-sided 5%, paired hit indicators, with random's hit rate taken from the sample's candidate count.
- If n < 100 or the MDE is above 5 points, H6 as registered is dropped as untestable, not killed. A redesign needs its own registration.

**H9** is read as killed on the critic's run (critic1_h9.py). It is reproduced here by h9.py on the same snapshot. Its kill stands whichever way the reproduction lands, and any newest-first variant needs a fresh, prospective registration.

## Amendment 6 (2026-10-17, after H5b at T1 in ego was read, before H5c runs)

H5b at T1 in ego leaves only 23 targets in 15 cases, so its kill can fire on n alone. `own` minus `bandpop` on the full set is +1.11 [-12.22, 17.78], and the kill fires as registered. An observation that is post hoc and not a claim: `bandrp3` minus `bandpop` on the full set is +25.56 [2.22, 50.00]. H5c is registered to test it on a larger probe that does not depend on the targets.

- **H5c.** Same protocol as H5b. P' is the 900 owned bands of synthesis-r0's design (stratum `band-owned`), with their full discographies from the synthesis-r0 band_details in exploration snapshot crawl-20261017T200735. P' is chosen by the person's purchases, not by any fan's targets, so for the fan task it is an independent, ego-central probe. Fan task: in ego and out of ego at T1 and T2.
  - H5c-1: `own` minus `bandpop|w=365`, full set. Kill if the interval includes zero at T1 in ego or at T1 out of ego.
  - H5c-2: `bandrp3` minus `bandpop|w=365`, full set. Pass only if the interval is above zero at T1 and T2, both in ego and out of ego. Killed otherwise.
  - Reported, not decisive: the new-release set, and the counts of targets and cases. If a cell has fewer than 50 targets, it is reported as underpowered next to its verdict.

## Amendment 7 (2026-10-17, after H5c at T1 in ego was read, before H12 runs)

H5c at T1 in ego is powered: 397 targets in 120 cases. With real distractors (the full discographies of 900 owned bands), `own` minus `bandpop` is -0.95 [-4.50, 2.40] and `bandrp3` minus `bandpop` is -0.53 [-4.00, 2.57]. Both kills fire. Among real releases, only band popularity is above random (full set +2.85 [0.54, 5.78]; new-release set +7.48 [2.69, 12.85]).

- **H12, the person's owned-band new-release slot ordered by band popularity.** This is the one order the fan task still supports.
  - Same list as H9: releases of bands the person bought from before t, released in [t - 90 d, t), not owned. Same snapshot and the same 9 pre-ship origins.
  - Order: in-sample band popularity at t (the mean `pop|w=365` of the band's albums in G at t; 0 for a band with no album in G), then release date (newest first), then a seeded random draw.
  - Comparator: `pop|w=60` R@100. This is round 0's best album-unit R@100 baseline, chosen among popularity, tuned RP3β, EASE^R and the 012 port (r0/testbed/bar.md).
  - Kill: the origin-level interval includes zero, or the point estimate is below zero.
  - Multiplicity: this is the fifth order of this list to be scored on these 9 origins (H9's own, plus the critic's three exploratory orders and mine). Even a pass would be an exploratory signal that needs a prospective test.
  - Power: on the H9 per-origin differences, the origin-level MDE is about 5.1 points at 80% power, more than pop's own 4.3.
