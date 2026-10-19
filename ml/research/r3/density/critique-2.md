# r3-density, critique 2

Verdict: **promising** (evidence 3, novelty 3). No leak found. Every point from critique 1 was handled in earnest, and
two findings now stand under the preregistered protocol: list memberships lower RP3 at a beta tuned on train with the
lists in the graph (-1.43 [-1.76, -1.10], K7 did not fire), and graph gain grows with paged fans under TC too. The
crawler's default does not stand. K8 is a count of point estimates. Its supporting interval loses its lower bound once
fans are resampled jointly across the cutoffs. Its consequence, overlap-first, is worse than uniform under RH and no
better under TC.

Reruns: `critic2/tc_check.py` and `critic2/h2tc_clustered.py`, both at 0 calls on pin crawl-20261018T183556.

## Earlier issues, ruled

| # | Critique-1 issue | Ruling | Why |
| --- | --- | --- | --- |
| 1 | v1 replay's depth share was orphan pages | resolved | DEPTH_SHARE is 0 in ring1/run.py, and the B0 v1 headlines are withdrawn. |
| 2 | The decision rule picks design-v3 | resolved | Stated openly. The tie-break was amended in Addendum 2, hashed at 20:16 UTC before late.py ran (late.log 20:34 UTC). |
| 3 | Every contrast ran from B0 | resolved | H6 uses a 26.5k-fan late base. The overlap-first reserve (shared mean 8.0) resembles R1O's real head (6.7, min 5), so H6 is relevant to R1O's first calls. |
| 4 | Draw variance left out | resolved for RH | H6 uses a two-level bootstrap. It is a lower bound (overlapping draws from 3k reserves, 5 draws), which is acknowledged. TC: see N1. |
| 5 | List harm depended on an untuned beta | resolved for RP3 | Train-tuned beta is 0.25 for both graphs. Val, best against best: 9.42 vs 10.85. The finer grid gives -1.25 [-1.55, -0.95]. EASE has not been run. |
| 6 | The kill criterion reran the same pools | resolved in design | K9 is prospective and arm-randomised. It is off by default (ARMS = ("R1O",)), so it runs only if the lead switches it on. See N2 and N5. |
| 7 | Pool = case population; no transfer | not resolved | Transfer is now computed, but it carries no information (N6). R1U and the scoring cases are still drawn from the same frame, and K9 inherits this. |
| 8 | Extension-limit recommendations unsupported | resolved | Withdrawn. |
| 9 | Untuned rankers, EASE, TC untested | mostly resolved | TC now runs for H2, H6's finalists and H7. Frozen beta 0.25 equals the train-tuned value for the pages graph. EASE is still queued. |

## New problems

**N1 (major). The TC intervals treat the six cutoffs as independent samples, but they share most of their fans.** Of
one cutoff's cases, 84 to 90% are also cases at the next cutoff (636 distinct fans across 2,689 case-cutoffs).
`an_tc.py`, `an_tc_draws.py`, `lists_tc.py` and `h2tc.py` all resample each cutoff on its own. With fans resampled
jointly:

| TC contrast | author's interval | fan-clustered, draw 0 | fan-clustered, draws 0-2 |
| --- | --- | --- | --- |
| uniform minus v0 | -0.27 [-0.50, -0.06] (draws: -0.21 [-0.45, -0.02]) | -0.27 [-0.58, +0.01] | -0.21 [-0.48, +0.01] |
| ring pages minus v0 | -0.13 [-0.36, +0.09] (draws) | -0.10 [-0.42, +0.19] | -0.13 [-0.44, +0.13] |
| uniform minus overlap-first | +0.04 [-0.20, +0.27] (draws) | -0.02 [-0.32, +0.30] | +0.04 [-0.24, +0.32] |
| uniform minus ring pages | -0.09 [-0.28, +0.11] (draws) | -0.17 [-0.44, +0.07] | -0.09 [-0.34, +0.12] |

The report says "not a draw artefact (-0.21 [-0.45, -0.02])". That claim does not survive: no policy contrast separates
under TC. The TC slope does hold under clustering: +0.33 [+0.20, +0.47] (theirs [+0.23, +0.43]).

**N2 (major). K8 is close to a coin flip, and its consequence picks a frontier the evidence ranks low.** "Uniform below
v0 at 3 or more of 6 cutoffs" uses point estimates. Under a null of no difference it fires with probability between
about 50% (fully correlated cutoffs, which is nearly the case here) and 66% (independent cutoffs). Its consequence is
overlap-first:
- Under RH, overlap-first is significantly worse than uniform (+0.39 [+0.16, +0.66]) and design-v3 (+0.27 [+0.06, +0.50]).
- Under TC it is tied with uniform (+0.04 [-0.24, +0.32], clustered).

The author amended the decision rule when its tie-break proved to select for the wrong property, but kept K8 for
consistency with preregistration. Both are preregistered, so the same standard should apply to both. Following K8 adopts
a default that no measurement favours. The zero-cost fix the report itself names is to run K9's three arms by default.

**N3 (major). "RH and TC order the policies oppositely" overclaims, and the TC replay is confounded.** tau = -0.40
[-0.80, +0.40] includes 0 even before clustering. In fact the TC ordering of the page policies is unresolved. The one
TC lead, v0, comes with a volume advantage that TC rewards and RH does not. These are pre-T edges per call (all edges
per call in brackets):

| cutoff | uniform | design-v3 | overlap-first | ring pages | v0 | ring lists |
| --- | --- | --- | --- | --- | --- | --- |
| T-90d | 67 (76) | 74 (89) | 76 (100) | 71 (99) | 136 (161) | 200 (224) |
| T-240d | 56 | 58 | 53 | 43 | 101 | 162 |

Lists keep 71 to 90% of their edges before T, and pages keep 43 to 88%. TC on pages crawled today truncates each
fan's newest-100 page at T. It does not simulate what a crawl at T would have fetched, so per call it disfavours
recent-heavy pages against complete lists. This is not a leak, but it means TC on this pin cannot rank crawl
frontiers. K9's TC leg, which reads H8's cutoffs back from the next pin, carries the same confound.

**N4 (major). K9 is diluted toward its null by design.** With the arms on, R1O owns half of the ring-1 frame. That
half holds about 18k unpaged fans named on 2 or more of the person's lists. At 25k calls a day in equal thirds, R1O uses
them up in about 2.2 days. Over 5 days (about 41k calls per arm), more than half of R1O's pages are therefore s = 1 fans
in hash order, which come from the same distribution as R1U. Scored at n = the smallest arm's calls, R1U minus R1O
shrinks toward 0, and K9's "includes 0" branch becomes likely whatever the truth. Fix: score at R1O's s >= 2 prefix
(and report the prefix curve), or stop at about 2 days for that contrast.

**N5 (minor to major). "Lists never as training edges" is broader than what was tested.** H7 tested list memberships
of paged fans. The author's own reading is that v0's TC lead comes from list-only fans (rows with 2 or more
memberships), and v1 bans those as well. Their effect is untested at a tuned beta: ring lists alone score -0.06
[-0.27, +0.14] under RH and +0.13 [-0.09, +0.37] under TC, both null. The paged-fan claim stands. The list-only-row
claim is unverified.

**N6 (minor). The person diagnostic carries no information.** Only v0 and overlap-first move the person's numbers, by
whole hits (1 hit = 1.6 to 2.5 points on 40 to 64 targets). tau +0.60 with an interval of [+0.32, +0.60], whose upper
end equals the point estimate, reflects the ties and nothing else. It is reported as a diagnostic, which is right.
Nothing should be read into it.

**N7 (minor).** The H6 draw variance is a lower bound (stated). K9 should exclude holdout-file fans from its arms,
although only 1 unpaged holdout fan is in the frontier today (not val). The research folder is still untracked, so the
hashes cannot be anchored. The 25k-calls-a-day crawler sits against the terms constraint in CLAUDE.md, which is the
lead's call and not an ML question.

## Leakage

TC (tc.py) keeps only edges with t < T from every source. List t is mod_date, which is at or after the purchase, so
the filter is conservative and cannot let a future edge in. Case fans' rows are dropped from all sources and rebuilt
from their pre-T history. pop60 counts back from T. The person's later items' list memberships are dropped. RH late
base: reserves are removed from the base, val holdout pages appear only as cases, and hidden pairs are removed from
every source (dg.world). Timing: Addendum 2 was hashed at 20:16 UTC, before late.py's final edit (20:17) and its run
(20:34), and before tc.py's run (20:27). Addendum 3 followed the results and only applies K8 and adds K10 for the next
pin. No leak found.

## What would change the verdict

Upgrade to strong: K9 run with the arms on, scored at R1O's s >= 2 prefix and at n, with fan-clustered two-level
intervals, showing R1U ahead of both R1O and R2 under RH. The TC leg should be prospective, with targets bought after
each arm page was fetched, read at a later pin. Downgrade: if K9 is null at the prefix, v1 reduces to "pages of
ring-1, not lists" with the frontier chosen for cost. That is valid but small.
