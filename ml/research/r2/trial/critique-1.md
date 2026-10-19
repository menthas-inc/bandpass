# r2-trial, critique 1

Verdict: **promising**. The negative result is real: three-team TDM loses its level on these lists. The two-team design holds its pre-registered primary null. But the frozen go/no-go calculation overstates power, because it treats the credits inside a session as independent. Fix that before the A/A, not after.

## What I checked

- **Prereg timing.** The file minus its amendment hashes to `ad4d7a3dfe1b5b86...`, the value logged in notes.md. Birth times: prereg.md 18:43:37, sim.py 18:44:40, nullsim.py 18:45:31. The hypotheses and kills were frozen before the experiment code existed. Amendment 1 is marked as post hoc, and the changes it makes (the credit window, the uncapped final look, the 30-credit cap) are design changes made before any trial data. The q_min rule was run at 0.40, not the 0.25 the prereg named, but the three q_min values come out the same, so it does not matter.
- **Reproduction.** I reran their multinomial power (`critic1_sim.py power`, kappa = inf): 0.979, 0.965, 0.823 and 0.504 against their 0.978, 0.962, 0.807 and 0.498. It matches.
- **Position bias inside the window** (`critic1_sim.py pbm`, 2,000 reps, N1, K 60, h 0.5, PBM exam = 1/(1 + p/c)). The two-team type I is 0.033, 0.034 and 0.022 on ext for c = inf, 20 and 5, and 0.027, 0.026 and 0.029 on the pin. The bound plus 2 SE is 0.060. It holds.
- **Inputs** (`critic1_h.py`, `critic1_pos.py`). Since origin logging started on 2026-10-14 23:05 there are 12 plays, 9 of them 30 s or longer, and 6 tagged `albums@012.1`. Those are 4 distinct albums at served positions 36, 47, 55 and 63 (the 63 one played three times). Four of the five sessions behind the "logged pace" fall between 10-07 and 10-14 (61, 238, 43 and 144 plays a day). That is roughly six times BRIEF's 65 plays a week.
- **wiring.ts:468** confirms the 30-minute staleness rule. **wiring.test.ts:139** confirms that the list keeps the pages already read when a Build lands.

## Major issues

1. **The frozen go/no-go overstates power.**
   - `power.py` splits each session's credits multinomially at a fixed share. Every credit is then an independent coin, and a 30-credit session carries almost a whole session's worth of information.
   - Real digging sessions are correlated: one tag, one band, one page.
   - I reran with the session share drawn from Beta(kappa · 0.4, kappa · 0.6). The sign-flip test stays valid: the null rejects 0.024 to 0.055 at 16 weeks. Power at 8 weeks (16 weeks) falls as follows:

     | Kappa | Logged pace, h 0.5 | BRIEF pace, h 0.5 | BRIEF pace, h 1 |
     | --- | --- | --- | --- |
     | 50 | 0.88 (1.00) | 0.43 (0.82) | |
     | 10 | 0.54 (0.86) | 0.30 (0.59) | 0.45 (0.76) |
     | 3 | 0.23 (0.48) | 0.16 (0.38) | |

   - The A/A cannot measure this. With identical teams, a session's share is 0.5 by construction, so heterogeneity in the person's preference is not identified.
   - As frozen, the rule can return "go" for a trial whose real power is 0.3.
   - Fix: freeze a conservative dispersion, kappa = 10 (ICC about 0.09), in the go/no-go call. Report the multinomial figure beside it as an upper bound.
2. **"Held its level at window 60 on both universes" overstates the pre-registered result.**
   - The pre-registered N2 null on the pin at K 60 and h 0.25 gives 0.083 (max over q_min; 0.066 at q_min 10). The threshold is 0.0597 at 2,000 reps.
   - Only the post hoc `eqown` null, redefined to equalise quality at K/2, passes on the pin.
   - The pin was a sensitivity, so the design is eligible by the rule. The summary sentence still needs correcting.
   - Even on ext, N1 and N2 at K 200 reach 0.035 to 0.053, against the instrument's exact-null level of 0.019 (N0). Fidelity drift is present; it is just under the bound.
3. **The pace and recs-share inputs are effectively unmeasured.**
   - h comes from 9 plays on one day.
   - "Logged pace" is five days that look like a launch or testing burst.
   - The A/A gate is the right protection, and its pace kill (6 sessions with a recs credit in 4 weeks) is decisive. Every power number in the summary is conditional on inputs the A/A has not measured yet. They should not be quoted as "P(replace) 0.98 at the logged pace" without that condition.
4. **The top-60 window cuts where the person actually plays.**
   - The four real recs albums sat at served positions 36, 47, 55 and 63. One of the four, and three of the six plays, would earn no credit.
   - The rationale "the part the person sees first" does not match what was observed: the person plays from pages 2 to 4.
   - The A/A should report the share of recs plays deeper than 60. A pre-registered rule should say what happens if that share exceeds, say, 0.3: widen to 100 and rerun the null, which on ext at K 200 still passes.
5. **The arm and the outcome sit badly with the 2026-10-18 steer.**
   - The trial ships pop60m or keeps 012.1, decided on the person alone, by plays of 30 s or more. Under the steer the person is secondary and never decides a verdict alone, and the target is music kept, not plays.
   - Interleaving is the one measurement on the person whose exposure is randomised, so it is the right instrument. It should confirm a ranker the holdout chose, not pick one.
   - The prereg allows a rerun only on "another popularity form". If synthesis 2 picks a band-level graph arm (the steer reopens RP3 and EASE), the frozen rules and the fidelity null do not cover it. Overlap with 012.1 is what decides fidelity, so a new arm needs its own null run.
   - Add: the arm is the holdout winner as of synthesis 2, rerun through nullsim before the A/A.
6. **The seeding conflicts with the shipped list behaviour, and the null covers only one Build.**
   - A draft "seeded per page view" reorders the list on every render. 2.3.0 shipped "the list keeping its pages when a build lands" (wiring.test.ts:139). Seed per Build instead: that is also what the simulation assumed, one draft per session.
   - 012.1 changes at every Build because it retrains on a fresh held-out sample. The null was run on one served list. Rerun nullsim on several logged Builds, not only the last A/A one. It costs nothing once the Build log exists.

## Minor

- Power is stated in credit share (0.40), not in a gap in standalone quality. The real-list N1 mapping (realised share 0.42 to 0.43, power 0.85 to 0.96) is the only bridge, and it carries the same independence assumption.
- The two-team null with the uncapped final look at 12 and 16 weeks was not rerun on the real lists (the notes admit it). Bonferroni covers validity. Drift at K 60 is about 0, so this is low risk.
- N2 rests on 5 to 7 click-set items per list in the top 60. It is a thin null.
- The Build log spec (direction 2) is sound and cheap. Its D1 rule is frozen. It needs 5 carts, which at 10 to 16 carts a year is 4 to 6 months.

## Leakage

- The cutoff is the served Build, T = 2026-10-15 18:19. The click set for N2 uses plays before 10-14 only to define relevance under a null. No model is trained, so there is no holdout, bucket or self-exclusion surface.
- The person's holdout and the evidence standard's offline items are not applicable to a design simulation. The report correctly makes no offline-accuracy claim.
