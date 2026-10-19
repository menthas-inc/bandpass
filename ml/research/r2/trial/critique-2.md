# r2-trial, critique 2

Reviewer: critic 2 (second review, after rev1). Verdict: **promising**, evidence 3, novelty 2.

## What I checked

- Prereg integrity. The whole file hashes to `920c2f30fd7fbdfa`, as notes.md logs. prereg.md was last written at
  19:41:14. power.py (19:41:41), nullsim.py (19:41:56), builds.py (19:42:12) and every `rev1_*.log` come after it, and
  the file was not touched again. So amendment 2 was frozen before any rev1 code ran. H4 and H5 were killed by rules
  written before their runs. The authors followed rules that cost them their own fallbacks, which is good practice.
- The go figures. rev1_pow_k10w.log reproduces every quoted kappa-10 weighted number (for example logged pace, h 0.5:
  0.576 / 0.774 / 0.889; BRIEF pace, h 0.5: 0.330 / 0.499 / 0.637).
- The weighting. w(n) = 1/(1+(n-1)/11) is the correct inverse-variance weight for estimating the per-credit share
  under a Beta-binomial cluster with rho = 1/(kappa+1). Because it depends only on n_s, the sign-flip stays exact under
  a symmetric null.
- The fixed-hash correction (src/recommend/learned.ts:10, 174-184) is right.
- New run: **critic2_nullw.py**. nullsim.py has no weight option, so the adopted statistic had never been through the
  real-list null. critic2_nullw.py is nullsim.py plus the same `weight=1` transform power.py applies. Logs are
  `critic2_nullw_ext.log` and `critic2_nullw_ext_eq100.log`.

## Earlier issues, ruled

1. **Power overstated (independence within a session): resolved.** The go rule now uses kappa 10, the multinomial
   figure is reported as an upper bound, and kappa 3 is reported beside it. The figures reproduce. Kappa is still
   assumed, and they say so. That is the honest limit with one person.
2. **"Held at window 60 on both universes": resolved.** The pin's 0.083 is now stated.
3. **Pace and h unmeasured: resolved by design.** Every power figure is now stated as conditional on its inputs, and
   the A/A measures them before any go.
4. **The window cuts where the person plays: partly resolved.** The rule was pre-registered, and H4 then killed the
   widening, so p_deep > 0.3 is now a no-go. But the p_deep = 0.5 that the report leans on is mismeasured (new issue
   B), and the H4 kill uses a null that does not match the estimand (new issue A).
5. **The arm and the 10-18 steer: partly resolved.** The arm must now be the holdout winner and must pass its own
   null, which was the demand. The frozen superiority rule, though, turns the person-only trial into a veto over the
   holdout winner, which conflicts with the steer (new issue C).
6. **Seeding per page view: resolved in the spec.** The draft is now seeded per Build, with merged units and AC-7. No
   code exists yet, so this is a spec fix, not a tested one. The merged-unit loss is not in the power calculation
   (new issue E).

## New problems

**A. The binding fidelity null (N2 equalised at K) does not match the instrument's stated estimand (top K/2), and the
K = 60 pass is a knife-edge.** Their own mechanism line says the draft measures each list's top K/2, and that `eqown`
(equal at K/2) passes everywhere. Yet every kill and gate (H4, H5, gate 6 on the A/A Builds) uses N2 at K. Across
depths on ext, the two-team N2 maximum type I at 8 weeks is:

| K | N2 max type I |
|---|---|
| 20 | 0.142 (fails) |
| 60 | 0.028 (passes) |
| 100 | 0.215 (fails) |
| 200 | 0.0525 (passes) |

Read with null_ext_2team.csv and rev1_H4_ext.log, this shows the K = 60 pass comes from where these particular click
sets fall: equal counts at both 30 and 60. It is not a property of the draft. The consequences cut both ways:

- Gate 6 will most likely fire an implementation kill on an A/A Build. The cause would be a list whose clicks moved
  between depths 30 and 60, not a biased instrument.
- H5 excluded rp3 for the same reason. Rerun now, 012.1 against rp3 under eqown on ext at K 60 has a maximum of 0.026
  (critic2_H5_eqown.log), against 0.095 to 0.153 under N2. The draft is fair to rp3 at the depth it fills; the kill
  came from the null's definition. So the instrument's only eligible arm is pop60m because of where the clicks happen
  to sit, not because a graph arm is biased. That matters because the steer favours a graph arm.

Either the estimand is the top 60, and then the instrument is invalid in general and passed here by luck. Or it is the
top 30, and then N2 at K is the wrong null and the kills are spurious. The prereg has to say which, before the A/A.

**B. p_deep = 0.5 is mismeasured on two counts.** First, the six origin plays (critic-checked times: 2026-10-15 16:41
to 18:00 UTC) all came before the Build at T = 18:19. Their positions 36, 47, 55 and 63 are looked up in a list the
person never saw. The Build they actually played from is not recoverable; that is the very gap direction 2 exists to
close. Second, three of the six plays are one album, at 63. The credit unit is the album per session, and per credited
album p_deep is 1/4 = 0.25, under the 0.3 bar. Amendment 2 item 4 defines p_deep on plays, so one album played
repeatedly from deep in the list can no-go the trial. It should be defined in the credit unit (the album per session).
With 10 sessions of data, p_deep's SE is about 0.1, so the gate needs an interval or a minimum n. I accepted the
positions in round 1 without this check; this corrects that.

**C. The superiority rule makes the person a veto, and contradicts their own answer to the objection.** The answer says
the proxy "only has to rule out" that the person plays less from the arm. That is a non-inferiority question. But the
frozen rule ships the arm only if the trial rejects with the arm above 012.1. That is superiority, powered for a 0.40
/ 0.60 share, which means the arm earns 1.5 times 012.1's credits. Nothing measured supports an effect that large. On
the person's own pre-10-14 click set the two lists tie in the top 60 (6 and 6, ext, no-engaged). Under the steer, the
holdout is primary and the person is diagnostic. Yet this rule blocks a holdout winner whenever a person-only test with
power of about 0.3 to 0.9 fails to reject. Pick one: a harm check (ship the holdout winner unless the trial rejects
with 012.1 above, or a pre-registered non-inferiority margin), or state openly that the person holds a veto.

**D. The weighted statistic had never been through the real-list null. Rerun now, it passes.** critic2_nullw.py on
ext, K 60, final look uncapped, 2,000 reps. N0, N1 and N2 at caps 56, 84 and 112 days give a maximum of 0.045 (N2,
h 0.25, 84 days), and 0 of 21 cells exceed 0.0597. Weighted eqown at K 100 has a maximum of 0.049. This closes the gap,
but the authors should have run it, since their own rule adopted the statistic.

**E. Merged units and trial-period Builds are not in the calculations.**

- Merging sessions that share a Build lowers the number of units, but power.py assumes one unit per session. The go
  calculation should take the A/A's measured merged share.
- Validity is a knife-edge (issue A), and the list changes at every Build, yet only the first and last A/A Builds are
  rerun. The 8 to 16 weeks of trial Builds are never checked. Pre-register a rerun of the null on the trial's logged
  Builds, with a rule that voids the result if they fail.

**F. The model assumptions are inconsistent (minor, conservative on both sides).** Power assumes kappa 10, while every
null assumes independent clicks (kappa infinite), which maximises the effect of a small drift on type I. Under kappa
10, the H4 and H5 drifts (shares 0.475 to 0.518) would reject less often. This does not invalidate anything, but the
killed fallbacks were judged under a harsher model than the go figure.

## Leakage

No model is trained here, so the buckets, self-exclusion and the person's holdout have no surface. The cutoff is the
served Build T. N2's click set uses only plays before 10-14. The one temporal error is issue B: plays before T are
placed in the list at T.

## Bottom line

The work is honest, pre-registered, cheap (0 calls), and it now mostly says no-go. That is a valid and useful
finding. The A/A plus the Build log is worth building, mainly for the log. But the gates contain at least two that can
fire for reasons unrelated to validity: N2 at K on new Builds (A), and p_deep counted per play (B). The ship rule also
gives the person a veto the steer does not grant (C). Fix these three in an amendment before the A/A starts.
