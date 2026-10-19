# r1-supply, critique 1 (new releases and cold items)

Verdict: **weak**. Evidence 2/5, novelty 2/5.

The ceiling result holds up. The ranker S does not. S's measured edge is plain release recency over bands the person already owns or follows, which is what Bandcamp's own feed shows. A chronological feed baseline beats S-mix.

My reruns are in `critic1/audit.py` and `critic1/avail.py`. They use the same pinned graph (crawl-20261017T184704), the same discography snapshot (crawl-20261017T200735) and the same `supply.py` objects. All figures are pre-ship album R@100 on 9 origins and 326 targets, with origin-level paired bootstrap intervals (10k draws) unless stated.

## What I reran

| ranker | R@100 (macro) | hits@100 (micro) |
| --- | --- | --- |
| **feed-mix**: releases of bands and labels followed before T, release_date < T, newest first, interleaved with pop\|w=60 | **7.88** | **18** |
| S-mix (theirs) | 6.12 | 13 |
| rec-mix: all of D_T, newest first, no affinity, no cadence, interleaved with pop | 5.87 | 15 |
| rec: D_T newest first, alone | 5.84 | 13 |
| feed, alone | 5.69 | 12 |
| S, primary config, alone | 5.04 | 10 |
| pop\|w=120 | 4.84 | 14 |
| pop\|w=60 | 4.30 | 11 |
| pop60 interleaved with pop365, or with rp3 | 4.02 | 11 |

Paired differences:

- S-mix - feed-mix: -1.76 [-5.65, +1.71]
- S-mix - rec-mix: +0.25 [-2.86, +3.26]
- S - feed: -0.64; S - rec: -0.80
- feed-mix - pop\|w=60: **+3.59 [+0.12, +7.56]**
- S-mix - pop\|w=120 (the best popularity on the person): +1.28 [-1.16, +4.50]
- Interleaving pop with pop365 or with rp3: -0.27 [-1.39, +0.72]. Interleaving by itself does not lift recall. The lift comes from the discography items. That part of the report holds.
- Micro discordance, S-mix against pop: 5 hits only S-mix finds, 3 only pop finds, 8 both. A sign test on 5 against 3 is nowhere near significant.
- Per origin, S-mix - pop: [+7.69, 0, 0, -3.70, 0, -1.39, +12.50, +1.32, 0]. Leaving out 2025-07 brings the mean to +0.49; leaving out 2024-01 brings it to +1.09.

## Fatal flaws

1. **S's specific form is dominated by simpler baselines it never ran.** The report answers its strongest objection by saying "S's measured value is the ordering". The control behind that is ctl|own-ext, which has no recency at all, so it is a straw man.
   - Recency alone over D_T (rec-mix) ties S-mix.
   - Followed bands' releases, newest first (feed-mix, which is Bandcamp's feed at T plus popularity), beats it by 1.76 points in point estimate, with 18 hits against 13.
   - The affinity and cadence terms add nothing measurable. The pre-registered rule says recency and cadence must beat a no-recency control, and that rule cannot tell S apart from "newest first". The objection stands: offline, the direction finds what the person's feed already lists.

2. **The kill criterion cannot kill.** The PoC re-runs the frozen config on round two's snapshot.
   - The pre-ship targets are the same 326 purchases, and the point estimate on them (+1.82) is already known.
   - Only the graph, and with it the popularity baseline, changes a little.
   - A criterion whose outcome is known before it runs is not pre-registration. It is a replication on the same labels.

## Major issues

- **The gain rests on 2 origins and 2 near-T releases.** The 2025-07 origin (16 targets) contributes +12.5.
  - Its 2 hits were released 4 and 5 days before T.
  - One of them, a4117847113, has no dated buyer anywhere until T+3 days, so it may not have been on Bandcamp at T. It could be a backdated release_date or a delayed publish, and without a publish date the two cannot be told apart.
  - The macro average gives one hit in the 13-target 2024-01 origin 7.7 points. Micro, S-mix finds 4.0% and pop 3.4%.
- **The strict-admissibility interval that excludes zero is not corroboration.** Strict drops fans, which weakens popularity, while S does not use fans at all, so S's margin grows mechanically. Strict is not an independent check, and the report already labels it a sensitivity only.
- **The baseline set is incomplete under BRIEF item 4.**
  - EASE^R and the shipped 012 ranker (lib/port012) were not run on this snapshot.
  - pop\|w=120 beats pop\|w=60 on the person (4.84 against 4.30), so S-mix's margin over the best popularity is +1.28.
  - It is acceptable that pop\|w=60 was selected on fan validation, but the feed baseline and plain recency are the baselines this direction needed.
- **Transfer is weak evidence.**
  - The fan analogue reaches 6% of fan targets.
  - It scores S_graph, whose first-edge release clock the person-side work showed to be poor, while the person side scores S on G'.
  - tau = +0.50 over 16 configs mostly reflects coarse structure: 4 h=None configs collapse to about 0, and gamma 0 against 0.5 splits the rest.
- **The online plan interleaves against the wrong arm.** Interleaving S-mix against the shipped Albums list cannot answer the objection. The arm to beat is feed-mix, or the person's real Bandcamp feed with seen-state.
  - At about 65 plays a week, 200 credited sessions take months, so the test should be pointed at the question that matters.
- **The prereg order cannot be checked.** ml/ is untracked in git.
  - prereg.md was last written at 15:21:53 EDT. rows_lead.parquet (S4's run) is from 15:03 and the exploratory scratch run from 15:23.
  - notes.md mixes UTC and local clock times.
  - Amendment 1 says it follows the exploratory run, but the scratch outputs postdate the last prereg write.
  - This is probably benign, since the primary config has the look of an a priori choice, but it is not verifiable.
- **The crawl-proposal arithmetic overstates the gain.**
  - "The ceiling converted to about +1.8 R@100" refers to an interval that includes zero.
  - On my numbers, the R@100 that the discographies buy is captured just as well by followed bands' recency, and following needs no ranker.
  - Proposal 1, the cadence refresh, is still cheap and reasonable as supply.

## Leakage check

- **Cutoff.** D_T uses release_date < T, but on discographies fetched on 2026-10-17. I audited availability.
  - 34 of the 36 newly reached cold targets have a dated buyer, in the full buyer lists, before T.
  - 2 do not. One of them is an S-mix hit (above).
  - Survivorship of releases deleted after T works against S.
- **Owners before T.** They come from the person's keys bought before T, through the export's bandIds and their own pages, so they are as-of. Affinity A_b and A_l, and cadence n_b, are counted before T.
- **Label status** comes from the current `artists[]` and W.meta labels. That is metadata, a minor issue.
- **Follow dates** come from today's follow list, so unfollowed bands are missing. That is minor.
- **Popularity and holdout.** Popularity is as-of in evalkit.as_of. The held-out items' lists are removed through the `had` set, and history is masked in evaluate. The person is not a graph fan.
- **Non-strict admissibility** keeps fans selected with future overlap. That favours the baselines, not S.
- **Buckets.** The fan analogue uses validation fans only.

No leak inflates S by more than about 1 hit. The problem is the comparator, not leakage.

## Tests demanded

1. Pre-register feed-mix and rec-mix as the comparators now. S, or any frozen affinity variant, must beat feed-mix's point estimate, or the direction becomes "Bandcamp's feed plus popularity".
2. Re-run on availability-proven targets only, meaning those with a dated buyer before T.
3. Run cart-level origins (ek.cart_origins) or a micro paired test, so that 13-target origins stop carrying the macro mean.
4. Judge the kill on labels nobody has seen yet: post-ship purchases from 2026-09-11 onward as they accrue, or cart origins pre-registered before they are run.
5. Split on owned-not-followed targets. This is the only segment the feed cannot show, and the report's case rests on 3 hits there.
6. Interleave online against feed-mix, logging seen-state and whether the release was already in the person's Bandcamp feed.
7. Run EASE^R and port012 on this snapshot for completeness.

## What would change my mind

Either of these would.

- A frozen S variant beats feed-mix with an origin-level or cart-level interval above zero, on availability-proven targets or on new post-ship labels.
- An online interleave against feed-mix, with seen-state, prefers S's slots on releases the person had not already seen in Bandcamp's feed.

## What stands

- The supply ceiling holds, and availability checks out for 34 of 36 targets: +13.2 [+9.4, +18.4] album ceiling points for 1,005 calls.
- Recency over owned and followed bands' discographies, interleaved with popularity, beats popularity (feed-mix +3.59 [+0.12, +7.56], found after the fact by me, so exploratory).
- Fetching and refreshing discographies is worth its calls. The cheap ranker on top of them is "newest first from followed bands". The proposed three-parameter S adds nothing on these data.
