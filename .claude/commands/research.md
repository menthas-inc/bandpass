---
description: Run one ML research session by the routine in ml/research/README.md.
argument-hint: (optional) <what to work on>; default is the top of the round's queue
---
Research session: **$ARGUMENTS**

The routine and the entry format live in `ml/research/README.md`. This command is its order of work, not a second copy: where they differ, the README wins.

1. **Read first, in this order:** `ml/research/README.md`, `ml/research/FINDINGS.md`, then the round in progress (the folder under `ml/research/` that holds a `QUEUE.md`): its `QUEUE.md`, `PLAN.md` and the last three entries of `LOG.md`.
2. **Pick the work.** The argument if one was given, else the top of "Next" in the queue. If it is blocked by a line under "Waiting on the person", ask that decision with the question tool, recommendation first, and take the next unblocked item meanwhile. Say in one line what you are taking and why it is next.
3. **Check it against FINDINGS.** If a finding already answers it, say so with the line's number and stop: that is a result. If the work would overturn a finding, name it in the bar.
4. **Write the bar before any run:** the entry's first two lines in `LOG.md` (question; baseline, metric, protocol, release, drop rule), committed on their own. No bar, no run. For work that is not an experiment (a diagram, the harness), the bar line says what done looks like.
5. **Run it:** the small slice for bugs only, then the learning curve at nested sizes; a small slice never ranks or kills a model. One variable per entry. A side idea goes under "Parked" in the queue, not into the run. A run estimated at an hour or more: prove its first real output end to end and arm a stall watch before leaving it. State what each run cost.
6. **Close the entry** from the run's own artefacts (a path, never a remembered number): result with its interval, the reading (why we think it came out this way), one Next. Add to the round's `NOTES.md` what the curves showed about how the model learns: architecture and training observations for the person's intuition, with the numbers.
7. **Keep the files true, in the same commit as the entry:** `FINDINGS.md` (add, or strike with a date; say "none" in the entry if nothing changed), the leaderboard once it exists, and the queue (done lines out, order revised, new decisions under "Waiting on the person" with a recommendation).
8. **End with three lines to the person:** what was learned, what changed in FINDINGS, what is next. A failed or unfinished run still gets its entry.

Stop and ask, never proceed, when the work would: put a model into the night or change what a device is served; change the crawl's policy; open the test window; exceed the budget in the queue's decisions; or touch the research dataset's files (never delete, move or overwrite them). Those are ship gates: the README says what each needs.

If the routine itself got in the way this session, say how in the closing lines and propose the change to the README.
