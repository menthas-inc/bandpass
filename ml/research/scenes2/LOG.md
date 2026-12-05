# Scenes round log

Append-only. One entry an experiment: its bar first, then what ran and what it showed.

## 2026-12-05 · the round opens

The person chose Plan B (`PLANS.md`, round 2) to run first and Plan C after it, inside recs v2. Two rules for this
round, theirs: search by successive halving (one pass over the space, keep the winners, run them again, drop the
losers), not by averaged intervals over many runs; and build for Modal's limits (data built once and reused, short
arms, nothing that a taken-back container starts again from nothing). The plan is `PLAN.md`, the work is `QUEUE.md`.

## 2026-12-05 · tasks 1 to 3: the cut, the measures, the arm

Bar: each module's test red for the right reason first, green after, one mutation caught. `cut.py` (a fan's ten by
G-test splits of the tree), `metrics.py` (lift, band blobs, largest leaf, best-match Jaccard, kept) and `arm.py` (Leiden
leaves by bisection on the resolution, kept once a graph and a resolution; a Leiden tree and a Paris linkage tree; the
sample's mean lift, the person's cut and the kill rules' inputs; a result on disk answers a rerun without the data).
On a planted catalogue of 3 genres by 2 scenes (900 albums), both builders find the six scenes; the linkage tree joins
them into the three genres, the Leiden tree stops at its `top` of 12 and puts all six under the root; mean lift 1.67 for
both (fans who live in one scene). Leaf count is counted over clusters of 5 or more albums on a large graph. Not yet
run on real data: task 4 builds it after the night of 2026-12-06.

## 2026-12-05 · task 5: the halving driver and the Modal app

`halving.py` (the top quarter by lift among the arms no kill rule broke, at least one; a round reads the month's
metered spend first and does not start at its line or when the spend cannot be read; test red, then green, the kill
filter's removal caught) and `app.py` (`bandpass-scenes2`: one function an arm, 4 cores, two retries, kept results on
the research Volume; the first arm of each set of leaves runs before the rest so no two containers make the same
leaves; `round_a`, `again`, `first`). The app loads and lists Round A's 30 arms; it has not run on Modal: it waits for
task 4's data.

## 2026-12-05 · task 6: the review page, local

S1 answered by the person: local now, `/ops` later, no deploy a set. Built as a small Node server on this Mac
(`review/server.mjs`, 127.0.0.1:8787, the port the development build already names) serving `review/page.html`: a set
is a JSON file in `review/sets/` (git-ignored: it holds the person's own albums), every answer one line appended to
`<set>.answers.jsonl`, the page resumes at the first scene unanswered. Playback is Bandcamp's embedded player for the
album in focus; the extension is not touched, so no build or reload between sets. Keys: arrows move, `y`/`n` an album,
`1`/`2`/`3` the scene (yes, partly, no), `r` a name, `1` to `6` the intruder, Enter next, `[` back. Server tests red then
green, the origin check's removal caught. Live in the built-in browser on a demo set from the discover fixture: every
key saved and read back from the file; a press of the player's play moved the keyboard into Bandcamp's frame and the
page took it back, the album kept playing while an answer was given (the first build reloaded the player at every
answer, fixed). Not built: the "pick an arm" question (Round C's third), added when the sets are written.
