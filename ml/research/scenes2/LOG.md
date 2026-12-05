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

## 2026-12-05 · task 4 and the first arm: data built, three fixes before Round A

Data (`app.py::data_build`, v23, models `t-20261203-951d3fda` as a and `t-20261205-a0af554e` as b, about 15 minutes):
880,811 albums (median 14 buyers, 522,909 under 20; label known on 18%); co-purchase at 50 with 1,327 albums with no
co-buyer among the training fans (6,892 thirty days earlier); near-a with 57,347 albums the older model did not know,
near-b complete; two samples of 2,000 validation fans (median 85 purchases before the cutoff, 3 to 4 in the 30 days
after, about 15,500 in all each); the person's 1,438 albums. The combined graph first dropped the co-purchase row of
every thin album near-a did not know (56,689 empty rows); fixed, 432 now.

The first arm (co at 25, 1,000 leaves, Leiden tree), 38 minutes: Leiden takes about ten minutes a run on the whole
graph. It was killed once by Modal (the heartbeat starved while Leiden held the interpreter); arms now run in a child
process. Its result, not a finding (the tree was flat): lift 0.129, cut size 2.1, largest leaf 4.0%, 41% of leaves one
band's. Three changes before Round A, none tuned on its lift:
- an album with no edge is in no leaf (`unplaced`), instead of a leaf of one at every level of the tree;
- the resolution search stops where the count no longer moves and stays within 1e-4 to 1e4 (the tree step had run γ to
  1e-42 and merged every connected leaf into one node);
- the band-blob kill is the share of *albums* in leaves one band holds over half of, over 10% (it was the share of
  leaves: most of those 41% are one-band leaves of 10 to 50 albums, a real thing that costs little). Both are reported.

Bar for Round A (written before it runs): rank the 30 arms by mean lift on sample a among those no kill rule takes
(fewer than 300 leaves, a largest leaf over 5% of albums, over 10% of albums in one-band leaves); the top quarter
(8) go on to Round B. The round is dead if no arm passes the kill rules, or if the best lift is under 0.1 (a cut that
predicts the next purchases barely better than everyone's spread).
