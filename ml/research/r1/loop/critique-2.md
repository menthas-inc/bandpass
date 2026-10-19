# r1-loop, critique 2

Verdict: **promising**. Evidence strength 3 of 5, novelty 2 of 5.

The revision fixes what critique 1 asked for on validity. The sequential test is now exact, the A/A phase is coherent, arm B is the ranker the extension would serve, and the arms were checked under rules frozen before the analyses. The trial needs 0 crawl calls and nothing from the current data collection step: the rankers run on the extension's own graph. It depends only on a dev build and the person's digging days.

What remains is mostly power. The simulation runs the A/B for 56 active days, but the frozen maximum is 8 calendar weeks. The log has 5 active days in 11 calendar days, which gives about 25 active days in 8 weeks. Under that cap the plan reaches its last look in only 2 to 4% of trials. The headline powers fall by up to 4 times at a quarter recs share.

Reruns are in `critic2_seq.py`, `critic2_real.py`, `critic2_days.py` and `critic2_t.py`, all in this folder. They use 0 calls.

## Rulings on critique 1

| # | Issue | Ruling | Why |
| --- | --- | --- | --- |
| 1 | z-scale O'Brien-Fleming on a day t | Resolved | The test is now a sign flip over days, exact under symmetry. The pre-registered fallback fired correctly: the O'Brien-Fleming cell read 0.0585 at share 0.5 and ICC 0.05 (`seq3.log` line 9), which exceeds 0.05 + 2 SE. The Bonferroni log shows family-wise type I of 0.020 to 0.028. Caveat: the simulation draws symmetric team credits, so it checks the alpha spending, not the interleaving instrument (new issue 2). |
| 2 | The A/A phase cannot measure the ICC, and its band | Resolved | The ICC rule is dropped. The kills are an exact binomial or chi-square test at p < 0.01 on credits and on first picks. |
| 3 | Arm B is not round 0's pop60 | Resolved | pop60m was evaluated and passes rule B: person +0.15 [-0.46, +0.76], fan +0.06 [-0.04, +0.16]. I checked `arms.py`: page edges are day-precise (2.6% fall on day 1 of a month), so the as-of filter `t < T` leaks nothing. Only the window boundary is monthly. |
| 4 | "B ties A offline" is false, and the arms are wrong | Resolved | Rule D fired. 012.1 came back as a third team on loop-contaminated evidence. I reran that evidence with all 82 engaged albums removed. On plays before 2026-10-14, the top 200s hold served 012.1 18, rp3 16 and pop60m 18; on all plays, 29, 21 and 24. The tie survives, so including 012.1 is defensible. |
| 5 | The power inputs | **Not resolved** | The recs share is still unknown, and BRIEF's ~65 plays a week is still unreconciled. A new error makes it worse: the horizon runs on active days, not calendar weeks (new issue 1). |
| 6 | Ranker-exposure bound of 0 to 11 | Resolved | `e1c.log` gives 25 of 33 exposed albums in the SHIP universe. Direction 2 is dropped. |
| 7 | E1 left truncation | Resolved | The median was withdrawn, and the timing is reported against the log boundary. |
| 8 | D2's kill rule not reported verbatim | Resolved | It is reported verbatim: 15 of 42 breaches at the 500-call injection, and the rule did not fire. Direction 2 is dropped. |
| 9 | Credit has no measured link to purchase | **Not resolved** (conceded) | The trial is reframed as a test of listening attention, with purchases as descriptive secondaries and no metric switch. That is honest. It still does not touch BRIEF's goal, "music they keep". |

There was no fatal flaw in critique 1, and none is found here.

## New issues

### 1. Power and reach assume 56 active days, but the cap is 8 calendar weeks (major)

`seq3.py` draws `MAXDAYS = 56` days, each one an active day from the log. The log covers 2026-10-07 to 10-17, with 5 active days in 11 calendar days (`critic2_days.py`):

| Day | Plays |
| --- | --- |
| 10-07 | 61 (all after 23:04 UTC) |
| 10-08 | 238 (the cart day) |
| 10-10 | 43 |
| 10-14 | 144 |
| 10-15 | 11 |

Eight weeks is therefore about 25 to 31 active days. I reran the author's own simulation with the cap applied (`critic2_seq.py`, 2,000 reps, Bonferroni levels, three teams). Values are at recs shares 1, 0.5 and 0.25:

| Scenario | 56 active days (as reported) | 31 active | 25 active |
| --- | --- | --- | --- |
| P(replace 012.1), 012.1 at 25% | 1.00, 0.98, 0.90 | 1.00, 0.94, 0.50 | 0.98, 0.84, 0.32 |
| P1 power, 60/40 | 1.00, 0.93, 0.79 | 0.99, 0.88, 0.39 | 0.95, 0.70, 0.21 |
| P1 power, anchor 0.56 | 0.80, 0.44, 0.26 | 0.74, 0.39, 0.10 | 0.56, 0.22, 0.04 |
| Trials reaching 24 qualifying days, null | 1.0, 1.0, 0.98 | 0.72, 0.71, 0.01 | 0.03, 0.02, 0.00 |

The "quiet scenario", labelled as BRIEF's ~65 plays a week, multiplies the burst week by 0.3 and still allows 56 active days. At BRIEF's pace (credited albums x 0.2) with 25 active days, the plan reaches 12 qualifying days in only 25% of trials at full share. Even the port-like decision then has power of only 0.25, 0.07 and 0 at shares 1, 0.5 and 0.25.

At a realistic pace, then, the trial mostly answers one question: is 012.1 badly broken? P1, the pair rule D chose as primary, is unresolvable below full recs share. The report should say so. It should also pre-register a go/no-go read from the A/A phase: the measured recs share and active-day rate feed the simulation, and the A/B runs only if P(replace | 012.1 at 25%) is at least 0.8 within the cap. Otherwise drop to the two-team design or lengthen the horizon.

### 2. The type I simulation cannot test the instrument; the multileaved estimand differs from standalone quality (major)

`seq3.py` draws team credits from a multinomial with symmetric probabilities. That is exactly the null under which a sign flip is exact, so the type I check is circular with respect to the interleaving itself.

The real lists are not symmetric. rp3 and pop60m share 101 of their top 200, while served 012.1 shares 16 with rp3 and 20 with pop60m. In team-draft multileaving, the overlapping pair steal each other's items and reach deeper into their lists, while 012.1 contributes its own top third.

I replayed the three-team draft on the real lists (`critic2_real.py`, 2,000 seeds), with plays before 2026-10-14 as clicks:

| | 012.1 | rp3 | pop60m |
| --- | --- | --- | --- |
| Standalone top-200 hits | 23 | 20 | 21 |
| Expected multileaved credits, top 200 | 7.0 | 8.8 | 9.2 |

The multileaved order reverses the standalone order. In a synthetic null, two lists overlapping on 50% and a third disjoint, each with equal quality by own rank, the disjoint team takes 0.345 of credits instead of 0.333. Over ~1,000 trial credits that bias is comparable to a standard error.

So P2 and P3 test "better at the depth the person scrolls, given the other two", not "better shipped alone". Before launch, the trial needs:
- a null simulation on the real lists, with a click model that has equal standalone quality, reporting per-pair type I;
- a statement of which depth the decision is about.

### 3. Rule D was overridden after its verdict (minor)

Amendment 1 said: "If 012 is dominated by both ... 012.1 is not in the trial". Amendment 2 re-added it after seeing `real012.py`. No trial outcome exists, so this is not leakage. My engaged-free rerun supports the change. But it should be called an override, and its cost stated. At the anchor effect, P1 power is:
- two teams: 0.98, 0.82 and 0.63;
- three teams: 0.84, 0.46 and 0.27 (at 56 active days).

### 4. The first look can never reject (minor)

With 6 qualifying days, the smallest exact two-sided sign-flip p is 2/64 = 0.031. That is above the per-look level of 0.0125, or 0.00417 per pair with three teams. Look 1 spends alpha for nothing. Use three looks at 0.0167 each (0.0056 per pair), or drop it.

### 5. The decision rule can ship a ranker that never beat 012.1 (minor)

If P2 rejects (rp3 above 012.1) but P1 does not, the rule ships pop60m. In the 60/40 scenario, where pop60m is below 012.1, this happens in up to 1.3% of trials (`critic2_seq.py`). That is rare, but the fix is trivial: ship a ranker that rejected against 012.1, choosing by P1 only among those.

### 6. The stopping semantics are not frozen (minor)

`seq3.py` keeps each pair running after another pair crosses. Amendment 2 says "decision at a crossing or at the maximum". The plan should state that a P1 crossing does not stop P2 and P3, or the reverse.

### 7. UTC days split sessions (minor)

All 61 plays on 10-07 fall in the 56 minutes after 23:04 UTC, and continue on 10-08. The sign flip assumes independent days. Cluster by the person's local day, or by session gaps of 6 h or more.

### 8. Amendment 1's timing cannot be verified by mtime (note)

`prereg.md` was last modified at 16:02:28. Only amendment 2's precedence over `seq3.log` (16:04:47) is shown. The content of amendment 1 is consistent with being written first: rule D fired against the author's own incumbent. ml/ is untracked, so committing prereg before each step would make this checkable.

## What would move this to strong

1. Re-simulate under the calendar cap, with the active-day rate and recs share measured in the A/A phase. Show P(replace | 012.1 at 25%) of at least 0.8.
2. Run a real-list null simulation of the three-team draft, with per-pair type I at or below its level.
3. Freeze the stopping semantics, the replacement rule and the look schedule.

The credit-to-purchase link stays open. It is acceptable for a list-ordering decision, not for a claim about kept music.
