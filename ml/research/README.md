# ml/research: the research log

What we know about recommending music on Bandpass, how we came to know it, and what we are testing now. Read
`FINDINGS.md` before proposing anything: most first ideas are already in it, with a number.

## Layout

| Path | What |
| --- | --- |
| `FINDINGS.md` | The current understanding: what worked, what did not, why we think so, and the open hypotheses. One page, kept current. |
| `v2-models/` | The round in progress (from 2026-11-27): `PLAN.md` the phases and gates (stable), `QUEUE.md` what is next and what waits on the person (changes daily), `LOG.md` the dated entries (append-only), `bench/` the benchmark, `train/` the model and the Modal app (its docstring lists the commands), `LEADERBOARD.md` drawn from `leaderboard.jsonl`, `progress.html` the round on one page (recall@300 of every arm in the order the experiments ran, with filters; open it in a browser; an experiment's arms are added to its `ROWS` by hand when its result is written), `04-candidate-model.md` the closing review of the candidate model's first iteration (2026-12-01), `NOTES.md` how the model learns (what each experiment's curves showed: for intuition, not results), `<slug>/` one folder an experiment (its `spec*.json` and `summary-*.json`). |
| `r0/` to `r3/`, `final/`, `FINAL.md` | Round 1 (2026-10-17 to 10-19): four sub-rounds, then the locked bucket opened once. History; `FINAL.md` is its summary. |
| `v3-2x/` | Round 3 (2026-12-08 to 12-14): the person's ask for twice as good. `PLAN.md`, `QUEUE.md`, `LOG.md`; `a-cg/`, `a-rank/`, `a-like/`, `b-all/` the experiments. Closed: the timed candidate model and five more sources in the night, a fused engine for Like this. |
| `scenes2/` | The scenes round (from 2026-12-05): a global scene tree cut per fan. `RESEARCH.md` and `PLANS.md` the background and the three plans, `PLAN.md`, `QUEUE.md`, `LOG.md` as for any round. |
| `lead/` | Three one-off studies after round 1: `decay`, `scenes`, `slope` (the crawl at 200,000 fans). |
| `like/` | The offline check behind Like this (spec 019 AC-0). |
| `compute/` | The compute plan that led to spec 022. |
| `PINS.md` | Old snapshots as prefixes of the live database. |

A new round gets its own folder beside `v2-models/` with the same two files.

## The routine

`/research` runs a session by this routine (`.claude/commands/research.md`).

Who does what: **the person** picks the questions, orders the queue and decides at the forks (what ships, what the
budget is, what the crawl may do). **The agent** runs the experiments, writes the entries and keeps the three files
true. Neither holds the state in their head: a session that starts cold must be able to continue from the files alone.

**A session starts** by reading `FINDINGS.md`, the round's `QUEUE.md` and the last three entries of `LOG.md`. It takes
the top of the queue unless the person says otherwise.

**An experiment** is one hypothesis, one entry, one run:
1. Write the entry's first line (bar, metric, drop rule) and commit it. This is the pre-registration, and it is short.
2. Run it on the small slice for correctness only: it trains, the loss falls, it can overfit a handful of fans, the
   baselines' rows come out as known. **A small slice never kills a model**: capacity shows its value only with data,
   and the winner here has already changed with graph size once (BLEND at 34,500 fans against 5,000).
3. Models are compared by their learning curves: the same model at nested sizes up to the full release (fans sampled
   whole, never single purchases), and at two capacities at full size. A model dies when it is below the bar at full
   size and its curve is no steeper than the bar's. A run of an hour or more: its first real output is read back and
   proven before walking away, and a watch is armed for a stall.
4. Finish the entry: the result as written by the run (a path, not a memory), the reading, one Next. What the
   curves showed about how the model learns (what moved first, what stalled, what a signal meant) goes in the
   round's `NOTES.md`: the person reads it to build intuition for the task.
5. Update `FINDINGS.md`, the leaderboard and the round's `progress.html` in the same commit. Move the queue.

**An idea that arrives mid-experiment** goes to the queue, not into the run. One variable changes per entry.

**A tuning pass** names its search method in its bar and why (the person, 2026-12-02: "we should use more efficient HP
tuning methods when it's feasible, like bayesian or grid"): Bayesian optimisation in parallel batches when a trial is
expensive and the settings interact, a grid when the space is small or the shape of the surface is the point; not
one change at a time. It tunes on fans that are not the benchmark's, logs every trial, and scores its choice on the
benchmark once.

**A search over models or settings is successive halving** (the person, 2026-12-05): "it's rare that a model performs
20% better at random, it's common for it to perform +1% at random". One pass over the whole space on one sample; keep
the top quarter and drop the rest; run the winners again with more (another sample, the next measure, the person's
eye); keep the top again. Losing a good configuration this way is accepted. Repeated runs to draw an interval are kept
for separating the last two, when they are close, and for a ship gate.

**Built for Modal's limits** (the same day): what is slow is built once and reused by every experiment (datasets,
graphs, tables, fan samples), on the research Volume with a manifest; an experiment is a short function that writes
its result under its own name and is skipped when that result exists; a long build writes each piece as it finishes
and starts from what is there. A container taken back costs one short function, never the round.

**A session ends** with the log entry written even if the run failed, the queue re-ordered, and anything only the
person can decide added under "Waiting on the person" with a recommendation.

**At a ship gate** (a model going into the night, a crawl policy changing) and only there: the test window is opened
once, an independent reviewer reads the entry and the code without the conclusion, and the person decides.

**Once a week:** the person and the agent read `FINDINGS.md` top to bottom, strike what no longer holds, and re-rank
the open hypotheses by what each would change if true, over what it costs to find out.

What this routine is built to prevent, since each has happened here or happens to agents:
- a result that confirms the hypothesis because no bar was written first;
- a negative result that was never logged and gets run again;
- a number quoted from a note instead of the artefact;
- a long run found broken at its end;
- a round that drifts because every side idea was chased;
- a bug in the training data mistaken for a property of the model (round 1's largest effect was one line).
- a score that exists only at a checkpoint chosen on the fans it is scored on, and a file named "last" that is not the
  last step (round 2, 2026-12-01: no run had kept the weights the night would serve, and the final was trained again).
  A harness's first test reads the saved checkpoint's step and where the scored list comes from.

## Before anything runs on Modal

Modal can take a function's container back at any time and starts the function again with the same input, as often
as it happens (its documentation, read 2026-12-03). Only a CPU function can opt out (`nonpreemptible=True`, three times
the price of its CPU and memory); a GPU function cannot. Its limit of time is per start. What that has cost here:
R5b (2026-12-02), a pass that held hours of fits in one container and began again from nothing twice: $52.69 against
about $28 budgeted and no result; one training of an hour, 37 minutes in (2026-12-03).

So, before a launch, each function it will run is one of these, and the entry's "Ran" line can say which:

- **It keeps what it finishes, by its job, and reads it before working.** A table, a list, a fit, a tried setting
  (`rank_table`, `cg_lists`, `rank_fit`, `rank_tune`): started again, it does only what is missing.
- **It goes on from where it was.** A training keeps a checkpoint every few epochs and resumes from it
  (`ml/cg/run.py`, `keep_every`); the card's `resumed_at` says when one did. A resumed run ends on the same step but not
  on the same weights to the bit: say so where two runs are compared seed for seed.
- **It only directs others, and opts out.** `rank_tuning`, `rank_bo`, `rank_experiment` are `nonpreemptible`: they use
  almost nothing, and one taken back cancels everything under it.
- **It is short enough to lose whole,** and the entry says how long that is.

And every pass counts its starts and refuses one too many (`rank.started`; the jobs' runner and `cg.weekly` do the
same in production), so a loop ends by its own count, not by the bill. A new long function that is none of the four
is not launched. The watch on a run ends on the app's own state and on the month's metered spend, with a cap under
the person's line: `python3 ml/research/watch.py <app id> <cap $>` beside every launch.

## The rules of the log

1. **Write the bar before the run.** Every experiment's log entry starts with the question, the baseline it must beat,
   the metric, and what result would make us drop it. Three lines, not a document. A result with no bar written first
   is exploratory and is tagged so.
2. **Every number is a paired difference with an interval**, against a named baseline, on a named release and protocol.
   Absolute levels are context: they move with the graph and the protocol.
3. **A dead end is logged the same day**, with why we think it died. A negative result nobody wrote down gets run again.
4. **`FINDINGS.md` changes in the same commit as the entry that changes it.** A superseded line is struck through with a
   date and a pointer, not deleted.
5. **Each finding carries its strength:** `locked` (pre-registered, held-out fans, opened once), `val` (validation
   fans, pre-registered), `exploratory` (seen, not pre-registered), `prod` (the nightly's own gate).
6. **One command reproduces an entry:** the commit, the dataset release and the command line are in it.

## A log entry

```
## 2026-11-27 · <slug> · <one-line question>
Bar: <baseline>, <metric>, <protocol>, release v<N>. Drop if: <rule>.
Ran: <commit> · <command> · <where, how long, what it cost>
Result: <paired difference [interval]>, <n cases>. <table or path to it>
Reading: <why we think it came out this way; what it rules in or out>
Next: <the one thing this unblocks or kills>
Findings: <the line changed in FINDINGS.md, or "none">
```
