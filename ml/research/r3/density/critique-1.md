# r3-density, critique 1

Reviewer: critic 1, 2026-10-18. Pin `crawl-20261018T183556.db`. My reruns are in `critic1/` (scale.py, quick.py,
h4post_ci.py, lists_beta.py). They make 0 calls and reuse the author's `dg.py` and world pickles unchanged.

## Verdict: promising

**What survives:** the preregistered K4 result. Ring v0's buyer lists buy k-core edges and no ranking, so stop v0. I
also confirmed that pages of buyers of the person's items beat overlap-first pages per call, at the scale v1 will
actually run. The margin there is small.

**What does not survive as stated:**
- v1 as a distinct policy.
- Its 25% depth share.
- The "+1.01 over overlap-first" headline.
- The "lists never as training edges" rule as a general fact.

## What I checked and found

### 1. The v1 replay does not simulate v1's depth (major)

Background:
- The depth-probe second pages are 458/500 holdout fans' second pages.
- B0 removes the whole uniform pool, so those fans' first pages are not in the base until the uniform share happens to
  add them.

In `h4v1.py`, the share of "second pages" whose fan has no first page in the graph:

| calls | orphan second pages |
| --- | --- |
| 500 | 94% |
| 1,000 | 78% |
| 1,600 | 68% |
| 3,000 | 24% |

So the replay's "depth" is mostly fan-out to the same uniform population, using older items. It is not v1's rule, which
gives the next page to an already-paged fan.

My rerun used true depth: the depth fans' first pages stay in the base. Over about 31k paged fans:
- v1 minus uniform is +0.05 [-0.18, +0.29] for RP3*.
- On the train bucket the author's own figure is -0.00 [-0.10, +0.10].

DEPTH_SHARE = 0.25 has no measured support either way. H3 found a tie too.

### 2. The preregistered decision rule picks design-v3, not v1 (major)

The prereg says:
- v1's mix is the policy with the highest delta at 3,000 calls.
- When intervals overlap, 10-core edges per call break the tie.

Here design-v3 is at +1.67 and uniform at +1.61, and their intervals overlap. The tie-break then gives design-v3, with
37 against 19 edges per call.

The contrast that was not reported:
- v1 minus design-v3 is +0.24 [-0.29, +0.79] on val at 3,000 calls.
- On train at 1,500 calls it is -0.01 [-0.24, +0.23].

The report presents v1 as the winner. Under the author's own rule it is not separable from design-v3 or uniform, and
the rule picks design-v3.

### 3. Scale: B0 has 5k fans, v1 starts from 39k (major, partly answered by my rerun)

Every policy comparison ran from B0 (5,005 paged fans), and H2 shows the per-call value falls with size. I reran the
comparison from a late base: the full pin minus the compared pools and minus the bg-ring lists, about 31k paged fans,
at 1,500 calls a policy, 928 val cases.

| RP3* minus pop, gain | points |
| --- | --- |
| uniform (5 draws) | +0.37 to +0.49 |
| v1 (true depth) | +0.43 [+0.24, +0.64] |
| design-v3 | +0.39 [+0.20, +0.59] |
| ring pages (v0's last 1,500) | +0.25 [+0.10, +0.43] |
| overlap-first (last 1,500) | +0.15 [+0.04, +0.27] |

Paired contrasts:
- v1 minus overlap-first: +0.28 [+0.06, +0.50]. With rp3 (beta 0) it is +0.27 [+0.05, +0.48].
- uniform minus overlap-first: +0.23 [+0.02, +0.45].
- uniform minus ring pages: +0.13 [-0.10, +0.36].

What this means:
- The direction holds at scale.
- The margin over overlap-first is about a quarter of the B0 figure, and its lower bound sits near zero.
- Uniform cannot be told apart from ring-2 pages at the scale v1 will start from.

### 4. The intervals leave out crawl-draw variance (major)

Each policy is a single fixed order, and the bootstrap resamples cases only. Across five uniform draws at the late
base, the spread is comparable to the margin over overlap-first (+0.23):
- RP3*: from +0.37 to +0.49, sd 0.05.
- rp3: from +0.17 to +0.49, sd 0.12.

H3 already showed the same thing: the fan-out sd over draws (0.063) is about the size of the effect (0.077).

### 5. The list harm depends on the ranker (major)

H4-post was not preregistered and was reported without an interval. My interval for RP3* is -0.85 [-1.07, -0.62] at
3,000 lists, which is real for RP3* at beta 0.25.

The same graphs give different answers at other betas:

| beta | change with lists |
| --- | --- |
| 0 | -1.31 [-1.60, -1.02] |
| 0.5 | -0.13 [-0.27, +0.00] |

Lists mostly inflate the degree of popular albums, and a stronger popularity penalty absorbs that. "Lists never as
training edges" is therefore a statement about an untuned ranker. It is not established as a property of item-side
census sampling. With lists in the graph, tune beta before deciding.

### 6. The kill criterion is not independent of the evidence (major)

"On the next pin's train-bucket fans, v1 minus overlap-first" would rerun the same logged pools from the same B0 on the
same holdout fans. That is nearly the same experiment, so it is almost guaranteed to pass. It cannot kill anything.

A decisive test that costs no extra calls: v1 alternates arms by a hash of the frontier fan, for example 50% ring-1
pages and 50% overlap-first or ring-2 pages, logged as arms. On the next pin, score each arm's added pages from a common
base on val uniform fans, with intervals that include the draw variance. The TC part is reasonable but untested.

### 7. Same population, and the person not computed (major, acknowledged)

The pool and the cases are both uniform buyers of the person's items. That fits the brief's "around the person", but
it is partly tautological: the best pool for random buyers is random buyers. Transfer to the person is not computed,
not even as a diagnostic.

### 8. Recommendations for the extension's limits rest on untested pieces (major)

The recommendations are a Normal fan cap of 15,000 and 30 fans per list. They rest on:
- H2's random subsamples of a graph that was itself chosen by policy;
- H5, which is formally untested, with coverage of 0.60 to 0.89.

The on-device cost was not measured: about 10,000 more page calls per user, and RP3 over 15k fans in the browser. The
extension runs as the user against Bandcamp, and its terms forbid bulk automation, so that call volume is a product
decision.

### 9. The preregistration cannot be verified (minor)

- `out/prereg.sha256` was written at 14:57 local time.
- That is after H1 (log at 14:50) and H2 (log at 14:55) ran, and the file it hashes already contains Addendum 1.
- The folder is untracked by git.
- H4 started at about 14:56, so K4 very likely predates its result, but that cannot be proven.

### 10. Smaller points

- Only `outcome='ok'` answers count as calls. Holdout and the policy pools show 0 empty pages and 1 failed job, so
  failures do not bias the per-call figures. Checked, no issue.
- Locked-bucket fans' pages enter training graphs as uniform-pool pages. They are not used as cases, so the bucket is
  not opened, but say so.
- The ranker is frozen from round 2 and untuned, and EASE is missing beyond a quarter of the fans. The crawl ordering
  depends on the ranker (point 5).
- TC is untested everywhere.

## Leakage

These were checked in code:
- `dg.world` hides a seeded 20% of each val case's first-page albums, excluding the person's albums, and removes the
  hidden (fan, album) pairs from every source: first pages, deeper pages and lists.
- `dg.graph` drops every row a case fan has (pages, deeper pages, list memberships) and rebuilds the row as the visible
  history only.
- `rp3` zeroes the case's own row and subtracts it from the item degree.
- Reach counts other fans only.
- The val cases are never in any replay pool. The train confirmation uses the train bucket with val and locked pages as
  the pool.

No global time cutoff is applied: this is the RH protocol, which the steer allows for comparison, and TC was not run. I
found no leak.

## What would change my mind

To upgrade v1 to "strong", I would need a prospective, arm-randomised comparison inside the background crawler, with
intervals that include the draw variance, showing ring-1 pages beat overlap-first and ring-2 pages per call at the
39k-plus scale.

The lists rule would need to hold under a beta tuned with the lists in the graph.

If either test comes out null, v1 reduces to "pages, not lists": a valid but small result.
