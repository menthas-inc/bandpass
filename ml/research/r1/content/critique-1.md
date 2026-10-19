# r1-content, critique 1

Critic 1, 2026-10-17. Scripts I ran: `critic1_selfleak.py`, `critic1_person.py`, `critic1_h9reach.py` and `critic1_h9.py`, all in this folder. The world is the pinned `crawl-20261017T184704`. The discographies come from exploration snapshot `crawl-20261017T200735`.

## Verdict: refuted

- **The lead bet is dead.** H9, the own-band new-release list, fails its own pre-registered kill. synthesis-r0's 1,005 `band_details` were already in the 20:07 UTC snapshot, so H9 could have run this round. I ran it exactly as amendment 4 specifies.
- **The tags bet has no evidence,** and its test is too small to pass.
- **The negative findings stand,** with corrected numbers: title text is dead, and band transfer does not move the merged list.

## H9, run as registered

Origin-level, 9 pre-ship origins, 10,000 draws:

| Ranker | Score | Minus pop\|w=60 R@100 |
| --- | --- | --- |
| H9 list, hits@100 | 2.66 | **-1.63 [-5.27, 1.43]** |
| pop\|w=60, R@100 | 4.30 | |

- The point estimate is below zero and the interval includes zero. **Killed on both clauses.**
- The list holds 465 to 562 releases a quarter, from 561 to 650 owned bands at the origins. That is about 500 releases, not thousands; the person owns about 900 bands today, not at the origins.
- Reach of the whole list: 11.2% of the origin's targets, against 4.3% hits for popularity. Ordering by owned-album count is what loses.
- Exploratory, not registered:
  - newest first: +1.04 [-1.18, 3.42];
  - random order: -3.16 [-5.53, -0.89];
  - the registered daily-feed variant against an origin-frozen pop: -0.01 [-4.45, 4.68].

The motivation did not fit the test:
- "67 to 78% of fan cold targets (53% of the person's) are new releases" refers to releases in [T, T+90d).
- An origin list holds releases in [t-90d, t), so it cannot contain those releases.
- Of the person's 172 pre-ship cold targets, 26 are own-band, and only **4** were released in [t-90d, t) (`critic1_h9reach.py`).

## Fatal flaws

1. **The candidate set C(T) depends on the targets, beyond the disclosed leak. Every own-band and ceiling number is inflated.**
   - In ego at T1, 28.2% of cold targets (30.7% at T2) are known in the snapshot only through the case fan's own page. Out of ego the share is 27.1% (T1) and 15.8% (T2).
   - So a fan's own future purchases are always candidates, while the same bands' unbought releases are mostly absent. The probe measures 36x more distractors in full discographies and 2.5x in new releases. This is sampled negatives with the positive always included.
   - The k=3 sensitivity does not fix it, because the inflation differs by band and by fan.
   - Own band, cold R@100 at T1 (`critic1_selfleak.py`):

     | Population | Index tie-break | Random tie-break | Self-only candidates removed |
     | --- | --- | --- | --- |
     | In ego | 7.99 | 7.04 | **5.67** |
     | Out of ego | 42.3 | 35.3 | **24.2** |

     The reported figures are 9.52 and 40.2. I did not exclude the person's items in this check, so the first column sits below 9.52.
   - For the person, 8 of the 55 cold targets in C(T) are there only through the buyer lists of their own purchases.
   - The 68.5 and 39.4 extended ceilings are reach with the targets placed in the universe, not the reach of a discography crawl.
2. **The headline numbers still use evalkit's index tie-break,** which the author found and measured themselves (+1.9 in ego, +7.4 out of ego). "Own band 8.2 to 9.5%, 36 to 40% out of ego" should not be quoted.

## Major issues

- **Only popularity was compared.** The brief demands the best of tuned RP3β, EASE^R and the 012 ranker for every positive claim. H9's comparator was popularity alone.
- **The person is reported at album unit only.** The brief requires track, band and label as well. The strict-admissibility sensitivity that was registered is not reported.
- **H6 (tags) cannot pass.**
  - About 1.7% of the 2-core is sampled, so at most about 18 non-own cold targets fall in the sample at T1 (my estimate).
  - Profiles would rest on 1 to 4 tagged history albums a fan.
  - Membership of the 2-core is counted on the snapshot, including purchases after T.
  - An interval that includes zero at that n proves nothing either way. The kill is cheap but not decisive.
  - It also drifts: the original H6 compared tags against text; the structured report compares them against random only.
- **The shares of cold targets from the fan's own bands disagree.** explore.py reports 2.3 to 3.8%. h11.py implies 10% (1,052 of 1,164 are not own band) and my check gives 8.4%. One of them is wrong.
- **The hashes do not prove the earlier sections were left alone.** Each amendment changes the hash, and no earlier versions are archived, so append-only cannot be checked. Commit or archive each version.
- **report.md is missing,** and the brief requires it in the folder.
- **The organic labels already include Bandcamp's own new-release exposure** (the fan feed, and mail from artists you bought from). An own-band release list would re-find that channel, so a pass would not show the person finds more music. This needs naming before any version of H9 is revived.

## What survives

- **Title and artist text is dead in ego.** H1, H2 and H11 are robust to the issues above: removing self-only targets hits every ranker alike, and text was below band popularity by wide margins.
- **Band transfer in the merged list does not move R@100** (H3, H4).
- **H8 is killed for this person.** The walk is popularity, which is plausible with about 600 history bands, since RP3 then becomes a monotone function of popularity.
- The author was candid about the transfer τ being mechanical and about the H10 to H11 reinterpretation.

## Tests demanded

1. Own band, cold R@100, with real distractors: the probe's 200 uniform bands, re-ranked on their full and new-release discographies, with a random tie-break.
2. Extended ceilings with each case's self-only candidates removed, reported next to every cold and U(T) number.
3. Rerun every evalkit cold-only number with a seeded random tie-break, or fix evalkit and re-baseline.
4. Before H6 runs, a power calculation: the expected number of non-own cold targets in the 500 sample, and the minimum detectable difference.
5. Any revived new-release list compared with tuned RP3β and EASE^R on the person, at album and band unit.
