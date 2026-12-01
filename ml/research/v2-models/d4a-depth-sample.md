# D4a · The depth sample: the planner change, for approval

**Approved by the person, 2026-12-01, with three answers, and built the same day** (`ml/policies/ring1/run.py`,
`docs/tech/decisions.md`): (1) a fixed count once the frontier runs out: "okay"; (2) "cap at 3000 items"; (3) uniform
over all buckets: "okay". As built it differs from the diff below in three ways. One rule covers both of question
1's cases: **1,000 picks a day** (`sample_day`, the lever; 0 is off), eight a cycle, taking the place of a full
cycle's last picks and added when the frontier is empty; 3% of today's picks was about 1,030 a day, so the share
and the fixed count were the same number. A fan is read to **30 pages** (3,000 purchases). A page the old depth
already asks for in the cycle is not asked twice. The rest of this page is the proposal as it was written.

A proposal, 2026-12-01. Nothing is changed and no crawl command was run. D4 decided "a depth sample in the crawl, a
few percent of calls, uniform fans; the exact change is approved before it runs"; this is that exact change. Why:
depth went to zero because old purchases dilute the walk (N6); a model that reads order may want them (PLAN.md,
phase 5, item 2), and testing that needs whole histories for a uniform sample of fans, not for the heaviest buyers.

Checked against the source by the session's lead: every file and line cited below. Not checked by the lead: the
counts read from the planner's state and log (the picks a day, the sample's sizes, when the frontier runs out); they
are the drafting agent's, read-only, and are marked "counted".

## 1. What changes

`ml/policies/ring1/run.py`: the end of `plan()` (line 314, `return out[:room]`), one clause in `unask()` (217 to
222), one self-check case (red first), and one key in `ml/crawler/server.mjs:44` (`LEVER_RANGE`). No new call type:
it reuses the `depth` pick (`collection_items` paged from the last item's own token), logged with parent `S`.

```diff
+SAMPLE_FRAC = 0.03    # a read fan is in the sample when hv("sample", fan) < this
+SAMPLE_SHARE = 0.03   # of each cycle's picks
 LEVERS = {..., "sample_share": SAMPLE_SHARE}
 def plan(st, room, now, lv=LEVERS):
-    return out[:room]
+    out = out[:room]
+    smp = sorted((h, f, p["pages"]) for f, p in st["paged"].items() if p["more"] and p["token"]
+                 and (h := hv("sample", f)) < SAMPLE_FRAC and ("depth", f, p["pages"]) not in tk)
+    n = min(len(smp), round(lv["sample_share"] * len(out)))
+    return [("depth", f, k, 0, "S", round(h, 6)) for h, f, k in smp[:n]] + out[:len(out) - n]
 def unask(st, waiting):   # a failed sample page is asked again the next day
+    ... or k == "depth" and f in P and P[f]["pages"] == x
 # server.mjs:44 LEVER_RANGE: + sample_share: [0, 1]
```

There is no daily budget in the code (`DAILY = 10 ** 9`, run.py:66): the brakes are the queue cap (1,000, run.py:65)
and the service's rate. Counted from the planner's `log.csv`, the last seven full UTC days averaged 34,390 picks a
day (median 27,765, from 129 to 74,112), so **3% is about 1,030 calls a day**, eight in a five-minute cycle. A
sample fan advances one page a cycle, as depth does today.

## 2. How the sample is drawn

- **Rule:** a read fan is in the sample when `hv("sample", fan) < 0.03`, the file's own hash (run.py:90: md5 of
  `ring1:sample:<fan id>`). Lowest hash first, no page cap (`depth_max` does not apply).
- **Uniform:** membership depends on the id alone, never on purchases. Fans read later join by the same rule.
- **Counted today:** 11,725 sample fans among 387,245 read. 6,664 show their whole history on the first page and
  1,000 were read to the end earlier: in the sample at no call. 4,061 are left to read, 147 of them part-read.
- **Calls a fan:** the median fan needs none (57% of read fans hold 100 purchases or fewer). For a uniform fan the
  95th percentile is not known: the crawl stores no collection total. The 32,579 fans read to the end so far were
  chosen most-overlap-first and took 5.3 extra calls on average (median 3, longest 50 pages). Working figure 3.3 to
  5.3 calls a fan to read; the sample's first week measures it.
- **When analysing a part-read sample:** only fans below the lowest unfinished hash. Above it, finished fans lean
  short.

## 3. What it yields

- 7,200 calls a week finish 1,360 to 2,190 fans of over 100 purchases; the whole 3% sample takes 13,400 to 21,500
  calls, two to three weeks at last week's volume.
- "Large enough" here means a paired difference of 0.5 recall@300, with and without old purchases, falls outside
  the interval, on validation fans with over 100 purchases. The whole sample holds about 1,007 of them: about ±0.5
  on the bucket, ±0.7 on the select half. (Scaled from W14's interval; an estimate.)
- **The crawl is about a week from the end of its frontier** (counted: 35,183 ring-2 fans and 193,132 albums'
  details left). After that the planner queues refreshes only, about 2,650 a day, and 3% of that is 80 calls a day.
  As written, this rule buys about 7,000 calls, a third to a half of the sample, then nearly stops. Question 1.

## 4. The benchmark

Locked fans are in the sample. Buckets are `md5(str(fan)) % 100` (`bench/bench.py:23`); the sample hashes another
string, so it is independent of them (counted: 7,150 train, 2,314 validation, 2,261 locked). Deeper pages hold only
older purchases: they change histories, never targets, and open nothing in the test window. Leaving locked fans out
would make their histories differ from validation's. D7 is untouched.

## 5. What it costs

The day's total does not change: the sample replaces a cycle's last `n` picks and adds none. Those are ring-2 first
pages and release details, about 515 calls a day each (shares 44.8% and 45.0% become about 43.3% and 43.5%;
refresh 10.2% unchanged). Same endpoint, pacing and upload as today.

## 6. How to undo it

Set `sample_share` to 0 (`POST /api/policy`; read every cycle). Queued jobs still run, fetched pages stay, part-read
fans are simply not in the complete set. Starting it needs a planner restart and a crawl-service restart, and an
entry in `docs/tech/decisions.md`, whose 2026-11-20 entry says the crawl "reads no deeper pages".

## 7. For the person

1. When the frontier runs out, does the sample stay at 3% of what is queued (about 80 calls a day) or get a fixed
   count, say 1,000 a day? Recommended: the fixed count, or the sample never finishes.
2. Whole histories with no cap, or five pages at most? Recommended: no cap (unbiased; the longest so far is 50
   pages). Note the model reads the newest 256 purchases today (`train/run.py`), so only pages 2 and 3 reach it
   until that is lifted.
3. Uniform over all buckets as D4 says (60% of the calls go to training fans), or more in validation and locked for
   a tighter comparison a call? Recommended: uniform.

Not verified: the calls a fan and the 95th percentile for a uniform fan; the share of sampled fans who are cases
(a proxy from purchase rates); the precision scaling; the run-out date (counts over a five-day mean of a volume
that swings from 129 to 74,112 a day). The pseudo-diff has not been run; if old depth is ever turned back on, the
same fan and page could be picked twice in a cycle and needs a dedupe.
