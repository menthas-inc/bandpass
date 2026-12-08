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

## 2026-12-05 · Round A read early, and the person's first review of the leader

Round A (sample a). The 13 linkage arms whose leaves were kept ran beside the driver; the driver was stopped at the
person's word once the leader was clear, with some Leiden-tree arms at 3,000 and 10,000 leaves unrun (no linkage arm
above 1,000 leaves passed). Lift by graph at 1,000 leaves, linkage tree: both 50 **1.378** (cut 9.1, passes), near-a 25
1.30, co 25 0.29, co 50 0.29; near-a 25 with the Leiden tree 1.20. Every arm at 3,000 or 10,000 leaves either fell
under 0.13 or was killed by the band-blob rule (both 50 at 3,000: 1.218, killed). Finding: the tree builder matters as
much as the graph; co-purchase alone never passes 0.3. Not yet known: stability (Round B), the unplaced-album bias of
near-a (57k albums it never knew), a second sample.

The person's review of the leader (both 50, 1,000 leaves, linkage), their ten nodes, judged by recognition with a
name, a sentence and tags on each screen (names by an agent from top artists, albums and tags; checked against the
dump). The first page took no answers (screen ids with a letter were refused; fixed, test red then green, and every
real target shape posted through a copy). Then judged together in chat, the person's words kept verbatim beside the
keypresses (`review/sets/<set>.notes.jsonl`, not in git):
- 8 of 10 are scenes the person has, names right or close: UK bass and UK electronic (renamed), groovy tech and
  minimal house, the prog and trance revival, newer rominimal, hypnotic deep house and techno ("makes a lot of sense"),
  older rominimal, UK minimal deep tech, the lo-fi house label family.
- 2 are partly: the 33k catch-all is "housy deep house" with a dark techno record in it; the ghettotech node is "really
  two separate clusters, booty and ghettotech, then electro".
- 12 of the 120 shown were marked out. The pattern: house and deep-house records sitting in minimal or techno nodes
  (three), and one artist on the border of two neighbouring house nodes, which the person would move.
Reading: at 1,000 leaves the person's cut is about right in eight places and too coarse in two; a cut that may go one
level deeper where a node holds two styles is worth testing before more leaves. Next: Round B's stability, then the
same review on the runner-up for a side-by-side.

## 2026-12-05 · Round B: the leader holds on sample b, and no arm is stable

Sample b, 1,000 leaves (lift, cut size): combined on the newer model (both-b) **1.353** (9.1); combined (both) 1.333
(9.2; 1.378 on sample a); near-b linkage 1.29; near-a linkage 1.253; near-b Leiden tree 1.239; near-a Leiden tree 1.223;
combined a month earlier (both-30a) 0.97 (2,096 albums unplaced: no co-buyer yet a month back). None killed. The
combined graph leads on both samples; the newer model's rows help a little.

Stability (`rounds/B-stability.json`; best-match Jaccard, Hennig: 0.75 stable, 0.5 dissolved):
| pair | leaves median | leaves ≥ 0.75 | person's ten ≥ 0.75 | ≥ 0.5 |
|---|---|---|---|---|
| both → both-b (a retrain) | 0.25 | 8% | 0 | 3 |
| both-30a → both-b (a month and a retrain) | 0.24 | 8% | 0 | 5 |
| near-a → near-b, linkage | 0.17 | 1% | 0 | 0 |
| near-a → near-b, Leiden tree | 0.17 | 1% | 0 | 1 |
Reading: the leaves are not stable under any change, and a retrain alone moves them as much as a month of purchases
and a retrain together. both and both-b share every co-purchase row and differ only in the rows of albums under 20
buyers, yet their leaves meet at a median of 0.25: the partition at this resolution is fragile in itself, not only
moved by new data. The combined graph is the steadier of the two families (3 to 5 of the person's ten at half or
more against 0 to 1). Next, in order: the two-stage atlas on both-b (sub-leaves, the person's split rule) for review,
and a warm start (next week's Leiden starting from this week's leaves) measured on the same pairs, which is the
direct fix for a fragile partition if it keeps the lift.

## 2026-12-05 · Two-stage on both-b: sub-leaves and the person's split rule

both-b, 1,000 leaves (974), linkage, with 11,724 sub-leaves (Leiden inside each leaf at about 100 albums) and the cut
by the person's rule (a node splits only where a second child holds 30% or more of the fan's purchases in it; all in
one child moves down). Lift, cut 10: **1.446** on sample a, **1.373** on b (the same graph without: 1.353 on b). Cut 20:
1.357 and 1.278 (more nodes spread each fan thinner; not comparable with cut 10). No kill.
The person's 20 at cut 20, named by an agent from the dump (checked: shall-not-fade 74%, XLR8R+ 56 albums): the big
three now hold 210, 180, 162 (UK bass; prog revival; tech house), and new nodes appear where the person said two
genres sat together: broken beat and Detroit soul house, emotive deep house (Smallville, Aniara, Dial), jackin'
Chicago house, Berlin/Paris minimal house, raw deep house, speed garage, braindance, electro. The agent's reading of
the person's two complaints: house out of minimal and techno mostly answered (the rominimal node is still 61% tagged
house); booty and ghettotech apart from electro not answered (no booty or ghettotech node in the 20, electro alone
is). Weak nodes: an XLR8R+ subscription series (not a scene), a big-name catch-all, a Shall Not Fade label node, two
rominimal nodes split by label. The person's review of these 20 is next.

## 2026-12-05 to 12-06 · what freezing the atlas costs, and what a warm start buys

Bar: the frozen atlas (`both`, two-stage, cut 20) placed with `both-b`'s own neighbour lists (`place.py`, the
person's rule: unplaced joins the sub-leaf most of its neighbours sit in; placed moves only when a different
sub-leaf holds two-thirds or more) against the fresh `both-b` two-stage arm's own lift (1.357 a / 1.278 b, cut 20,
"Two-stage on both-b" above). Drop the plan if placing costs lift it cannot afford, or if a warm start (`warm.py`:
the leaves step started from the frozen atlas's own leaves, `leidenalg`'s `initial_membership`, everything below
unchanged) does not fix the churn a retrain causes (Round B: median leaf Jaccard 0.25, the person's ten at half or
more only 3 of 10).

Ran: this commit · `uvx modal run --detach ml/research/scenes2/app.py::freeze_and_place --build v23` and
`::warm_start --build v23` · v23, CPU only, about $0.3 all in (billing summary before and after: $182.44 to
$182.98). The first `warm_start` launch ran the warm Leiden call in-process and was killed by Modal's heartbeat
timeout (900s) exactly as the first real arm had been, 2026-12-05; fixed by giving `warm.py` the same
subprocess entrypoint `arm.py` already has, and relaunched.

Result:
- **Freeze and place** (`rounds/freeze-place.json`): of 880,380 placed albums, 2,362 moved (0.27%). Lift, cut 20:
  **1.323 a / 1.276 b**, against the fresh arm's 1.357 / 1.278: a 2.5% drop on a, essentially none on b (-0.2%).
  Stability against the frozen atlas is near 1 by construction: leaf median Jaccard 1.0 (99.8% at 0.75 or more),
  the person's ten all at 0.995 or above, all ten kept at the 0.75 bar.
- **Warm start** (`rounds/warm-start.json`): both-b's leaves warm-started from `both`'s own, then sub-leaves and
  tree as usual, 0 albums unplaced. Lift, cut 20: **1.367 a / 1.273 b**, matching the fresh (cold) arm's 1.357 /
  1.278 (no cost; a is even slightly higher). Stability against the frozen `both` atlas: leaf median Jaccard
  0.241, almost unchanged from Round B's cold 0.25 (leaves at 0.75 or more actually a touch lower, 5.6% against
  8%) **but the person's ten moves from 3 of 10 at 0.5 or more to 8 of 10**, and one reaches the 0.75 bar (cold:
  none). The ten themselves: [0.70, 0.715, 0.78, 0.73, 0.726, 0.693, 0.227, 0.705, 0.004, 0.603].

Reading: a warm start does not make the fine leaves themselves more stable (the partition is fragile at that
resolution regardless of the starting point, Round B's finding stands), but it keeps the *macro* groupings a real
fan's cut lands on from scrambling: the same handful of leaves tend to end up merged under the same parent even
when a few of them individually drift, so 8 of the person's ten would keep their name across a retrain (the
person's carry-over rule, 0.5 or more) against 3 cold. Freezing and placing weekly costs close to nothing on the
sample that stands in for "next purchases" (b: -0.2%, within noise of a 2,000-fan sample) and a small, affordable
amount on the other (a: -2.5%), with almost no churn (0.27% of albums moved in one retrain's worth of neighbour
drift). Caveat: `a` and `b` are the same week's catalogue scored by two models trained a couple of days apart, not
two different calendar weeks, so this measures retrain drift, not weeks of real purchase drift; the drift bar
below is provisional until a few real weeks of placement data exist.

Next: write the plan (`PLAN.md`, "Retraining: freeze, place, and warm-start") and hand the current atlas's build to
the production session.
