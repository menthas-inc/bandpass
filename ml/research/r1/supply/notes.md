# r1-supply notes

Direction: new releases and cold items. The supply side. Owner: r1-supply. Pinned snapshot crawl-20261017T184704.

## 2026-10-17, start

Read: BRIEF.md, r0/SYNTHESIS.md, lib/evalkit.py, lib/baselines.py, lib/bpdata.py, r0/testbed bar.md, repeats.md (H8).

Crawl state at start (~19:35): synthesis-r0 has 1,031 collection pages queued ahead of its 1,005 band_details (job ids
16305-17309, priority 0, ordered by id). At ~52 calls/min they land in ~40 min. The queue does not check the cache at
dispatch (queue.mjs: only at insert), so enqueuing the same band_details at higher priority would double-call them. Not
done. I wait for synthesis's jobs and take an exploration snapshot when they are done.

### What I looked at before writing the prereg (so it is on record)

- `explore.py` on the pinned snapshot (pre-ship album, 9 origins, 326 targets): owned-band share is 34.0% with H8's
  band mapping (album entity -> band of its first key). With `unit_of(W,'band')` applied to an album key the share reads
  20.6%: album keys that only occur as tracks are not in W.meta, so `to_b(album)` returns the album key itself. Use
  `W.meta.groupby('album').band.first()` for album -> band. (Not an evalkit bug: G.attrs is built from the keys.)
- The in-graph album ceiling on this snapshot is above round 0's 32.4 (more pages: bg-round0's 742). The comparison
  must be same-snapshot, with 32.4 quoted beside it.
- The export's 300 `band:` discographies (newest 20, as of now) contain 0-82% of each origin's targets and a release
  date before T for 0-67%. **Those bands were chosen by the extension using the whole collection, future purchases
  included: a selection leak.** Not evidence. The test uses only bands and labels owned before T.
- band_details shape: `discography[]` with item_id, item_type album|track, band_id, release_date ("06 Oct 2026
  00:00:00 GMT"), no publish date. A reissue uploaded in 2025 with a 1995 release_date would pass the `release_date < T`
  rule while not being on Bandcamp at T. Check with first-buyer dates.

## Literature (and why it matters here)

- **Ji, Sun, Zhang, Li, "A Re-visit of the Popularity Baseline in Recommender Systems", SIGIR 2020** (arXiv 2005.13829).
  Popularity measured at the time of each interaction gains 70%+; evaluation commonly recommends items released after
  the user's last interaction. Here: popularity must be as-of (evalkit does), and the supply universe must use
  release_date < T, never "exists now".
- **Ariannezhad et al., "ReCANet", SIGIR 2022** and **Li et al., "A Next Basket Recommendation Reality Check", TOIS 2023**.
  Repeat items are ~1% of the catalogue but >54% of next-basket recall; evaluate repeat and explore separately because
  repeat is much easier. Here the analogue of "repeat" is repeat-*band*/label (34% of album targets), and the person's
  explore targets are where every in-graph ranker sits at popularity. Report the two splits separately.
- **Anderson, Kumar, Tomkins, Vassilvitskii, "The Dynamics of Repeat Consumption", WWW 2014.** Recency and item
  popularity predict re-consumption. Motivates recency of the band's last purchase as an affinity weight (not used in
  the primary score: kept as a later variant).
- **"Leveraging Artist Catalogs for Cold-Start Music Recommendation" (ACARec, arXiv 2604.07090, 2026).** Most new tracks
  come from artists with existing catalogues ("semi-cold"); artist-aware methods more than double recall over
  content-only baselines. Closest published analogue to this direction: the band's catalogue is the cold item's prior.
- **Deezer, "Let's Get It Started: Fostering the Discoverability of New Releases", ECIR 2024 industry (arXiv 2401.02827).**
  Personalised new-release recommendation with cold-start embeddings from metadata (artist, label) plus bandits online.
  Here: label and artist are the metadata we have; the bandit part is for the online phase.
- **Anderson, Lin, Simester, Tucker, "Harbingers of Failure", JMR 2015.** Some early adopters systematically buy
  products that fail. A warning for the "taste-makers who buy first" feature: early buying is not automatically a
  positive signal, so it must be tested against overlap-only weighting, not against nothing.

## Plan

1. prereg.md before any ranking run.
2. Build D_T (discographies of bands and labels owned before T, release_date < T) once synthesis's band_details land.
3. Ceiling at album and track, ranker S (affinity x recency x cadence), cold-only subset, against pop w=60 / w=120 and
   ctl|own, origin-level paired interval.
4. Taste-maker (lead) weighting against overlap weighting and popularity.
5. Fan analogue on the graph (no calls) for transfer.

## S4 taste-makers (lead.py, pinned snapshot, album, pre-ship 9 origins, 326 targets), run 15:2x

Ceiling 41.2 (in-graph, this snapshot). R@100: lead 4.16, share 5.15, pop|w=60 4.30, rp3 3.52.
- lead - share: -0.99 [-2.13, +0.00] origin-level. lead - pop|w=60: -0.14 [-3.15, +2.74].
- **S4 killed** by its prereg rule (lead's point estimate is below share's and pop's). Buying first adds nothing over
  overlap; if anything it is slightly worse, in the direction Harbingers predicts. The early buyers of the person's
  items are not better guides than the late ones.
- Exploratory, not pre-registered as a decision: share-weighted 90-day recency (an overlap-weighted short-window
  popularity) is +0.85 [-1.44, +3.32] over pop|w=60. Includes zero.

## Fan analogue (fan.py, pinned, T = 2026-07-01, round0-pages100 validation fans: 174 cases, 5,356 album targets)

- (a) Only **6.0%** of fans' next-90-day album targets come from a band in their history (the person: 34%); 49.4% of
  those are in G. Fans' histories are the part of a 100-item page before T, so this is truncated low, but the gap to
  the person is large: the person (12 years, 1,688 items, a DJ) is a repeat-band buyer and the fans as observed are not.
  **The fan task is a weak analogue for this direction**: most of its targets are outside any supply ranker's reach.
- (b) S_graph (supply-only, in-graph) R@100 1.50 vs pop|w=60 2.69: -1.19 [-2.22, -0.27]. Expected: it can reach at
  most ~3% of targets. vs ctl|own +0.26 [-0.20, +0.78].
- Within repeat-band targets (322, micro): S primary 18.9% R@100, S with no recency 12.7%, h=90 19.9%, ctl|own 17.4%,
  pop 3.7%. Recency helps the ordering inside the supply set; S barely beats own-band counting with popularity ties.

## Exploratory run on the export's 300 discographies (scratch/, NOT evidence) 15:4x

The crawler paused (trouble, 30 min) and halved its rate; synthesis's band_details are ~1.5 h out. To debug the pipeline
on real discography shapes I ran supply.py on the export's `band:` entries, restricted (as the prereg says) to bands and
labels owned before T. Two biases, opposite signs: the 300 bands were chosen with the whole collection known (leak, up),
and they are 280 of ~936 owned bands truncated to the newest 20 releases as of now (coverage, down).
- Ceiling: in G 41.2 -> in G' 44.5 (+3.3, origin-level [+0.8, +6.2]); D_T holds only 9.8% of targets. Most owned-band
  targets that D_T reaches are already in G (their in-graph buyers exist). Below the 5-point bar on this partial universe.
- S-mix R@100 6.89 vs pop|w=60 4.30: +2.60 [-0.27, +5.92] origin-level; vs ctl|own +6.03 [+2.01, +11.08].
  Owned-band targets: S-first 14.4% vs pop 2.7% (micro). New-band targets: S-first 0.5% vs pop 3.7%. Chance control
  (S values shuffled over D_T) 0.48.
- ctl|own-ext's top 100 equal ctl|own's (the most-owned bands' old catalogue): counting owned bands without recency puts
  old releases first. So the useful part of S is recency within owned bands, not the universe.
- Reading: the gain comes mostly from *ordering* owned-band items already in G by release recency, less from new
  supply. If that holds on the full discographies, S1 (ceiling) may fail while S2 (ranker) passes: a different story
  from the brief's ("the universe is the limit").
- Amendment 1 run (still exploratory, export discographies): S-graph (first in-graph edge as the release date) R@100
  2.02, S-graph-mix 3.56; S-mix - S-graph-mix +3.34 [+0.69, +6.40]. The first in-graph edge is a poor release clock;
  the discography's release_date is what orders the owned-band items. So what the supply crawl buys is mainly the
  **release date** (and the cold items), not a bigger universe.

## The test (20:07 exploration snapshot crawl-20261017T200735: 1,648 band_details incl. synthesis's 1,005 and my 167)

analysis.txt (non-strict), analysis_strict.txt (strict sensitivity). Note: bin/py does not pass env vars into Docker, so
`STRICT=1 bin/py` was a silent no-op on my first try; strict is now an argv flag. (r0 testbed's run.py reads STRICT from
the env: worth checking whether its strict runs were real. Its out_strict tables differ from out, so they probably used
another path; flagged, not checked.)

- S1 ceiling, album pre-ship: G 41.2 -> G' 54.4, **+13.2 [+9.4, +18.4]** origin-level. Passes (bar 5). Against round 0's
  32.4 (different snapshot) it is +22.0. D_T alone holds 31.8%. Refresh (released inside the window, owner known
  before T): 9.6% more. Track: strict 25.0 -> 26.1 (discography standalone tracks only); release-level 41.6 -> 54.2.
  Strict admissibility: 39.5 -> 53.8 (+14.3).
- Newly reached targets (cold at T, in D_T): 36; median age at T 146 days, 61% under a year, 17% over 5 years.
  Backdate check: 29.6% of discography entities with any dated buyer have a release date > 5 years before their first
  buyer (old catalogue, or reissue uploads: indistinguishable without a publish date); none of S-mix's 10 D_T hits is,
  and they were released a median 36 days before T.
- S2: S-mix R@100 6.12 vs pop|w=60 4.30 vs ctl|own 0.87. S-mix - pop **+1.82 [-0.84, +5.17]** origin-level (evalkit
  [-1.41, +6.71]); S-mix - ctl|own +5.25 [+1.63, +9.58]. Not killed (point estimate above both); interval vs the better
  includes zero -> alive, unproven, as predicted. Strict: +2.39 [+0.15, +5.34] (sensitivity, not the decision).
  R@20: S-mix - pop -1.03 [-2.74, +0.00]: the interleave gives away popularity's head.
- **In targets, the margin is 13 hits against 11** (micro, 326 targets). Per origin the gain is 2024-01 (1 target) and
  2025-07 (2 targets).
- S2b: S-mix - S-graph-mix +2.56 [+0.29, +5.52]: the discographies' release dates are what works, not the graph.
- F1 (followed, never owned, 167 calls): ceiling +2.4 [+0.4, +5.6] over G': passes the 2-point bar narrowly, carried
  by the 2025-01 origin. S+F-mix - S-mix +0.15 [+0.00, +0.46]: no ranking value yet.
- Grid: cadence normalisation (gamma 0.5) is what matters (gamma 0: 0.17 to 2.42; gamma 0.5: 2.75 to 5.37); no recency
  (h inf) is 0.00. Fan-analogue transfer: Kendall tau +0.50 [+0.13, +0.73] (R@100, 16 configs). The fan analogue ranks
  the S variants the same way the person does, even though it reaches only 6% of fan targets.
- Chance: S with its values dealt over D_T at random: 0.15; S - shuffled +4.90 [+1.61, +8.60].
- Post-ship (one origin, 37 targets): S-mix 5.41 = pop|w=60 5.41; pop|w=365 16.2, rp3 10.8. Nothing for S there.
- Objection check: 10 of S-mix's 13 hits are from a band or label the person followed before T (popularity: 6 of 11).
  Bandcamp's own feed and emails show followed bands' new releases, so much of what S finds the person would see
  anyway. Offline recall cannot say whether S adds anything over Bandcamp's own feed.

## Revision after critique-1 (2026-10-17, from 20:25 UTC; all times UTC from here)

Time note: earlier sections mix local (EDT, UTC-4) and UTC clock times; "15:2x" and "15:4x" above are EDT. The prereg's
original order cannot be verified (ml/ is untracked, prereg.md's last write is 15:21:53 EDT, after rows_lead.parquet).
Conceded. From amendment 3 on, prereg.md's sha256 goes to `prereg-a3.sha256` and to the dashboard when written.

- 20:30 prereg amendment 3 (sha256 bd7559f1...). Comparators feed-mix (critic's), feedF-mix (all followed), U-mix
  (owned or followed, newest first), EASE^R, 012; E1 = 16 carts since 2024 primary, E1b 2022-23, E2 availability-proven,
  E3 forward carts (not runnable today); R1-R4 kills. Read before writing: the critic's tables and r1-person's H6/C-rec.
- `rev.py` (rows) and `rev_an.py` (tables) -> `rev_q.txt`, `rev_c22.txt`. The quarterly light run reproduces the critic
  exactly (feed-mix 7.88 / 18 hits, S-mix 6.12 / 13, rec-mix 5.87). EASE and 012 run with no re-tuning (lambda 100,
  300, 3000; 012 at l2 0.01, 120 steps). The first quarterly heavy run was OOM-killed (exit 137, shared memory); rerun.

### E1, 16 carts since 2024, pre-ship, 326 album targets (R@100, cart-level interval; micro hits beside)

| ranker | R@100 | hits | | ranker | R@100 | hits |
|---|---|---|---|---|---|---|
| feed-mix | 15.21 | 33 | | pop w=60 | 5.95 | 23 |
| feedF-mix | 15.16 | 32 | | pop w=120 | 5.15 | 23 |
| rec-mix | 13.73 | 28 | | EASE l=3000 | 3.53 | 14 |
| U-mix | 13.50 | 27 | | 012 | 1.23 | 4 |
| S-mix | 6.96 | 24 | | S alone | 3.57 | 11 |

- **R1 fires: S killed as a bet.** S-mix - feed-mix -8.25 [-22.09, +0.25], discordant 6:15. On E2 -1.90 [-5.58, +1.39].
- **R2 fires: owned-not-followed adds nothing.** U-mix - feedF-mix -1.66 [-4.09, +0.26], discordant 1:6. Owned-only
  targets are 14 of 326 (4%); every ranker hits 0-2 of them. Adding owned-not-followed catalogue dilutes the list.
- **R3 does not fire** (U-mix - pop w=60 +7.55 [-0.64, +21.14]), not a win. feed-mix - pop +9.26 [+1.18, +22.68] but
  one single-target cart (2025-08-02, a release with no buyer before the cart, ranked 1st by every feed list) is 6.25
  points of it. E2 drops it: feed-mix - pop +2.95 [-0.02, +6.47], feedF-mix +2.89 [-0.03, +6.22]; micro 31 vs 23.
- **E1b (23 carts 2022-23) does not replicate the feed's lead.** feed-mix - pop w=120 +0.80 [-1.31, +2.95]; there S-mix
  is the best list (5.59; S-mix - feed-mix +1.23 [-1.35, +4.89]). The ordering of the discography lists flips between
  periods; only "a discography list interleaved with popularity beats popularity" holds in every set, never with an
  interval above zero once the unavailable cart is out.
- **R4 (refresh, as registered) does not fire:** S-mix - S-mix@q +0.46 [+0.00, +1.21] (2 hits); S-mix@w = S-mix. E1b
  +0.98 [-0.20, +2.47]. U-mix - U-mix@q +6.30 is the same unavailable cart; on E2 +0.03. Weekly is as good as daily
  everywhere; quarterly costs 2-4 hits in 700 targets.
- Availability: 7 of E1's 326 targets are cold at the cart with no buyer before it (E2); 2 of feed-mix's 33 hits.
- EASE^R and 012 on this snapshot: below popularity everywhere pre-ship (E1 EASE best 3.53, 012 1.23; E1b 3.04, 2.54).
  Post-ship (1 origin, 37 targets) EASE l=300 13.51 is the best list; feed lists 2.70; S-mix 5.41 = pop w=60.
- Transfer: the fan analogue's tau scored S_graph, a different method, over configs that differ mostly by h=None.
  Withdrawn as evidence. No fan-side test of the feed lists exists (fans' follow lists are not crawled for this).
- Quarterly heavy rerun (resumable per origin after a second OOM): EASE l=100/300/3000 2.19/1.51/2.64, 012 1.47, against
  pop w=60 4.30, pop w=120 4.84. Every in-graph learned ranker is below popularity on the person pre-ship.
- report.md: the harness refused the write again ("subagents return findings as text"); the revised report, with its
  "Changes after review" section, is in the structured output only.

### Where the direction stands (21:5x UTC)

- Dropped: S (affinity x recency / cadence) as a bet (R1); owned-not-followed supply as a ranking claim (R2).
- Kept, alive and unproven: feed-mix / feedF-mix (followed bands' releases newest first + pop w=60). Strongest offline
  album list on 2024+ data, not replicated on 2022-23, no interval above zero under E2, and it is Bandcamp's own feed.
  Decided by E3 (forward carts) and the seen-state interleave against feedF-mix.
- Refresh: weekly is as good as daily (R4 did not fire on its letter: +0.46 vs quarterly).
