# Critique 2: r1-content, after the redo

Verdict: **weak**. Both fatal flaws from critique 1 are resolved. The negative bet that replaced them is not evidence of absence, though. Its kill criterion is not in prereg.md, and as written it cannot fire. Its headline sentence ("band popularity is the only cold-release order that holds") is contradicted by the author's own protocol R tables.

Scripts: `critic2_check.py` (the person's residual leak; how H5c's band-level hits are made up) and `critic2_popties.py` (the person's popularity baseline under index ties and under random ties).

## Earlier findings, ruled

| # | Finding | Ruling | Why |
|---|---|---|---|
| F1 | C(T) depends on the targets | resolved | Protocol R removes self-only candidates and breaks ties at random. The original 9.52 / 40.2 reproduces, and the corrected values are reported. I checked the one path protocol R does not cover for the person: a target that is on the page of a fan who is in the snapshot only through a buyer list of a later purchase. 0 of 47 cold C_R targets are like that (critic2_check.py A). |
| F2 | H9 fails its own kill | resolved | Accepted and reproduced at -1.63 [-5.27, 1.43]. The bet was dropped. |
| M1 | The origin list cannot hold post-origin releases | resolved | Accepted. Reach 11.2%. |
| M2 | List size and the daily-feed comparison | resolved | Size corrected to about 500 a quarter. The daily-feed variant is moot now that no list is claimed. |
| M3 | Index tie-break | partly | Every new number uses random ties. But the comparator in H9 and H12 is still `rows_person.parquet` pop\|w=60, which evalkit scored with index ties. With random ties the person's pop\|w=60 is 5.08, not 4.30 (critic2_popties.py). One tied hit moves an origin by 7 points. The kills stand, and are stronger: H12 becomes about -0.7. |
| M4 | Positive claims compared only against popularity | resolved | pop\|w=60 is round 0's best album R@100 baseline (r0/testbed/bar.md), selected on fan validation. |
| M5 | Person at track, band and label unit; the strict sensitivity | not resolved | Disclosed as not run. It matters more for a negative claim: band is the unit where an own-band signal would show for the person, and band RP3 is that unit's best person baseline (16.57). |
| M6 | H6 underpowered | resolved | The registered power gate ran and dropped H6: 17 targets, random R@100 94%, MDE 22 to 59 points. |
| M7 | Own-band share inconsistent | resolved | The denominators differed. Reconciled in notes.md. |
| M8 | The labels follow Bandcamp's own new-release exposure | resolved (moot) | It cannot be separated with pre-ship data, and no positive claim depends on it now. |
| M9 | report.md missing, prereg not archived | not resolved | report.md is still missing. The archive starts at amendment 4. The new kill criterion, "amendment 8", is not in prereg.md (below). |

## New problems

### 1. The kill criterion is not registered, and as written it cannot fire

- The structured output says the kill is "registered as amendment 8 below". prereg.md ends at amendment 7, and prereg-archive has no amendment 8.
- Kill (a) is "rerun h5c.py unchanged on the next pinned snapshot". h5c.py and fix.py load the world from `out/world.pkl`, which comes from the pinned snapshot 184704. The new snapshot feeds only the band_details. The cutoffs, the cases, the pages and the seeds are fixed, so a rerun repeats the same computation. T1 in ego is already -0.95 [-4.50, 2.40], so (a) cannot fire. It is a reproduction, not a replication, and it settles nothing about T2.
- Kill (b) needs a round-2 content variant to beat pop on the person with a lower bound above 0. The author's own MDE is 5.1 points, which is above popularity's level. The same direction also proposes collecting no content data for round 2. (b) is therefore untestable by design.
- A negative bet whose two kills cannot trigger cannot be refuted.

### 2. H5c is not "powered at 397 targets"; its effective n is a handful of hits in a few bands

critic2_check.py B, full discographies of the 900 owned bands:

- `bandpop` scores every release by its band, and it does not depend on the case. Its top 100 is one fixed list, filled by 16 bands at T1 and 13 at T2.
- Hits behind each cell:

  | Cutoff | own | bandpop | bandrp3 |
  |---|---|---|---|
  | T1 | 7 hits, from 4 bands | 8 hits, from 4 bands | 11 hits, from 4 bands |
  | T2 | 18 hits, from 12 bands | 2 hits, from 2 bands | 16 hits, from 7 bands |

- The T1 "kill" is 7 hits against 8. The T2 "pass" is 18 against 2. Both rest on which few bands happen to fill one fixed list. The case-level bootstrap treats hits that cluster by band as independent.
- Pooled over the two cutoffs (the cases overlap, so this is descriptive only), own is at 25 hits and bandpop at 10.
- The author explains away T2 as "popularity's collapse". The same argument explains away T1 as popularity's luck. H5c is inconclusive, not a kill of the band hierarchy.

### 3. The headline contradicts the author's own tables

"Band popularity is the only cold-release order that holds" does not survive protocol R:

| Population | own minus bandpop, cold R@100 |
|---|---|
| In ego, T1 | +2.39 [-0.55, 5.71] |
| In ego, T2 | +3.43 [0.44, 6.97] |
| In ego, T3 | +3.93 [1.15, 7.40] |
| Out of ego, T1 | +24.2 |
| Out of ego, T2 | +21.4 |

- Out of ego, bandpop is at 0.00 to 0.20, which is chance.
- Under the protocol that does not depend on the targets, own band holds in more cells than band popularity does.
- What the data support:
  - Title and artist text is dead. This is robust: text minus bandpop is below zero at all three cutoffs, and text_noband is at random on non-own targets.
  - Band identity beats band popularity on the fan task under C_R. Its margin among real discography distractors is unresolved.

### 4. Absence of evidence is presented as evidence of absence

- On the person, the claim "no release-content signal ranks the person's purchases above popularity" rests on 9 origins with an MDE (5.1) above popularity's own level, about a dozen hits per ranker, and tie noise of one hit per origin.
- That population cannot confirm or refute any content variant. "The content budget cannot pay back" does not follow from "we cannot measure it".
- Dropping the 500 two-core tralbum_details is a fair cost decision, because H6 cannot run on them. It is not a finding that tags carry no signal, which was never tested.
- Whether those calls serve another direction is for the synthesis to decide.

### 5. Smaller

- The person's popularity baseline appears as 3.06 (r0 bar), 4.30 (H9 and H12) and 5.08 (protocol R) for one ranker. These come from different protocols and tie-breaks. Pick one, with random ties.
- The ceiling text says "ext_orig is the reach of a crawl of every graph band's discography". That holds only for self-only targets that are in a crawled discography (about 75% coverage), and it comes with the 36x distractors.
- `transfer_to_person: untested` is honest.

## Checked and clean

- **Ordering.** Amendments 5, 6 and 7 come before the outputs they govern:
  - amendment 5 at 17:16:14, fix outputs from 17:20;
  - amendment 6 at 17:21:56, the first H5c output at 17:23:10;
  - amendment 7 at 17:24:00, h12.md at 17:24:18.
- **Reproduction.** h9.py is byte-identical to critic1_h9.py.
- **Self-exclusion in the band graph.** H5c's bandrp3 passes the case's own row.
- **Protocol R self-only rule.** It covers both page and list edges.
- **The person's leak.** Checked as above: none left.

## What would change my mind

- **Register amendment 8 with a kill that can fire:**
  - fresh cutoffs, for example T4 = 2025-10-01 and T0 = 2026-08-01 on post-July pages, or the locked bucket;
  - a within-band ordering, so that the band-level rankers are not one fixed list;
  - a power statement in hits and bands, not in targets.
- **Replace the H5c comparison with a band-clustered bootstrap.**
- **On the person, report band unit:** owned-band count against rp3\|a=0.5,b=0.25, origin-level. If it ties there too, the negative claim gains a real leg.
