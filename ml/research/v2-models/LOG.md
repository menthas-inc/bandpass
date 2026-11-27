# Round 2 log

Newest first. The entry format and the rules are in `../README.md`.

## 2026-11-27 · harness · the benchmark, the training harness and the tracking
Bar (not an experiment): done when (1) the round's release is pinned on the research Volume; (2) the baselines' rows
at three cutoffs are on the leaderboard, forward in time, nothing after the cutoff; (3) each piece of our own code
(the metric, the cases, the carts and masking, the loss) has a test seen failing for the right reason; (4) a ten-fan
overfit run on Modal drives the loss to near zero and every recorded signal is read back from the Volume.
Not in this entry: the nightly ranker's own row, EASE on more albums, a tuned iALS, the nested sizes. They are queued.

## 2026-11-27 · research-key · does the new key read releases and nothing else
Bar: done when a run on Modal reads the newest release's manifest with the key and is refused a write and another bucket.
Ran: `uvx modal run ml/research/v2-models/train/app.py::check` · app `bandpass-research` (ephemeral), CPU, under a minute.
Result: releases `v13`, `v14` listed; `v14`'s manifest read (332,423 fans, 36,930,639 edges, 2,057,548 albums, built
2026-11-27 09:07 UTC); a delete in the releases' bucket: AccessDenied; a list of `bandpass-archive`: AccessDenied.
Reading: the key is scoped as meant. Two things for the benchmark: the data is 65% more fans than the Mac's v18 that
FINDINGS quoted, and the bucket holds only two releases, so a pinned release has to be copied before it is swept.
Also set today: Modal's usage limit, $42.50 (the Starter plan's most).
Next: the benchmark; its first step is the pin.
Findings: the data line (the server's release against the Mac's).

## 2026-11-27 · sign-off · the plan and four decisions
Bar: none (decisions).
Result: the person signed off `PLAN.md` (D5). $100 a month on Modal with GPU (D1); the research key now (D2);
TensorBoard on Modal, no outside service (D6); a depth sample in the crawl, the change to be approved first (D4).
Next: the person makes the key and raises the limit (D2a); the benchmark is built meanwhile, tests first.
Findings: none.

## 2026-11-27 · design-review · the plan against the literature and a cold reader
Bar: done when every design choice in phase 3 either cites what supports it or is an experiment, and the experiment
order is final.
Ran: 18 web searches (summaries, no paper read in full); an independent reviewer given the files and no conclusions.
Result: `02-design-review.md` (15 points and what each changed); `PLAN.md` phase 2 (benchmark, training harness,
recorded signals) and phase 3 (experiments E0 to E9) rewritten.
Reading: the literature's weight is on the measuring, not the model: leakage through derived inputs, repeats
inflating gains, tuned simple baselines, seeds. Three changes follow from it that the first draft lacked: scenes and
codes built as of the cutoff, a mean-pooled baseline and a noise floor before any question, K moved after negatives.
Next: D1, D2, D5, D6; then the benchmark.
Findings: none (published work is not our finding; what we confirm on our data will be).

## 2026-11-27 · cg-spec · the towers and the target, after the person's feedback
Bar: none (design).
Ran: reading. `ml/dataset/build.py` lines 336 to 346 and 545 to 557 (the fold, the buyer counts); six web searches,
read as summaries.
Result: `PLAN.md` phase 3 revised. The fan tower is a set with purchase age as a feature, not a sequence; K fan
vectors, best dot product; the scene path as a collaborative semantic id; no mixture of experts in the CG. The target
is hidden carts, with one knob from random carts to the newest. Buyer counts are already post-fold.
Reading: the a-temporal framing removes the history-length skew of a date cut, and RHCB already matched the forward
order in round 1. The risk it leaves is context from after the hidden cart, which serving never has; the knob tests it.
Next: D5.
Findings: none.

## 2026-11-27 · scope · the person narrows the round
Bar: none (decisions).
Result: one list (For you, web and phone, the server's); Albums, Labels and Fans leave the web for everyone; New to me
becomes a filter; the random slot goes; the browser's graph stays. Two models: one new candidate generator and the
ranker we have. Albums only. No architecture search: one architecture, experiments on inputs, labels and negatives.
Reading: the round's bar is now one number, the ranker's recall@100 with and without the new source.
Next: D5, the sign-off of the architecture and the order of questions in `PLAN.md` phase 3.
Findings: none.

## 2026-11-27 · production-map · which model powers which feature
Bar: done when every recs surface names its model, where it runs and its code, read from the code.
Ran: reading only. `src/recommend/` (`learned.ts`, `model.ts`, `profile.ts`, `slice0.ts`, `likeRead.ts`),
`src/worker/recommend.ts`, `src/sync/lists.ts`, `server/like.mjs`, `ml/local/recs.py`, specs 014 to 021, tag `v2.4.0`.
Result: `01-production.md`. Two places run models (browser, server); both main lists are two-stage; the store's 2.4.0
has neither (`v2.4.0` holds no `learned.ts`).
Reading: a new model enters through the nightly ranker, as a candidate source or as features. Radio has no model.
Next: the jobs diagram and one traced example per surface.
Findings: the production sketch now names what the store carries.

## 2026-11-27 · setup · the log, the findings and the plan
Bar: none (no experiment).
Ran: reading only. `FINAL.md`, `lead/decay`, `lead/scenes`, `lead/slope`, `like/out/result.json`, the v18 manifest,
`ml/data/recs/model/eval.json`, `ml/service/nightly-server.sh`, `ml/local/recs.py`. Not re-read: `r0/` to `r3/`
syntheses in full (taken through `FINAL.md`).
Result: `../README.md`, `../FINDINGS.md`, `PLAN.md`.
Reading: round 1's conclusions are on a graph a sixth of today's and on order-blind models; the nightly ranker (W2) was
never part of it and is now the bar. Listens exist only for listed fans, so listening is a metric and a small personal
layer, not a pre-training target.
Next: phase 1, `01-production.md`. Four decisions wait on the person in `QUEUE.md`.
Findings: created.
